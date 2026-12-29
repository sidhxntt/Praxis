import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer, Server } from "node:net";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { overrideYaml } from "../../src/verify/compose";
import { runCommand } from "../../src/verify/exec";
import { loadVerifyProject } from "../../src/verify/project";
import { runVerify } from "../../src/verify/runner";
import { defaultSteps } from "../../src/verify/steps";
import { copyForLocalBackend } from "../../src/verify/steps/convex";
import type { CommandRunner } from "../../src/verify/types";
import { allTools, fakeHttp, fakeProject, removeTemporaryRoots } from "./helpers";

/**
 * verify writes only to a database it started, or one it was given. The
 * project's own DATABASE_URL (in the shell and in .env) points at a listener
 * here, and nothing may connect to it. Docker is scripted; the project's
 * commands are real processes that load .env and connect, as Prisma does.
 */

/** Loads .env without overriding, then opens a connection to every database address it finds. */
const TOUCH = `
const { existsSync, readFileSync, appendFileSync } = require("node:fs");
const { connect } = require("node:net");
for (const line of existsSync(".env") ? readFileSync(".env", "utf8").split("\\n") : []) {
  const [name, ...value] = line.split("=");
  if (name && process.env[name] === undefined) process.env[name] = value.join("=");
}
(async () => {
  for (const name of ["DATABASE_URL", "DIRECT_URL"]) {
    if (!process.env[name]) continue;
    const { hostname, port } = new URL(process.env[name]);
    const reached = await new Promise((resolve) => {
      const socket = connect(Number(port), hostname, () => { socket.end(); resolve(true); });
      socket.on("error", (error) => { console.error(String(error)); resolve(false); });
    });
    appendFileSync("touched.log", process.argv[2] + " " + name + " " + port + " " + reached + "\\n");
    if (!reached) process.exitCode = 1;
  }
})();
`;

interface Listener {
  url: string;
  port: number;
  connections: number;
  server: Server;
}

async function listen(): Promise<Listener> {
  const listener = { connections: 0 } as Listener;
  listener.server = createServer((socket) => {
    listener.connections += 1;
    socket.on("error", () => undefined).end();
  });
  await new Promise<void>((resolve) => listener.server.listen(0, "127.0.0.1", resolve));
  listener.port = (listener.server.address() as { port: number }).port;
  listener.url = `postgresql://owner:secret@127.0.0.1:${listener.port}/production`;
  return listener;
}

let own: Listener;
let started: Listener;
const shell = { DATABASE_URL: process.env.DATABASE_URL, DIRECT_URL: process.env.DIRECT_URL, CI: process.env.CI };

beforeEach(async () => {
  own = await listen();
  started = await listen();
  process.env.DATABASE_URL = own.url;
  delete process.env.DIRECT_URL;
});

