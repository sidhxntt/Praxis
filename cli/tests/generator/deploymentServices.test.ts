import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { parseConfigV4 } from "../../src/config/v4";
import { generateProject } from "../../src/generator/generate";
import { parseYaml } from "../../src/lifecycle/client/yaml";

/*
 * Railway and Render beside the Express capabilities: managed Redis when a
 * resolved capability needs it, a worker service for background-jobs and a
 * scheduler for scheduled-jobs, both with the API's build and the backend's
 * variables by reference; services the platforms do not provision (Kafka,
 * Elasticsearch, S3, SMTP) are named next to their variables.
 */

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function generate(requested: string[], shape: "backend" | "fullstack" = "backend", packageManager = "npm"): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-deploy-services-"));
  roots.push(root);
  const record = parseConfigV4({
    schemaVersion: 4,
    name: "shop",
    shape,
    packageManager,
    backend: { architecture: "server", stack: "express", auth: { provider: "jwt" }, capabilities: { requested }, deployment: ["railway", "render"] },
    ...(shape === "fullstack" ? { frontend: { framework: "vite" } } : {}),
  });
  return generateProject({ ...record, installDependencies: false, initializeGit: false } as never, { cwd: root });
}

const read = (project: string, file: string) => readFile(path.join(project, file), "utf8");

interface RenderService {
  type: string;
  name: string;
  startCommand?: string;
  maxmemoryPolicy?: string;
  envVars?: Array<{ key: string; sync?: boolean; fromService?: { type: string; name: string; envVarKey?: string; property?: string }; fromDatabase?: unknown }>;
}

describe("Railway and Render run the processes and services the capabilities need", () => {
  it("without jobs or Redis: one API service and PostgreSQL, as before", async () => {
    const project = await generate([]);
    const railway = await read(project, ".railway/railway.ts");
    expect(railway).not.toMatch(/redis|worker|scheduler|@praxis:/);
    expect(railway).toContain("    resources: [\n      db,\n      backend,\n    ],");
    const render = parseYaml(await read(project, "render.yaml")) as { services: RenderService[] };
    expect(render.services.map((service) => service.type)).toEqual(["web"]);
    expect(await read(project, "render.yaml")).not.toContain("@praxis:");
  });

  it.each(["backend", "fullstack"] as const)("%s: Redis, a worker and a scheduler on both platforms", async (shape) => {
    const project = await generate(["scheduled-jobs", "kafka"], shape, shape === "fullstack" ? "pnpm" : "npm");
    const run = shape === "fullstack" ? "pnpm --filter ./backend run" : "npm run";
    const railway = await read(project, ".railway/railway.ts");
    expect(railway).toContain('import { defineRailway, postgres, preserve, project, redis, service } from "railway/iac";');
    expect(railway).toContain('const cache = redis("redis");');
    expect(railway).toMatch(/const backend = service\("shop-backend", \{[\s\S]*REDIS_URL: cache\.env\.REDIS_URL,/);
    for (const [name, script] of [["worker", "worker"], ["scheduler", "scheduler"]]) {
      const block = new RegExp(`const ${name} = service\\("shop-${name}", \\{[\\s\\S]*?\\n  \\}\\);`).exec(railway)?.[0] ?? "";
      expect(block, name).toContain(`start: "${run} ${script}",`);
      expect(block, name).toContain("DATABASE_URL: db.env.DATABASE_URL,");
      expect(block, name).toContain("REDIS_URL: cache.env.REDIS_URL,");
      // Every other variable is the backend's, by reference.
      expect(block, name).toContain("JWT_SIGNING_KEY: backend.env.JWT_SIGNING_KEY,");
      expect(block, name).toContain("JOBS_QUEUE: backend.env.JOBS_QUEUE,");
      expect(block, name).not.toContain("PORT:");
      expect(block, name).not.toContain("healthcheck");
    }
    expect(railway).toContain("    resources: [\n      db,\n      backend,\n      cache,\n      worker,\n      scheduler,\n    ],");
    expect(railway).toContain("// Kafka (KAFKA_BROKERS): Railway provisions none here");
    expect(railway).not.toContain("@praxis:");

    const text = await read(project, "render.yaml");
    expect(text).not.toContain("@praxis:");
    const render = parseYaml(text) as { services: RenderService[] };
    expect(render.services.map((service) => `${service.type} ${service.name}`)).toEqual([
      "web shop-backend", "keyvalue shop-redis", "worker shop-worker", "worker shop-scheduler",
    ]);
    const [web, keyvalue, worker, scheduler] = render.services;
    expect(keyvalue.maxmemoryPolicy).toBe("noeviction");
    expect(web.envVars).toContainEqual({ key: "REDIS_URL", fromService: { type: "keyvalue", name: "shop-redis", property: "connectionString" } });
    for (const [service, script] of [[worker, "worker"], [scheduler, "scheduler"]] as const) {
      expect(service.startCommand).toBe(`NODE_ENV=production ${run} ${script}`);
      const keys = service.envVars!.map((item) => item.key);
      expect(keys.slice(0, 2)).toEqual(["DATABASE_URL", "REDIS_URL"]);
      expect(keys).not.toContain("PORT");
      expect(keys).not.toContain("NODE_ENV");
      expect(service.envVars).toContainEqual({ key: "JWT_SIGNING_KEY", fromService: { type: "web", name: "shop-backend", envVarKey: "JWT_SIGNING_KEY" } });
      // The worker's variables are exactly the backend's, apart from the two it wires itself.
      expect(new Set(keys)).toEqual(new Set(web.envVars!.map((item) => item.key)));
    }
  });

  it("realtime and redis-cache get Redis without a worker; email-tasks gets a worker and names SMTP", async () => {
    const realtime = await generate(["realtime"]);
    expect(await read(realtime, ".railway/railway.ts")).toContain('const cache = redis("redis");');
    expect(await read(realtime, ".railway/railway.ts")).not.toContain("shop-worker");
    const email = await generate(["email-tasks"]);
    expect(await read(email, ".railway/railway.ts")).toContain('const worker = service("shop-worker"');
    expect(await read(email, "render.yaml")).toContain("# SMTP (SMTP_*): Render provisions none");
  });
});

describe("Next.js server-side calls in Docker Compose", () => {
  it("reach the API by its service name; the browser keeps NEXT_PUBLIC_API_URL", async () => {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-next-internal-"));
    roots.push(root);
    const record = parseConfigV4({
      schemaVersion: 4,
      name: "shop",
      shape: "fullstack",
      packageManager: "npm",
      backend: { architecture: "server", stack: "express", auth: { provider: "jwt" }, deployment: ["docker"] },
      frontend: { framework: "next", deployment: ["docker"] },
    });
    const project = await generateProject({ ...record, installDependencies: false, initializeGit: false } as never, { cwd: root });
    const compose = parseYaml(await read(project, "docker-compose.yml")) as { services: Record<string, { environment?: Record<string, string> }> };
    expect(compose.services.frontend?.environment).toEqual({ API_INTERNAL_URL: "http://api:4000" });
    const api = await read(project, "frontend/lib/api.ts");
    expect(api).toContain('const SERVER_API_URL = (process.env.API_INTERNAL_URL || API_URL).replace(/\\/+$/, "");');
    expect(api).toContain("const response = await fetch(`${baseUrl()}${path}`, { ...init, headers });");
    expect(await read(project, "frontend/.env.example")).toMatch(/^API_INTERNAL_URL="" # server-side calls/m);
  });
});
