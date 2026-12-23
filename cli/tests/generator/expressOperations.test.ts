import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseConfigV4 } from "../../src/config/v4";
import { generateProject } from "../../src/generator/generate";
import { parseYaml } from "../../src/lifecycle/client/yaml";

/*
 * The operations capabilities on Express (spec 7.3: language-neutral templates
 * parameterised for the stack): nginx, load-testing and synthetic-monitoring
 * have Express overlays in their pro.capability folders; the Kubernetes and
 * Terraform ones come from infra.*. The runtime harness runs their specs
 * against the generated Compose stack (compose-express-operations) and
 * infra.mjs --specs validates the manifests; these tests pin what is written.
 */

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

interface Options {
  requested: string[];
  shape?: "backend" | "fullstack";
  kubernetes?: boolean;
}

async function generate({ requested, shape = "backend", kubernetes = false }: Options): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-express-ops-"));
  roots.push(root);
  const record = parseConfigV4({
    schemaVersion: 4,
    name: "orders",
    shape,
    packageManager: "npm",
    backend: {
      architecture: "server",
      stack: "express",
      auth: { provider: "jwt" },
      capabilities: { requested },
      infrastructure: { kubernetes, terraform: null },
    },
    ...(shape === "fullstack" ? { frontend: { framework: "next" } } : {}),
  });
  return generateProject({ ...record, installDependencies: false, initializeGit: false } as never, { cwd: root });
}

const read = (project: string, file: string) => readFile(path.join(project, file), "utf8");

type Compose = { services: Record<string, { image?: string; profiles?: string[]; environment?: Record<string, string>; volumes?: string[]; depends_on?: Record<string, { condition: string }> }> };

