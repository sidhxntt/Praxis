import { access, chmod, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createServer } from "node:http";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { proCapabilities, resolveProCapabilities } from "../../src/config/pro";
import { validateConfig } from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";
// @ts-expect-error -- plain ESM scripts without type declarations
import { ALL_TARGETS, COMPOSE_TARGETS, RUNTIME_TARGETS, flowModules, plan, targetsForTier } from "../../scripts/runtime/targets.mjs";
// @ts-expect-error -- plain ESM scripts without type declarations
import { advertiseKafkaOnLoopback, capabilitiesOf, fillEnv, projectConfig, servicesFor, withCapabilities, withEphemeralPorts } from "../../scripts/runtime/verify.mjs";
// @ts-expect-error -- plain ESM scripts without type declarations
import { compareFingerprints, fingerprint, heldRequest, parseHttpResponse } from "../../scripts/runtime/lib.mjs";
// @ts-expect-error -- plain ESM scripts without type declarations
import { CHECKOV_ACCEPTED, CLOUDS, SKIPPED_KINDS, tflintConfig, unacceptedFindings } from "../../scripts/runtime/infra.mjs";
// @ts-expect-error -- plain ESM scripts without type declarations
import { DETERMINISM_CONFIGS } from "../../scripts/runtime/determinism.mjs";
// @ts-expect-error -- plain ESM scripts without type declarations
import { CORE_PROBE_CAPABILITIES, DJANGO_PROGRAMS, GO_PROGRAMS, PROBED_CAPABILITIES, probeOutput, probesFor } from "../../scripts/runtime/probes.mjs";
// @ts-expect-error -- plain ESM scripts without type declarations
import { SPEC_BY_CAPABILITY } from "../../scripts/runtime/capabilities/runner.mjs";
// @ts-expect-error -- plain ESM scripts without type declarations
import { externalContainer } from "../../scripts/runtime/services.mjs";

type Target = { id: string; group: string; tier: string; kind: string; mode: string; config: Record<string, unknown> };

const roots: string[] = [];
afterEach(async () => Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true }))));

async function scratch(prefix: string): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), prefix));
  roots.push(root);
  return root;
}

const pro = { proCapabilities, recommendedProCapabilities: ["redis-cache"], resolveProCapabilities };

