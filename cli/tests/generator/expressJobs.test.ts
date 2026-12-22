import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { TemplateManifest } from "../../src/composer/manifest";
import { resolveProCapabilities } from "../../src/config/pro";
import { validateConfig } from "../../src/config/schema";
import { ARCHITECTURE_RECORD_FILE, parseArchitectureRecord } from "../../src/foundation";
import { generateProject } from "../../src/generator/generate";
import { parseYaml } from "../../src/lifecycle/client/yaml";

/**
 * The jobs capabilities on Express (spec 7.3, phase 2): background-jobs,
 * scheduled-jobs, email-tasks and seed-data. Their behaviour is proven by the
 * generated project's own unit and integration tests and by the capability
 * specs in the runtime harness (express-* and compose-express-* targets);
 * these checks are what generation writes.
 */

const templatesRoot = path.resolve(__dirname, "../../templates");
const JOBS = ["background-jobs", "scheduled-jobs", "email-tasks", "seed-data"] as const;
const EXACT = /^\d+\.\d+\.\d+$/;

const roots: string[] = [];
afterAll(async () => {
  await Promise.all(roots.map((root) => rm(root, { recursive: true, force: true })));
});

async function scratch(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-express-jobs-"));
  roots.push(root);
  return root;
}

function express(requested: readonly string[], options: { auth?: "jwt" | "none"; shape?: "backend" | "fullstack" } = {}) {
  return validateConfig({
    schemaVersion: 4,
    name: "shop",
    shape: options.shape ?? "backend",
    backend: { architecture: "server", stack: "express", auth: { provider: options.auth ?? "jwt" }, capabilities: { requested } },
    ...(options.shape === "fullstack" ? { frontend: { framework: "next", language: "typescript" } } : {}),
    packageManager: "npm",
    installDependencies: false,
    initializeGit: false,
  });
}

async function files(directory: string, relative = ""): Promise<Map<string, string>> {
  const found = new Map<string, string>();
  for (const entry of await readdir(path.join(directory, relative), { withFileTypes: true })) {
    const name = path.join(relative, entry.name);
    if (entry.isDirectory()) for (const [key, value] of await files(directory, name)) found.set(key, value);
    else if (!["praxis.config.json", "praxis.fingerprints.json"].includes(name)) found.set(name, await readFile(path.join(directory, name), "utf8"));
  }
  return found;
}

type ComposeFile = {
  services: Record<string, {
    image?: string;
    entrypoint?: string[];
    environment?: Record<string, string>;
    env_file?: Array<{ path: string }>;
    ports?: string[];
    healthcheck?: { test: string[] };
    depends_on?: Record<string, { condition: string }>;
    profiles?: string[];
  }>;
};