afterEach(async () => {
  for (const [name, value] of Object.entries(shell)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  for (const { server } of [own, started]) await new Promise((resolve) => server.close(resolve));
  removeTemporaryRoots();
});

const API = { image: "shop-api", ports: [{ target: 4000 }] };
const POSTGRES = { image: "postgres:17.12-alpine", environment: { POSTGRES_USER: "app", POSTGRES_PASSWORD: "app" }, ports: [{ target: 5432 }] };

function project(options: { compose?: boolean; commands?: Record<string, string> } = {}): string {
  const touch = (what: string) => `node touch.cjs ${what}`;
  return fakeProject({
    installed: true,
    config: { schemaVersion: 4, name: "shop", shape: "backend", backend: { architecture: "server", stack: "express" }, packageManager: "npm" },
    packageJson: { scripts: {} },
    record: { stack: "express", commands: options.commands ?? { migrate: touch("migrate"), seed: touch("seed"), "test:integration": touch("integration") } },
    files: {
      "touch.cjs": TOUCH,
      ".env": `DATABASE_URL=${own.url}\nDIRECT_URL=${own.url}\n`,
      ...(options.compose === false ? {} : { "docker-compose.yml": "services:\n  api: {}\n" }),
    },
  });
}

async function verify(root: string, compose: unknown, options: { env?: Record<string, string>; only?: RegExp } = {}) {
  const docker: string[] = [];
  const runner = (async (spec, runOptions) => {
    if (spec.command !== "docker") return runCommand(spec, runOptions);
    docker.push(spec.args.slice(spec.args.indexOf("-p") + 2).join(" "));
    if (spec.args.includes("config")) return { code: 0, output: JSON.stringify(compose) };
    if (spec.args.includes("port")) return { code: 0, output: spec.args.includes("postgres") ? `127.0.0.1:${started.port}` : "" };
    return { code: 0, output: "" };
  }) as CommandRunner;
  const run = await runVerify({
    project: loadVerifyProject(root),
    praxisVersion: "2.5.1",
    steps: defaultSteps().filter((step) => (options.only ?? /^(tests\.(database|integration|database-down)|runtime\.(up|migrate|seed|down))$/).test(step.id)),
    run: runner,
    httpGet: fakeHttp(),
    env: { ...process.env, CI: undefined, ...options.env },
    findExecutable: allTools,
    toolReady: () => ({ ok: true, detail: "" }),
    signals: { on: vi.fn(), off: vi.fn(), exit: vi.fn() },
  });
  const log = path.join(root, "touched.log");
  return {
    run,
    docker,
    touched: existsSync(log) ? readFileSync(log, "utf8").trim().split("\n") : [],
    step: (id: string) => run.report.steps.find((item) => item.id === id),
  };
}

describe("the project's own database", () => {
  it("is what its commands reach when nothing stops them (the listener works)", async () => {
    const root = project();
    const result = await runCommand({ command: "node touch.cjs migrate", args: [], cwd: root, shell: true, display: "" });
    expect(result.code).toBe(0);
    expect(own.connections).toBe(2);
  });

  it("is not migrated, seeded or tested when the Compose file has no PostgreSQL service", async () => {
    const root = project();
    // The tests phase fails first, so the runtime phase is run on its own too.
    const tests = await verify(root, { services: { api: API } });
    expect(tests.step("tests.database")).toMatchObject({ ok: false, findings: [{
      rule: "tests/no-database",
      message: expect.stringContaining("The Compose file has no PostgreSQL service, so \"node touch.cjs integration\" would have run against the project's own DATABASE_URL. Nothing was run"),
      fix: expect.stringMatching(/Add a postgres service to .*docker-compose\.yml, or set PRAXIS_VERIFY_DATABASE_URL/),
    }] });
    expect(tests.run.skipped.map((item) => item.id)).toContain("tests.integration");
    const runtime = await verify(root, { services: { api: API } }, { only: /^runtime\.(up|migrate|seed|down)$/ });
    expect(runtime.step("runtime.migrate")).toMatchObject({ ok: false, findings: [{ rule: "runtime/migrate", message: expect.stringContaining("\"node touch.cjs migrate\" would have run against") }] });
    expect(runtime.step("runtime.seed")).toMatchObject({ ok: false, findings: [{ rule: "runtime/seed" }] });
    expect(runtime.step("runtime.down")).toMatchObject({ ok: true });
    expect(runtime.touched).toEqual([]);
    expect(own.connections).toBe(0);
  });

  it("is not used when PostgreSQL publishes no port, or when there is no Compose file", async () => {
    const unpublished = { services: { api: API, db: { image: "postgres:17" } } };
    const docker = await verify(project(), unpublished, { only: /^runtime\.(up|migrate|down)$/ });
    expect(docker.step("runtime.migrate")).toMatchObject({ ok: false, findings: [{ message: expect.stringContaining('The "db" service publishes no port for 5432') }] });
    expect(docker.touched).toEqual([]);
    const none = await verify(project({ compose: false }), {});
    expect(none.step("tests.database")).toMatchObject({ ok: false, findings: [{ rule: "tests/no-database", message: expect.stringContaining("no Compose file") }] });
    expect(none.touched).toEqual([]);
    expect(own.connections).toBe(0);
  });

  it("gives way to the database verify started, in every variable that names one", async () => {
    const { run, touched } = await verify(project(), { services: { api: API, postgres: POSTGRES } });
    expect(run.report.ok).toBe(true);
    // migrate and integration in the tests phase, migrate and seed in the runtime phase: DATABASE_URL and DIRECT_URL each.
    expect(touched).toHaveLength(8);
    expect(touched.every((line) => line.endsWith(` ${started.port} true`))).toBe(true);
    expect(own.connections).toBe(0);
  });

  it("gives way to PRAXIS_VERIFY_DATABASE_URL, and to CI's DATABASE_URL", async () => {
    for (const env of [{ PRAXIS_VERIFY_DATABASE_URL: started.url }, { CI: "true", DATABASE_URL: started.url }]) {
      const before = started.connections;
      const { run } = await verify(project(), { services: { api: API } }, { env });
      expect(run.report.ok).toBe(true);
      expect(started.connections).toBeGreaterThan(before);
    }
    expect(own.connections).toBe(0);
  });

  it("is hidden from the unit tests, which say what to do when they need one", async () => {
    const root = project({ commands: { test: "node touch.cjs unit" } });
    const { step, touched } = await verify(root, {}, { only: /^tests\.unit$/ });
    expect(touched).toEqual(["unit DATABASE_URL 9 false", "unit DIRECT_URL 9 false"]);
    expect(step("tests.unit")!.findings.at(-1)).toMatchObject({ rule: "verify/no-database", fix: expect.stringContaining("test:integration") });
    expect(own.connections).toBe(0);
  });

  it("stops the runtime phase before anything starts when a Compose service would connect to it", async () => {
    const compose = {
      services: {
        api: { ...API, environment: { DATABASE_URL: "postgresql://owner:secret@db.example.com:5432/production" } },
        migrate: { environment: { DIRECT_URL: "postgres://postgres/app?host=/cloudsql,db.example.com" } },
        worker: { network_mode: "host", environment: { DATABASE_URL: own.url } },
        postgres: POSTGRES,
      },
    };
    const { step, docker } = await verify(project(), compose, { only: /^runtime\./ });
    expect(step("runtime.up")!.findings.map((finding) => [finding.rule, finding.message.split(",")[0]])).toEqual([
      ["runtime/outside-database", "The \"api\" service would connect to the database at db.example.com (its DATABASE_URL)"],
      ["runtime/outside-database", "The \"migrate\" service would connect to the database at /cloudsql (its DIRECT_URL)"],
      ["runtime/outside-database", "The \"worker\" service would connect to the database at 127.0.0.1 (its DATABASE_URL)"],
    ]);
    expect(JSON.stringify(step("runtime.up"))).not.toContain("secret");
    expect(docker).toEqual(["config --format json"]);
  });
});

describe("data the person's own stack keeps", () => {
  const compose = {
    name: "praxis-verify-shop",
    services: {
      postgres: {
        ...POSTGRES,
        volumes: [
          { type: "bind", source: "/work/shop/data", target: "/var/lib/postgresql/data" },
          { type: "bind", source: "/work/shop/init", target: "/docker-entrypoint-initdb.d" },
        ],
      },
    },
    volumes: { cache: { name: "praxis-verify-shop_cache" }, data: { name: "shop_data" }, old: { name: "old", external: true } },
  };

  it("is replaced by volumes of the run's own", () => {
    const yaml = overrideYaml(compose);
    expect(yaml).toContain('    volumes:\n      - type: volume\n        source: "praxis-verify-postgres-data"\n        target: "/var/lib/postgresql/data"\n');
    expect(yaml).not.toContain("docker-entrypoint-initdb.d");
    expect(yaml.slice(yaml.indexOf("\nvolumes:"))).toBe(
      '\nvolumes:\n  "data": !override\n    name: "praxis-verify-shop_data"\n  "old": !override\n    name: "praxis-verify-shop_old"\n' +
      '  "praxis-verify-postgres-data": !override\n    name: "praxis-verify-shop_praxis-verify-postgres-data"\n',
    );
  });

  // Reads configuration only: no daemon, nothing started.
  it.skipIf(spawnSync("docker", ["compose", "version"]).status !== 0)("as Docker Compose resolves the override", () => {
    const root = fakeProject({ files: {
      "docker-compose.yml": "services:\n  postgres:\n    image: postgres:17\n    ports: ['5432:5432']\n    volumes: ['./data:/var/lib/postgresql/data', './init:/docker-entrypoint-initdb.d', 'old:/old']\nvolumes:\n  data: { name: shop_data }\n  old: { external: true }\n",
    } });
    const config = (...files: string[]) => {
      const result = spawnSync("docker", ["compose", ...files.flatMap((file) => ["-f", file]), "-p", "praxis-verify-shop", "config", "--format", "json"], { cwd: root, encoding: "utf8" });
      expect(result.status, result.stderr).toBe(0);
      return JSON.parse(result.stdout);
    };
    const file = path.join(fakeProject({ files: { "override.yml": overrideYaml(config("docker-compose.yml")) } }), "override.yml");
    const merged = config("docker-compose.yml", file);
    expect(merged.services.postgres.volumes.map((volume: { type: string; source: string; target: string }) => [volume.type, path.basename(volume.source), volume.target])).toEqual(expect.arrayContaining([
      ["volume", "praxis-verify-postgres-data", "/var/lib/postgresql/data"],
      ["bind", "init", "/docker-entrypoint-initdb.d"],
      ["volume", "old", "/old"],
    ]));
    expect(merged.volumes.old).toEqual({ name: "praxis-verify-shop_old" });
    expect(Object.values(merged.volumes as Record<string, { name: string }>).every((volume) => volume.name.startsWith("praxis-verify-shop_"))).toBe(true);
  });
});

describe("Convex's own deployment", () => {
  it("is not named in the copy verify pushes from", () => {
    const root = fakeProject({ installed: true, files: { ".env": "CONVEX_DEPLOY_KEY=prod:x|y\n", ".env.local": "CONVEX_DEPLOYMENT=dev:x\n", ".env.example": "A=\n", "convex/schema.ts": "" } });
    const copy = copyForLocalBackend(root);
    expect([".env", ".env.local", ".env.example", "convex/schema.ts"].map((file) => existsSync(path.join(copy, file)))).toEqual([false, false, true, true]);
  });

  it("is removed from the environment of a command (undefined unsets a variable)", async () => {
    const result = await runCommand({ command: process.execPath, args: ["-p", "String(process.env.DATABASE_URL)"], cwd: process.cwd(), display: "", env: { DATABASE_URL: undefined } });
    expect(result.output.trim()).toBe("undefined");
  });
});