describe("runtime verification targets", () => {
  const templates = path.resolve("templates");

  it("cover every Flow module at least once", async () => {
    // serverless.* are verified against the platform's local stack, not by this harness,
    // until the resolver wires them in. The Kubernetes manifests and Terraform are
    // validated by scripts/runtime/infra.mjs (kubeconform, Checkov, tflint, terraform validate).
    // server.gin is the Gin stack, which the pro-go targets verify.
    const flowModuleIds = (await readdir(templates)).filter((id) =>
      !id.startsWith("ui.") && !id.startsWith("pro.") && !id.startsWith("serverless.")
      && id !== "infra.kubernetes" && !id.startsWith("infra.terraform.")
      // server.django and server.gin are server stacks the pro-django-* and pro-go-* targets cover, like pro.* (spec 5.3).
      && id !== "server.django" && id !== "server.gin"
    );
    const covered = new Set((ALL_TARGETS as Target[]).filter((target) => target.kind === "flow").flatMap((target) => flowModules(target.config)));
    expect(flowModuleIds.filter((id) => !covered.has(id))).toEqual([]);
    const gin = (ALL_TARGETS as Target[]).filter((target) => target.kind === "pro" && (target.config as { stack?: string }).stack === "go-gin");
    expect(gin.map((target) => target.id)).toEqual(expect.arrayContaining(["pro-go-minimal", "pro-go-all", "compose-pro-go-all"]));
  });

  it("cover both Pro stacks at the minimal, recommended and all-capability profiles", () => {
    const covered = (RUNTIME_TARGETS as Target[]).filter((target) => target.kind === "pro")
      .map((target) => `${target.config.stack}:${target.config.profile}`);
    for (const stack of ["go-gin", "python-django"]) {
      for (const profile of ["minimal", "recommended", "all"]) expect(covered).toContain(`${stack}:${profile}`);
    }
  });

  it("include a Compose run for an Express backend, a full-stack project and each Pro stack", () => {
    const compose = COMPOSE_TARGETS as Target[];
    const shapes = new Set(compose.filter((target) => target.kind === "flow" && target.config.backend).map((target) => target.config.projectType));
    expect(shapes).toEqual(new Set(["backend", "fullstack"]));
    for (const stack of ["go-gin", "python-django"]) {
      expect(compose.some((target) => target.tier === "core" && target.config.stack === stack)).toBe(true);
    }
    for (const target of compose) expect(target.mode).toBe("compose");
  });

  it("are all valid configurations with unique ids", () => {
    const ids = (ALL_TARGETS as Target[]).map((target) => target.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const target of ALL_TARGETS as Target[]) {
      const config = projectConfig(target, pro);
      expect(() => validateConfig(config), target.id).not.toThrow();
      // Express targets with capabilities are generated from a version 4 record.
      if (target.mode === "compose" && target.kind === "flow") expect(config.deployment ?? config.backend.deployment).toContain("docker");
    }
  });

  it("plan one CI job per group, with the extended set only outside pull requests", () => {
    const core = plan("core", "host") as Array<{ group: string; targets: string }>;
    const extended = plan("extended", "host") as Array<{ group: string; targets: string }>;
    expect(new Set(core.map((entry) => entry.group)).size).toBe(core.length);
    const coreTargets = core.flatMap((entry) => entry.targets.split(","));
    expect(coreTargets).toContain("pro-go-recommended");
    expect(coreTargets).not.toContain("pro-go-all");
    expect(extended.flatMap((entry) => entry.targets.split(","))).toContain("pro-django-all");
    expect(targetsForTier("core").every((target: Target) => target.tier === "core")).toBe(true);
    expect(() => targetsForTier("weekly")).toThrow(/unknown tier/);
  });

  it("start the services each project connects to", () => {
    const all = resolveProCapabilities([...proCapabilities]);
    // From the capability specs: Sentry's events go to a fake DSN receiver.
    expect(servicesFor({ projectType: "pro-backend", pro: { stack: "go-gin", resolvedCapabilities: all } }))
      .toEqual(["postgres", "redis", "elasticsearch", "kafka", "smtp", "s3", "sentry"]);
    expect(servicesFor({ projectType: "pro-backend", pro: { stack: "go-gin", resolvedCapabilities: [] } })).toEqual(["postgres"]);
    // Express always has PostgreSQL; a 1.x MongoDB and Memcached read as PostgreSQL and Redis (F2, F3).
    expect(servicesFor({ projectType: "backend", backend: { database: "mongo", cache: "memcached" } })).toEqual(["postgres", "redis"]);
    expect(servicesFor({ projectType: "backend", backend: { database: "none", cache: "none" } })).toEqual(["postgres"]);
    expect(servicesFor({ projectType: "frontend" })).toEqual([]);
  });

  it("fill .env from .env.example the way the README tells users to", () => {
    expect(fillEnv("# comment\nPORT=4000\nJWT_SECRET=\nCORS_ORIGIN=\n", { JWT_SECRET: "s", PORT: "5001", EXTRA: "x" }))
      .toBe("# comment\nPORT=5001\nJWT_SECRET=s\nCORS_ORIGIN=\nEXTRA=x\n");
  });

  it("publish Compose ports on free loopback ports and change nothing else", () => {
    const compose = {
      services: {
        api: { image: "a", ports: [{ mode: "ingress", host_ip: "127.0.0.1", target: 4000, published: "4000", protocol: "tcp" }] },
        db: { image: "b", ports: [{ target: 5432, published: "5432", protocol: "tcp" }], environment: { A: "1" } },
        worker: { image: "c" },
      },
    };
    const result = withEphemeralPorts(compose);
    expect(result.services.api.ports).toEqual([{ mode: "ingress", host_ip: "127.0.0.1", target: 4000, protocol: "tcp" }]);
    expect(result.services.db.ports).toEqual([{ target: 5432, protocol: "tcp", host_ip: "127.0.0.1" }]);
    expect(result.services.db.environment).toEqual({ A: "1" });
    expect(result.services.worker).toEqual({ image: "c" });
    expect(compose.services.api.ports[0].published).toBe("4000");
  });
});