describe("the jobs capabilities on Express", () => {
  it("each changes the generated project beyond what it implies (spec 7.1)", async () => {
    const quiet: string[] = [];
    for (const capability of JOBS) {
      const implied = resolveProCapabilities([capability]).filter((item) => item !== capability && item !== "redis-cache");
      const root = await scratch();
      const withIt = await files(await generateProject(express([capability]), { cwd: path.join(root, "with") }));
      const without = await files(await generateProject(express(implied), { cwd: path.join(root, "without") }));
      // README.md and the agent files only restate the capability list.
      const significant = (name: string) => !["README.md", "AGENTS.md", "ARCHITECTURE.md", ARCHITECTURE_RECORD_FILE].includes(name) && !name.startsWith("docs/");
      const changed = [...new Set([...withIt.keys(), ...without.keys()])].filter((name) => significant(name) && withIt.get(name) !== without.get(name));
      if (changed.length === 0) quiet.push(capability);
    }
    expect(quiet).toEqual([]);
  }, 120_000);

  it("write the worker, scheduler, modules, seed and their tests in the Express layout", async () => {
    const project = await generateProject(express([...JOBS]), { cwd: await scratch() });
    for (const file of [
      "src/platform/queue.ts", "src/platform/scheduler.ts", "src/platform/mailer.ts",
      "src/jobs/worker.ts", "src/jobs/scheduler.ts",
      "src/modules/example/index.ts", "src/modules/example/jobs.ts", "src/modules/example/example.test.ts", "src/modules/example/tick.job.test.ts",
      "src/modules/notifications/index.ts", "src/modules/notifications/jobs.ts", "src/modules/notifications/service.ts", "src/modules/notifications/notifications.test.ts",
      "prisma/seed.ts", "tsconfig.seed.json", "prisma/migrations/20261222100000_service_metadata/migration.sql",
      "test/unit/jobs.test.ts", "test/unit/scheduler.test.ts", "test/unit/mailer.test.ts", "test/unit/seed.test.ts",
      "test/integration/jobs.test.ts", "test/integration/scheduler.test.ts", "test/integration/email.test.ts",
      "test/integration/seed.test.ts", "test/integration/seed-admin.test.ts",
    ]) {
      expect(existsSync(path.join(project, file)), file).toBe(true);
    }
    const read = (file: string) => readFileSync(path.join(project, file), "utf8");
    // The worker registers the modules' jobs at the generator's anchors; nothing is left unfilled.
    expect(read("src/jobs/worker.ts")).toContain('  "example.process": exampleJobs.process,\n  "notifications.sendEmail": notificationsJobs.sendEmail,\n  // @praxis:jobs');
    expect(read("src/jobs/worker.ts")).toContain("const context: WorkerContext = { config, db: database.client, locks, logger, mailer };");
    expect(read("src/jobs/scheduler.ts")).toContain('{ name: "example.tick", everyMs: 5 * 60_000, run: exampleJobs.tick },\n  // @praxis:schedules');
    for (const [file, text] of await files(project)) expect(text, file).not.toMatch(/\{\{[a-zA-Z]+\}\}/);
    // The API enqueues; it never sends email itself.
    expect(read("src/server.ts")).toContain('readinessChecks.push({ name: "queue", check: () => queue.check() });');
    expect(read("src/server.ts")).toContain("api: { config, db: database.client, locks, logger, queue }");
    expect(read("src/server.ts")).not.toContain("mailer");
    // Only the entry points read the environment (rule 4), and ESLint allows exactly those.
    expect(read("eslint.config.js")).toContain('ignores: ["src/server.ts", "src/jobs/scheduler.ts", "src/jobs/worker.ts"]');
    const record = parseArchitectureRecord(JSON.parse(read(ARCHITECTURE_RECORD_FILE)));
    expect(record.envAccess).toEqual(["src/config/**", "src/server.ts", "src/jobs/worker.ts", "src/jobs/scheduler.ts", "prisma/seed.ts"]);
    expect(record.features).toEqual(["auth", "example", "notifications"]);
    expect(record.commands).toMatchObject({ worker: "npm run worker", scheduler: "npm run scheduler", seed: "npm run seed" });
    const pkg = JSON.parse(read("package.json")) as { scripts: Record<string, string>; dependencies: Record<string, string> };
    expect(pkg.scripts).toMatchObject({
      worker: "node dist/jobs/worker.js",
      scheduler: "node dist/jobs/scheduler.js",
      seed: "tsx prisma/seed.ts",
      build: "prisma generate && tsc -p tsconfig.build.json && tsc -p tsconfig.seed.json",
    });
    for (const name of ["bullmq", "ioredis", "nodemailer"]) expect(pkg.dependencies[name], name).toMatch(EXACT);
    // Every variable is documented in .env.example.
    const example = read(".env.example");
    for (const key of ["JOBS_QUEUE", "JOBS_ATTEMPTS", "JOBS_BACKOFF_MS", "JOBS_CONCURRENCY", "JOBS_SHUTDOWN_TIMEOUT_MS", "SCHEDULER_LOCK_TIMEOUT_MS",
      "SMTP_HOST", "SMTP_PORT", "SMTP_USERNAME", "SMTP_PASSWORD", "SMTP_USE_TLS", "SMTP_CONNECT_TIMEOUT_MS", "EMAIL_FROM",
      "SEED_METADATA_VALUE", "SEED_ADMIN_EMAIL", "SEED_ADMIN_PASSWORD"]) {
      expect(example, key).toMatch(new RegExp(`^${key}=`, "m"));
    }
    // CI starts Mailpit and Redis for the integration tests.
    const ci = read(".github/workflows/ci.yml");
    expect(ci).toContain("image: axllent/mailpit:v1.27.8");
    expect(ci).toContain("MAILPIT_URL: http://localhost:8025");
  });

  it("run the worker, scheduler, Mailpit and seed in Compose, healthy, from pinned images, on 127.0.0.1", async () => {
    for (const shape of ["backend", "fullstack"] as const) {
      const project = await generateProject(express([...JOBS], { shape }), { cwd: await scratch() });
      const compose = parseYaml(readFileSync(path.join(project, "docker-compose.yml"), "utf8")) as ComposeFile;
      const { worker, scheduler, mailpit, seed } = compose.services;
      expect(worker?.entrypoint).toEqual(["/nodejs/bin/node", "dist/jobs/worker.js"]);
      expect(scheduler?.entrypoint).toEqual(["/nodejs/bin/node", "dist/jobs/scheduler.js"]);
      expect(worker?.healthcheck?.test).toEqual(["CMD", "/nodejs/bin/node", "dist/jobs/worker.js", "healthcheck"]);
      expect(scheduler?.healthcheck?.test).toEqual(["CMD", "/nodejs/bin/node", "dist/jobs/scheduler.js", "healthcheck"]);
      for (const service of [worker, scheduler]) {
        expect(service?.env_file?.[0]?.path).toBe(shape === "fullstack" ? "./backend/.env" : "./.env");
        expect(service?.environment).toMatchObject({ NODE_ENV: "production", REDIS_URL: "redis://redis:6379/0" });
        expect(service?.depends_on).toMatchObject({ migrate: { condition: "service_completed_successfully" }, redis: { condition: "service_healthy" } });
      }
      expect(worker?.environment).toMatchObject({ SMTP_HOST: "mailpit", SMTP_PORT: "1025", SMTP_USE_TLS: "false" });
      expect(worker?.depends_on).toMatchObject({ mailpit: { condition: "service_healthy" } });
      expect(mailpit?.image).toMatch(/^axllent\/mailpit:v\d+\.\d+\.\d+$/);
      expect(mailpit?.healthcheck).toBeDefined();
      expect(seed?.profiles).toEqual(["tools"]);
      expect(seed?.entrypoint).toEqual(["/nodejs/bin/node", "dist/seed/prisma/seed.js"]);
      for (const service of Object.values(compose.services)) {
        for (const port of service.ports ?? []) expect(port).toMatch(/^127\.0\.0\.1:/);
        if (service.image) expect(service.image).not.toMatch(/:latest$|^[^:]+$/);
      }
    }
  });

  it("give the worker and scheduler the Compose settings of the capabilities the API has, which their configuration requires", async () => {
    const integrations = ["object-storage", "search", "kafka", "opentelemetry"];
    const project = await generateProject(express(["background-jobs", "scheduled-jobs", ...integrations]), { cwd: await scratch() });
    const compose = parseYaml(readFileSync(path.join(project, "docker-compose.yml"), "utf8")) as ComposeFile;
    const { api, worker, scheduler } = compose.services;
    const own = ["NODE_ENV", "PORT", "DATABASE_URL", "REDIS_URL"];
    const capabilityKeys = Object.keys(api?.environment ?? {}).filter((key) => !own.includes(key));
    expect(capabilityKeys).toEqual(expect.arrayContaining(["S3_ENDPOINT", "S3_SECRET_KEY", "ELASTICSEARCH_URL", "KAFKA_BROKERS", "OTEL_EXPORTER_OTLP_ENDPOINT"]));
    for (const service of [worker, scheduler]) {
      for (const key of capabilityKeys) expect(service?.environment?.[key], key).toBe(api?.environment?.[key]);
    }
    // Without them, the worker's environment is the database, Redis and its own.
    const plain = await generateProject(express(["background-jobs"]), { cwd: await scratch() });
    const plainCompose = parseYaml(readFileSync(path.join(plain, "docker-compose.yml"), "utf8")) as ComposeFile;
    expect(Object.keys(plainCompose.services.worker?.environment ?? {})).toEqual(["NODE_ENV", "DATABASE_URL", "REDIS_URL"]);
  });

  it("seed an admin account only with JWT auth", async () => {
    const project = await generateProject(express(["seed-data"], { auth: "none" }), { cwd: await scratch() });
    const seed = readFileSync(path.join(project, "prisma/seed.ts"), "utf8");
    expect(seed).not.toContain("bcrypt");
    expect(existsSync(path.join(project, "test/integration/seed-admin.test.ts"))).toBe(false);
    expect(readFileSync(path.join(project, ".env.example"), "utf8")).not.toContain("SEED_ADMIN_EMAIL");
    const compose = parseYaml(readFileSync(path.join(project, "docker-compose.yml"), "utf8")) as ComposeFile;
    expect(Object.keys(compose.services.seed?.environment ?? {})).toEqual(["DATABASE_URL", "SEED_METADATA_VALUE"]);
  });
});

describe("the jobs capability manifests", () => {
  it("select every Express entry by stack, every Convex entry by platform, and keep every Django and Gin entry on its Pro stack", () => {
    for (const capability of JOBS) {
      const manifest = JSON.parse(readFileSync(path.join(templatesRoot, `pro.capability.${capability}`, "manifest.json"), "utf8")) as TemplateManifest;
      const entries = [...(manifest.overlays ?? []), ...(manifest.packages ?? []), ...(manifest.env ?? []), ...(manifest.patches ?? [])];
      for (const entry of entries) {
        const selected = entry.stack === "express" || entry.platform === "convex" || entry.proStack === "python-django" || entry.proStack === "go-gin";
        expect(selected, `${capability}: ${JSON.stringify(entry).slice(0, 120)}`).toBe(true);
      }
      for (const dependency of (manifest.packages ?? []).flatMap((entry) => Object.values(entry.dependencies ?? {}))) expect(dependency).toMatch(EXACT);
    }
  });
});