describe("operations capabilities on Express", () => {
  it("nginx: the config beside the Compose file, proxying to the API, which trusts it and refuses production without TRUSTED_PROXIES", async () => {
    const project = await generate({ requested: ["nginx"] });
    const nginx = await read(project, "ops/nginx.conf");
    expect(nginx).toMatch(/upstream praxis_api \{\s*server api:4000;/);
    expect(nginx).toContain("location = /nginx-health");
    expect(nginx).toMatch(/location \/metrics \{\s*return 404;/);
    expect(nginx).toContain("client_max_body_size 1m;");
    expect(nginx).toContain("proxy_set_header X-Request-ID $praxis_request_id;");
    // Each security header once: nginx hides the API's copy and sets its own on every response.
    for (const header of ["X-Content-Type-Options", "X-Frame-Options", "Referrer-Policy"]) {
      expect(nginx).toContain(`proxy_hide_header ${header};`);
      expect(nginx).toMatch(new RegExp(`add_header ${header} \\S+ always;`));
    }
    const compose = parseYaml(await read(project, "docker-compose.yml")) as Compose;
    expect(compose.services.nginx?.image).toBe("nginx:1.30.3-alpine");
    expect(compose.services.nginx?.volumes).toEqual(["./ops/nginx.conf:/etc/nginx/nginx.conf:ro"]);
    expect(compose.services.nginx?.depends_on?.api?.condition).toBe("service_healthy");
    expect(compose.services.api?.environment?.TRUSTED_PROXIES).toBe("uniquelocal");
    const server = await read(project, "src/server.ts");
    expect(server).toContain('import { assertProxyTrusted } from "./config/proxy.js";');
    expect(server).toMatch(/const config = loadConfig\(process\.env\);\n[\s\S]*assertProxyTrusted\(config\);\n {2}\/\/ @praxis:config\n/);
    expect(await read(project, "src/config/proxy.ts")).toContain('"TRUSTED_PROXIES"');
    expect(existsSync(path.join(project, "test/unit/nginx.test.ts"))).toBe(true);
    expect(await read(project, ".env.example")).toMatch(/^TRUSTED_PROXIES=$/m);
    expect(await read(project, "README.md")).toMatch(/## nginx\n[\s\S]*## Shutdown\n/);
  });

  it("load-testing: a k6 script, a Compose tool service on the API's port, an npm script and a contract test", async () => {
    const project = await generate({ requested: ["load-testing"] });
    const script = await read(project, "ops/load/k6.js");
    expect(script).toContain('const TARGET_URL = __ENV.TARGET_URL || "http://api:4000";');
    expect(script).toContain('http_req_failed: ["rate<0.01"]');
    const compose = parseYaml(await read(project, "docker-compose.yml")) as Compose;
    const service = compose.services["load-test"]!;
    expect(service.image).toBe("grafana/k6:1.3.0");
    expect(service.profiles).toEqual(["tools"]);
    expect(service.environment).toMatchObject({ TARGET_URL: "http://api:4000", REQUEST_RATE: "10", DURATION: "1m" });
    expect(service.volumes).toEqual(["./ops/load/k6.js:/scripts/k6.js:ro"]);
    const pkg = JSON.parse(await read(project, "package.json")) as { scripts: Record<string, string> };
    expect(pkg.scripts["load:smoke"]).toBe("docker compose run --rm -e DURATION=15s -e REQUEST_RATE=5 load-test");
    expect(existsSync(path.join(project, "test/unit/load-test.test.ts"))).toBe(true);
    expect(await read(project, "README.md")).toMatch(/## Load testing\n[\s\S]*## Shutdown\n/);
    // No Kubernetes chosen: no load-test Job.
    expect(existsSync(path.join(project, "k8s"))).toBe(false);
  });

  it("with Kubernetes: the shared nginx manifest and the suspended k6 Job, and a note that pods count rate limits apart", async () => {
    const project = await generate({ requested: ["nginx", "load-testing"], kubernetes: true });
    const kustomization = await read(project, "k8s/base/kustomization.yaml");
    expect(kustomization).toContain("- nginx.yaml");
    const job = await read(project, "k8s/tools/load-test-job.yaml");
    expect(job).toContain("image: grafana/k6:1.3.0");
    expect(job).toContain("suspend: true");
    expect(job).toContain('http.get("http://api/api/v1/health/live")');
    expect(await read(project, "k8s/README.md")).toContain("Each Express API pod counts rate limits on its own");
    const shared = await generate({ requested: ["redis-cache"], kubernetes: true });
    expect(await read(shared, "k8s/README.md")).not.toContain("counts rate limits on its own");
  });

  it("writes ops/ beside the Compose file at the root of a full-stack workspace", async () => {
    const project = await generate({ requested: ["nginx", "load-testing"], shape: "fullstack" });
    expect(existsSync(path.join(project, "ops/nginx.conf"))).toBe(true);
    expect(existsSync(path.join(project, "ops/load/k6.js"))).toBe(true);
    expect(existsSync(path.join(project, "backend/ops"))).toBe(false);
    expect(existsSync(path.join(project, "backend/src/config/proxy.ts"))).toBe(true);
    // The generated tests find ops/ in the workspace root when they run from backend/.
    expect(await read(project, "backend/test/unit/nginx.test.ts")).toContain('existsSync("docker-compose.yml") ? "." : ".."');
  });

  it("synthetic-monitoring: Prometheus's blackbox-http job checks the API's liveness, with prometheus, which it implies", async () => {
    const project = await generate({ requested: ["synthetic-monitoring"] });
    const record = JSON.parse(await read(project, "praxis.config.json"));
    expect(record.backend.capabilities.resolved).toEqual(["jwt-auth", "prometheus", "synthetic-monitoring"]);
    const prometheus = await read(project, "ops/prometheus/prometheus.yml");
    expect(prometheus).toContain("job_name: blackbox-http");
    expect(prometheus).toContain("blackbox-exporter:9115");
    expect(existsSync(path.join(project, "ops/blackbox.yml"))).toBe(true);
    expect(existsSync(path.join(project, "test/unit/synthetic-monitoring.test.ts"))).toBe(true);
    const compose = parseYaml(await read(project, "docker-compose.yml")) as Compose;
    expect(Object.keys(compose.services)).toEqual(expect.arrayContaining(["api", "blackbox-exporter", "prometheus"]));
  });
});