describe("capability probes", () => {
  const all = resolveProCapabilities([...proCapabilities]);
  const proConfig = (stack: string, resolvedCapabilities: string[]) => ({ projectType: "pro-backend", pro: { stack, resolvedCapabilities } });

  async function generatePro(stack: string): Promise<string> {
    const root = await scratch("praxis-probes-");
    const config = projectConfig({ id: `probe-${stack === "go-gin" ? "go" : "django"}`, kind: "pro", config: { stack, profile: "all", cloud: "aws" } }, pro);
    return generateProject(validateConfig(config), { cwd: root });
  }

  async function exists(file: string): Promise<boolean> {
    try {
      await access(file);
      return true;
    } catch {
      return false;
    }
  }

  it("probe every capability the gap list names, in both stacks", () => {
    expect(PROBED_CAPABILITIES).toEqual(expect.arrayContaining([
      "background-jobs", "scheduled-jobs", "jwt-auth", "realtime", "kafka", "search", "email-tasks", "object-storage", "feature-flags", "prometheus",
      "redis-cache", "social-auth", "fine-grained-auth", "seed-data", "sentry", "compliance-audit",
    ]));
    for (const stack of ["go-gin", "python-django"]) {
      expect(probesFor(proConfig(stack, all))).toEqual(PROBED_CAPABILITIES);
      expect(probesFor(proConfig(stack, []))).toEqual([]);
    }
    expect(probesFor({ projectType: "backend", backend: { database: "postgres" } })).toEqual([]);
    // The Django scheduled-jobs program stops celery beat, so it runs after every job spec;
    // redis-cache stops Redis, so it runs last.
    const at = (id: string) => PROBED_CAPABILITIES.indexOf(id);
    for (const id of ["background-jobs", "email-tasks", "realtime"]) expect(at("scheduled-jobs")).toBeGreaterThan(at(id));
    expect(PROBED_CAPABILITIES.at(-1)).toBe("redis-cache");
  });

  it("run on every pull request except Kafka and search, which the all-capability targets cover", () => {
    expect(CORE_PROBE_CAPABILITIES).not.toContain("kafka");
    expect(CORE_PROBE_CAPABILITIES).not.toContain("search");
    const targets = ALL_TARGETS as Target[];
    for (const stack of ["go-gin", "python-django"]) {
      const covered = (tier: string) => new Set(targets
        .filter((target) => target.kind === "pro" && target.mode === "host" && target.config.stack === stack && (tier === "extended" || target.tier === "core"))
        .flatMap((target) => probesFor(projectConfig(target, pro))));
      expect([...covered("core")].sort()).toEqual([...CORE_PROBE_CAPABILITIES].sort());
      expect([...covered("extended")].sort()).toEqual([...PROBED_CAPABILITIES].sort());
    }
    // The core probe targets need no Elasticsearch or Kafka.
    for (const id of ["pro-go-capabilities", "pro-django-capabilities"]) {
      const config = projectConfig(targets.find((target) => target.id === id), pro);
      expect(servicesFor(config)).toEqual(["postgres", "redis", "smtp", "s3", "sentry"]);
    }
  });

  it("let --capabilities narrow a Pro target and drop a cloud that needs Terraform", () => {
    const [goAll, flow] = withCapabilities([
      (ALL_TARGETS as Target[]).find((target) => target.id === "pro-go-all"),
      (ALL_TARGETS as Target[]).find((target) => target.id === "flow-express-ts"),
    ], ["kafka"]);
    const config = projectConfig(goAll, pro);
    expect(config.pro.resolvedCapabilities).toEqual(["kafka"]);
    expect(config.pro.cloud).toBeUndefined();
    expect(() => validateConfig(config)).not.toThrow();
    expect(servicesFor(config)).toEqual(["postgres", "kafka"]);
    expect(flow).toBe((ALL_TARGETS as Target[]).find((target) => target.id === "flow-express-ts"));
  });

  it("give each Express integration capability a host target, and all five a host and a Compose target", () => {
    const targets = ALL_TARGETS as Target[];
    const capabilities = ["object-storage", "search", "realtime", "kafka", "feature-flags"];
    for (const capability of capabilities) {
      const target = targets.find((item) => item.id === `express-${capability}`)!;
      expect(target.mode, capability).toBe("host");
      expect((target.config.backend as { server: { requested: string[] } }).server.requested).toEqual([capability]);
    }
    for (const id of ["express-integrations", "compose-express-integrations"]) {
      const target = targets.find((item) => item.id === id)!;
      expect((target.config.backend as { server: { requested: string[] } }).server.requested, id).toEqual(capabilities);
    }
    // Realtime brings redis-cache; the harness starts every service the specs name (needs the built CLI).
    const config = projectConfig(targets.find((item) => item.id === "express-integrations"), pro);
    expect(servicesFor(config)).toEqual(["postgres", "redis", "elasticsearch", "kafka", "s3"]);
    expect(servicesFor(projectConfig(targets.find((item) => item.id === "express-feature-flags"), pro))).toEqual(["postgres"]);
  });

  it("advertise Redpanda on the loopback port it publishes, so programs on the host reach the broker", async () => {
    const compose = {
      services: {
        redpanda: {
          command: ["redpanda", "start", "--advertise-kafka-addr", "internal://redpanda:9092,external://localhost:19092"],
          ports: [{ target: 19092, host_ip: "127.0.0.1" }, { target: 9644, host_ip: "127.0.0.1" }],
        },
      },
    };
    const port = await advertiseKafkaOnLoopback(compose);
    expect(port).toBeGreaterThan(0);
    expect(compose.services.redpanda.command.at(-1)).toBe(`internal://redpanda:9092,external://127.0.0.1:${port}`);
    expect(compose.services.redpanda.ports).toEqual([{ target: 9644, host_ip: "127.0.0.1" }, { target: 19092, published: String(port), host_ip: "127.0.0.1" }]);
    expect(await advertiseKafkaOnLoopback({ services: {} })).toBeUndefined();
  });

  it("let --capabilities narrow the Express operations target, whose capabilities include what they imply", () => {
    const operations = (ALL_TARGETS as Target[]).find((target) => target.id === "compose-express-operations")!;
    expect(capabilitiesOf(projectConfig(operations, pro))).toEqual(["jwt-auth", "load-testing", "nginx"]);
    const [nginx] = withCapabilities([operations], ["nginx"]);
    const config = projectConfig(nginx, pro);
    expect(capabilitiesOf(config)).toEqual(["jwt-auth", "nginx"]);
    expect((validateConfig(config) as { backend?: { server?: { requested: string[] } } }).backend?.server?.requested).toEqual(["nginx"]);
    // An implied capability is the harness's too (synthetic-monitoring brings prometheus).
    const [synthetic] = withCapabilities([operations], ["synthetic-monitoring"]);
    expect(capabilitiesOf(projectConfig(synthetic, pro))).toEqual(["jwt-auth", "prometheus", "synthetic-monitoring"]);
  });

  it("read the result line a probe prints", () => {
    expect(probeOutput("noise\nPRAXIS_PROBE {\"ok\":true}\n")).toEqual({ ok: true });
    expect(() => probeOutput("Traceback ...")).toThrow(/no result line/);
  });

  it("call only Go packages and functions the generated project defines", async () => {
    const project = await generatePro("go-gin");
    const module = (await readFile(path.join(project, "go.mod"), "utf8")).match(/^module\s+(\S+)/m)?.[1];
    expect(module).toBe("example.com/probe-go");
    for (const [id, source] of Object.entries(GO_PROGRAMS as Record<string, (module: string) => string>)) {
      const text = source(module as string);
      const packages = [...text.matchAll(new RegExp(`"${module}/internal/([a-z/]+)"`, "g"))].map((match) => match[1]);
      expect(packages.length, id).toBeGreaterThan(0);
      for (const folder of packages) {
        // internal/http is package httpx; every other package is named after its folder.
        const name = folder === "http" ? "httpx" : folder.split("/").at(-1)!;
        const directory = path.join(project, "internal", folder);
        const files = (await readdir(directory)).filter((file) => file.endsWith(".go") && !file.endsWith("_test.go"));
        const code = (await Promise.all(files.map((file) => readFile(path.join(directory, file), "utf8")))).join("\n");
        for (const [, identifier] of text.matchAll(new RegExp(`\\b${name}\\.([A-Z][A-Za-z]*)`, "g"))) {
          expect(code, `${id}: ${name}.${identifier}`).toMatch(new RegExp(`(func|type|const|var)\\s+(\\([^)]*\\)\\s*)?${identifier}\\b|^\\s+${identifier}\\s+=`, "m"));
        }
      }
    }
  });

  it("import only Django modules and names the generated project defines", async () => {
    const project = await generatePro("python-django");
    for (const [id, script] of Object.entries(DJANGO_PROGRAMS as Record<string, string>)) {
      for (const [, module, names] of script.matchAll(/^from ((?:core|config)\.[a-z_.]+) import (.+)$/gm)) {
        const file = path.join(project, `${module.replaceAll(".", "/")}.py`);
        expect(await exists(file), `${id}: ${module}`).toBe(true);
        const code = await readFile(file, "utf8");
        for (const name of names.split(",").map((part) => part.trim())) {
          expect(code, `${id}: ${module}.${name}`).toMatch(new RegExp(`^(def|class) ${name}\\b|^${name} =|^from \\S+ import .*\\b${name}\\b`, "m"));
        }
      }
    }
  });

  it("use the metrics path and WebSocket routes the templates serve", async () => {
    const goProject = await generatePro("go-gin");
    const djangoProject = await generatePro("python-django");
    const values = (capability: string, name: string) => SPEC_BY_CAPABILITY[capability].values[name] as Record<string, string>;
    const metrics = values("prometheus", "metricsPath").default;
    expect(metrics).toBe("/metrics");
    expect(await readFile(path.join(goProject, "internal/http/server.go"), "utf8")).toContain(`engine.GET("${metrics}"`);
    // django_prometheus.urls serves "metrics", included at the root.
    expect(await readFile(path.join(djangoProject, "config/urls.py"), "utf8")).toContain('path("", include("django_prometheus.urls"))');
    const room = values("realtime", "roomPath");
    expect(await readFile(path.join(goProject, "internal/modules/realtime/handler.go"), "utf8")).toContain('RoomsPath = "/ws/v1/rooms/:room"');
    expect(room.default.replace("{nonce}", "lobby")).toBe("/ws/v1/rooms/probe-lobby");
    // Django serves the same room path as the other stacks, with no trailing slash.
    const routing = await readFile(path.join(djangoProject, "core/http/realtime.py"), "utf8");
    const pattern = new RegExp((routing.match(/re_path\(r"([^"]+)"/)?.[1] as string).replace("(?P<", "(?<"));
    expect(room.django).toBeUndefined();
    expect(room.default.replace("{nonce}", "lobby").slice(1)).toMatch(pattern);
  });
});

describe("infrastructure validation", () => {
  it("lints every cloud with its own tflint ruleset", () => {
    expect(CLOUDS).toEqual(["aws", "azure", "gcp"]);
    expect(tflintConfig("aws")).toContain('plugin "aws"');
    expect(tflintConfig("azure")).toContain('plugin "azurerm"');
    expect(tflintConfig("gcp")).toContain('plugin "google"');
  });

  it("skips no Kubernetes kinds without saying which", () => {
    expect(Array.isArray(SKIPPED_KINDS)).toBe(true);
  });

  it("accepts a Checkov finding only with a reason", () => {
    for (const [check, entry] of Object.entries(CHECKOV_ACCEPTED as Record<string, { reason: string }>)) {
      expect(entry.reason.length, check).toBeGreaterThan(20);
    }
    const report = {
      check_type: "kubernetes",
      results: {
        failed_checks: [
          { check_id: "CKV_K8S_43", check_name: "digest", resource: "Deployment.app.api", file_path: "/r.yaml" },
          // Accepted only on named resources, by a suppression on the resource itself, never project-wide.
          { check_id: "CKV_K8S_40", check_name: "high uid", resource: "Deployment.app.api", file_path: "/r.yaml" },
          { check_id: "CKV_K8S_20", check_name: "privilege escalation", resource: "Deployment.app.api", file_path: "/r.yaml" },
        ],
      },
    };
    expect(unacceptedFindings([report]).map((finding: { check: string; resource: string }) => `${finding.check} ${finding.resource}`))
      .toEqual(["CKV_K8S_40 Deployment.app.api", "CKV_K8S_20 Deployment.app.api"]);
    expect(unacceptedFindings([report], {}).length).toBe(3);
    expect(unacceptedFindings({ results: { failed_checks: [] } })).toEqual([]);
  });

  it("runs Praxis workloads in Kubernetes as the image's numeric non-root user", async () => {
    for (const [stack, uid] of [["go-gin", "65532"], ["python-django", "10001"]]) {
      const root = await scratch("praxis-k8s-user-");
      const config = projectConfig({ id: "k8s-user", kind: "pro", config: { stack, profile: "all", cloud: "gcp" } }, pro);
      const project = await generateProject(validateConfig(config), { cwd: root });
      expect(await readFile(path.join(project, "Dockerfile"), "utf8")).toContain(`USER ${uid}:${uid}`);
      const manifests = [
        "k8s/base/deployment.yaml", "k8s/base/worker.yaml", "k8s/base/scheduler.yaml", "k8s/tools/seed-job.yaml",
      ];
      for (const file of manifests) {
        const text = await readFile(path.join(project, file), "utf8");
        expect(text, `${stack} ${file}`).toMatch(new RegExp(`runAsUser: ${uid}\\b`));
      }
      // Every container, init containers included, declares requests and limits.
      const deployment = await readFile(path.join(project, "k8s/base/deployment.yaml"), "utf8");
      expect((deployment.match(/^ {10}image: /gm) ?? []).length, `${stack} containers`).toBe(2);
      expect((deployment.match(/^ {10}resources:/gm) ?? []).length, `${stack} resources`).toBe(2);
      for (const tool of ["seed-job.yaml", "load-test-job.yaml"]) {
        expect(await readFile(path.join(project, "k8s/tools", tool), "utf8")).toContain("namespace: k8s-user");
      }
    }
  });
});

describe("deterministic output", () => {
  it("detects added, missing, changed and re-moded files", async () => {
    const root = await scratch("praxis-fingerprint-");
    const left = path.join(root, "left");
    const right = path.join(root, "right");
    for (const directory of [left, right]) {
      await mkdir(path.join(directory, "nested"), { recursive: true });
      await writeFile(path.join(directory, "same.txt"), "same");
      await writeFile(path.join(directory, "nested", "run.sh"), "#!/bin/sh\n");
    }
    expect(compareFingerprints(await fingerprint(left), await fingerprint(right))).toEqual([]);
    await writeFile(path.join(right, "same.txt"), "changed");
    await writeFile(path.join(right, "extra.txt"), "extra");
    if (process.platform !== "win32") await chmod(path.join(right, "nested", "run.sh"), 0o755);
    const differences = compareFingerprints(await fingerprint(left), await fingerprint(right));
    expect(differences).toContain("content differs: same.txt");
    expect(differences).toContain("only in second: extra.txt");
    if (process.platform !== "win32") expect(differences).toContain("mode differs: nested/run.sh");
  });

  it.each(Object.keys(DETERMINISM_CONFIGS))("generates %s byte-identically twice", async (id) => {
    const root = await scratch("praxis-determinism-");
    const raw = DETERMINISM_CONFIGS[id] as Record<string, unknown>;
    const base = { schemaVersion: 3, name: "same-app", installDependencies: false, initializeGit: false };
    const config = raw.projectType === "pro-backend"
      ? projectConfig({ id: "same-app", kind: "pro", config: raw }, pro)
      : raw.shape ? { ...base, ...raw, schemaVersion: 4 } : { ...base, ...raw };
    const one = await generateProject(validateConfig({ ...config, name: "same-app" }), { cwd: path.join(root, "a") });
    const two = await generateProject(validateConfig({ ...config, name: "same-app" }), { cwd: path.join(root, "deeper", "b") });
    const left = await fingerprint(one);
    expect(left.length).toBeGreaterThan(10);
    expect(compareFingerprints(left, await fingerprint(two))).toEqual([]);
  });
});

describe("the held request of the Django SIGTERM readiness check", () => {
  it("is answered with the server's state when its body arrives, not when it connects", async () => {
    // Like Django's ASGI handler: the whole body is read before the request is routed.
    let state = "ready";
    const server = createServer((request, response) => {
      request.resume();
      request.on("end", () => {
        response.writeHead(state === "ready" ? 200 : 503, { "content-type": "application/json" });
        response.end(JSON.stringify({ status: state }));
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    try {
      const { port } = server.address() as { port: number };
      const held = await heldRequest(`http://127.0.0.1:${port}/api/v1/health/ready`);
      await new Promise((resolve) => setTimeout(resolve, 100));
      state = "unavailable";
      const answer = await held.finish();
      expect(answer.status).toBe(503);
      expect(answer.json).toEqual({ status: "unavailable" });
    } finally {
      server.close();
    }
  });

  it("decodes chunked responses and reports a closed connection as status 0", () => {
    const chunked = [
      "HTTP/1.1 503 Service Unavailable", "transfer-encoding: chunked", "", "9", '{"status"', "f", ':"unavailable"}', "0", "", "",
    ].join("\r\n");
    expect(parseHttpResponse(chunked)).toEqual({ status: 503, text: '{"status":"unavailable"}', json: { status: "unavailable" } });
    expect(parseHttpResponse("").status).toBe(0);
  });
});

describe("external services on GitHub Actions", () => {
  it("hands the harness the Redis service container, which the redis-cache spec stops and starts", async () => {
    // A spec that stops a service needs a container to stop; on GitHub Actions Redis is a service container.
    const stopped = new Set<string>();
    for (const spec of Object.values(SPEC_BY_CAPABILITY) as Array<{ probes: Array<{ kind: string; service?: string; action?: string }> }>) {
      for (const probe of spec.probes) if (probe.kind === "service" && probe.action === "stop") stopped.add(probe.service!);
    }
    expect([...stopped]).toEqual(["redis"]);
    const workflow = await readFile(path.resolve("../.github/workflows/generated-runtime.yml"), "utf8");
    for (const service of stopped) {
      expect(workflow).toContain(`PRAXIS_RUNTIME_${service.toUpperCase()}: localhost:`);
      expect(workflow).toContain(`PRAXIS_RUNTIME_${service.toUpperCase()}_CONTAINER: \${{ job.services.${service}.id }}`);
    }
  });

  it("reads the container id of an external service only when it is set", () => {
    const previous = process.env.PRAXIS_RUNTIME_REDIS_CONTAINER;
    try {
      delete process.env.PRAXIS_RUNTIME_REDIS_CONTAINER;
      expect(externalContainer("redis")).toBeUndefined();
      process.env.PRAXIS_RUNTIME_REDIS_CONTAINER = " ";
      expect(externalContainer("redis")).toBeUndefined();
      process.env.PRAXIS_RUNTIME_REDIS_CONTAINER = "4f2a9c";
      expect(externalContainer("redis")).toBe("4f2a9c");
    } finally {
      if (previous === undefined) delete process.env.PRAXIS_RUNTIME_REDIS_CONTAINER;
      else process.env.PRAXIS_RUNTIME_REDIS_CONTAINER = previous;
    }
  });
});
