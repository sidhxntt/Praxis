import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import { validateConfig } from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";

/**
 * The startup and shutdown lifecycle of a generated Express backend
 * (src/platform/lifecycle.ts, spec 5.4 "Shutdown"), loaded from the generated
 * sources. The module imports nothing at run time, so it runs here without an
 * install; the project's own tests (test/unit/lifecycle.test.ts and
 * test/integration/shutdown.test.ts, a real server and SIGTERM) and the
 * runtime harness cover the rest.
 */

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

interface Component { readonly name: string; start?(): Promise<void>; stop?(): Promise<void> }
interface LifecycleModule {
  createLifecycle(options: { logger: Logger; taskTimeoutMs: number }): {
    register<T extends Component>(component: T): T;
    start(): Promise<void>;
    stop(): Promise<void>;
  };
  createShutdown(options: { logger: Logger; steps: Array<{ name: string; run(): Promise<void> }> }): (reason: string) => Promise<number>;
}
type Logger = Record<"info" | "warn" | "error", (fields: Record<string, unknown>, message: string) => void>;

async function generateBackend(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-lifecycle-"));
  roots.push(root);
  return generateProject(
    validateConfig({
      schemaVersion: 1,
      name: "api",
      projectType: "backend",
      language: "typescript",
      backend: { framework: "express", database: "postgres", auth: "none", cache: "redis" },
      deployment: [],
      packageManager: "npm",
      installDependencies: false,
      initializeGit: false,
    }),
    { cwd: root },
  );
}

async function load(project: string): Promise<{ lifecycle: LifecycleModule; logger: Logger; messages: string[] }> {
  const lifecycle = (await import(pathToFileURL(path.join(project, "src/platform/lifecycle.ts")).href)) as LifecycleModule;
  const messages: string[] = [];
  const record = (_fields: Record<string, unknown>, message: string) => { messages.push(message); };
  return { lifecycle, logger: { info: record, warn: record, error: record }, messages };
}

describe.sequential("generated backend lifecycle", () => {
  it("registers the cache after the database, so shutdown closes it first", async () => {
    const project = await generateBackend();
    const server = await readFile(path.join(project, "src/server.ts"), "utf8");
    const database = server.indexOf("lifecycle.register(createDatabase(");
    const cache = server.indexOf("lifecycle.register(createCache(");
    expect(database).toBeGreaterThan(-1);
    expect(cache).toBeGreaterThan(database);
    expect(server).toContain('readinessChecks.push({ name: "cache", check: () => cache.check() });');
    // The environment is read once, before any adapter is built.
    expect(server.indexOf("loadConfig(process.env)")).toBeLessThan(database);
    expect(server.indexOf('process.loadEnvFile(".env")')).toBeLessThan(server.indexOf("loadConfig(process.env)"));
  });

  it("starts in order, stops in reverse and stops only once across concurrent calls", async () => {
    const { lifecycle, logger } = await load(await generateBackend());
    const calls: string[] = [];
    const registry = lifecycle.createLifecycle({ logger, taskTimeoutMs: 1_000 });
    for (const name of ["database", "cache", "queue"]) {
      registry.register({
        name,
        start: async () => { calls.push(`start ${name}`); },
        stop: async () => { calls.push(`stop ${name}`); },
      });
    }
    await registry.start();
    await Promise.all([registry.stop(), registry.stop(), registry.stop()]);
    expect(calls).toEqual(["start database", "start cache", "start queue", "stop queue", "stop cache", "stop database"]);
  });

  it("runs the shutdown sequence once, every step even after a failure, and reports exit code 1", async () => {
    const { lifecycle, logger, messages } = await load(await generateBackend());
    const calls: string[] = [];
    const shutdown = lifecycle.createShutdown({
      logger,
      steps: [
        { name: "http", run: async () => { calls.push("http"); throw new Error("close failed"); } },
        { name: "platform", run: async () => { calls.push("platform"); } },
      ],
    });
    const [first, second] = await Promise.all([shutdown("SIGTERM"), shutdown("SIGTERM")]);
    expect([first, second]).toEqual([1, 1]);
    expect(calls).toEqual(["http", "platform"]);
    expect(messages).toContain("shutdown already in progress");
  });

  it("stops what started when startup fails, such as Redis after its readiness check fails", async () => {
    const { lifecycle, logger } = await load(await generateBackend());
    const calls: string[] = [];
    const registry = lifecycle.createLifecycle({ logger, taskTimeoutMs: 1_000 });
    registry.register({ name: "database", start: async () => { calls.push("start database"); }, stop: async () => { calls.push("stop database"); } });
    registry.register({ name: "cache", start: async () => { calls.push("start cache"); throw new Error("PING failed"); }, stop: async () => { calls.push("stop cache"); } });
    await expect(registry.start()).rejects.toThrow("PING failed");
    // The cache never started, so only the database is stopped.
    expect(calls).toEqual(["start database", "start cache", "stop database"]);
  });

  it("gives up on a component that does not stop in time, and still stops the rest", async () => {
    const { lifecycle, logger, messages } = await load(await generateBackend());
    const calls: string[] = [];
    const registry = lifecycle.createLifecycle({ logger, taskTimeoutMs: 50 });
    registry.register({ name: "database", stop: async () => { calls.push("stop database"); } });
    registry.register({ name: "cache", stop: () => new Promise<void>(() => undefined) });
    await registry.start();
    await expect(registry.stop()).rejects.toThrow("stopping cache did not finish within 50 ms");
    expect(calls).toEqual(["stop database"]);
    expect(messages).toContain("component failed to stop");
  });
});
