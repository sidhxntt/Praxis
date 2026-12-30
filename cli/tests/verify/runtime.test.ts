import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { composeProjectName, missingSecrets, overrideYaml, postgresUrl, readDotenv, targetPorts } from "../../src/verify/compose";
import { advertisedCommand, testServices } from "../../src/verify/steps/tests";
import { loadVerifyProject } from "../../src/verify/project";
import { runCapabilityProbes } from "../../src/verify/probes";
import { runVerify } from "../../src/verify/runner";
import { defaultSteps } from "../../src/verify/steps";
import { NO_DATABASE_URL } from "../../src/verify/steps/common";
import { publishedPort } from "../../src/verify/steps/runtime";
import { VerifyToolsMissingError } from "../../src/verify/tools";
import type { CommandResult, CommandRunner, CommandSpec, HttpRequestOptions, VerifyContext } from "../../src/verify/types";
import { allTools, fakeHttp, fakeProject, removeTemporaryRoots } from "./helpers";

afterEach(removeTemporaryRoots);

/**
 * The tests and runtime phases against a scripted Docker: each `docker
 * compose` call is answered from what a real Compose would say, and the
 * override file verify writes is captured while it exists.
 */

const ginConfig = { schemaVersion: 3, praxisVersion: "1.4.6", name: "api", projectType: "pro-backend", pro: { stack: "go-gin", requestedCapabilities: [], resolvedCapabilities: [] } };
const expressV4 = {
  schemaVersion: 4,
  praxisVersion: "2.0.0",
  name: "shop",
  shape: "backend",
  backend: { architecture: "server", stack: "express", database: "postgres" },
  packageManager: "npm",
};

/** What `docker compose config --format json` prints for an Express project. */
const expressCompose = {
  services: {
    postgres: {
      image: "postgres:17.12-alpine",
      environment: { POSTGRES_USER: "app", POSTGRES_PASSWORD: "app", POSTGRES_DB: "app" },
      ports: [{ target: 5432, published: "5432", host_ip: "127.0.0.1" }],
    },
    migrate: { environment: { DATABASE_URL: "postgresql://app:app@postgres:5432/app" } },
    api: {
      environment: { NODE_ENV: "production", PORT: "4000", DATABASE_URL: "postgresql://app:app@postgres:5432/app" },
      ports: [{ target: 4000, published: "4000", host_ip: "127.0.0.1" }],
    },
  },
};

/** The same with the Redis service redis-cache brings, which its integration tests use. */
const expressComposeWithRedis = {
  services: { ...expressCompose.services, redis: { image: "redis:8.8.6-alpine", ports: [{ target: 6379 }] } },
};
const REDIS_PORT = { "redis 6379": "127.0.0.1:56379" };

const composeYaml = "services:\n  postgres:\n    image: postgres:17.12-alpine\n  migrate:\n    build: .\n  api:\n    build: .\n";

interface Call extends CommandSpec {
  /** The override file's text at the time of the call. */
  override?: string;
}

/**
 * A scripted runner: `docker compose ... config` prints `config`, `port <service> <port>`
 * prints a free port, everything else succeeds unless `fail` names a prefix of its display.
 */
function scriptedDocker(config: unknown, fail: Record<string, Partial<CommandResult>> = {}, extraPorts: Record<string, string> = {}): CommandRunner & { calls: Call[] } {
  const calls: Call[] = [];
  const ports: Record<string, string> = { "postgres 5432": "127.0.0.1:55432", "api 4000": "127.0.0.1:54000", "api 8080": "0.0.0.0:58080", ...extraPorts };
  const runner = (async (spec: CommandSpec) => {
    const overrideAt = spec.args.indexOf("-f", spec.args.indexOf("-f") + 1);
    const overrideFile = overrideAt > 0 ? spec.args[overrideAt + 1] : undefined;
    calls.push({ ...spec, override: overrideFile && existsSync(overrideFile) ? readFileSync(overrideFile, "utf8") : undefined });
    const failing = Object.keys(fail).find((prefix) => spec.display.startsWith(prefix) || spec.display.includes(prefix));
    if (failing) return { code: 1, output: "", ...fail[failing] };
    if (spec.args.includes("config")) return { code: 0, output: JSON.stringify(config) };
    const port = spec.args.indexOf("port");
    if (spec.command === "docker" && port > 0) return { code: 0, output: `${ports[`${spec.args[port + 1]} ${spec.args[port + 2]}`] ?? ""}\n` };
    return { code: 0, output: "" };
  }) as CommandRunner & { calls: Call[] };
  runner.calls = calls;
  return runner;
}

/**
 * The Express API as the jwt-auth and redis-cache specs see it: register,
 * login and /api/v1/me with the error envelope, and readiness that follows
 * `redis.down` (the scripted Docker flips it on compose stop/start redis).
 */
function fakeApi(overrides: Record<string, number> = {}, redis = { down: false }) {
  const requests: Array<{ url: string; options: HttpRequestOptions }> = [];
  const users = new Set<string>();
  // Refresh tokens: each works once, and a revoked one is refused.
  const used = new Set<string>();
  let issued = 0;
  const envelope = (status: number, code: string) => ({
    status,
    body: JSON.stringify({ error: { status, code, message: code, requestId: "01JREQUEST" } }),
    headers: status === 401 ? { "www-authenticate": "Bearer" } : {},
  });
  const request = async (url: string, options: HttpRequestOptions) => {
    requests.push({ url, options });
    const { pathname } = new URL(url);
    const auth = options.headers?.authorization;
    // The real token, the real token with its signature replaced, or anything else.
    const kind = auth === "Bearer header.payload.signature" ? " token" : auth === "Bearer header.payload.forged-signature" ? " tampered" : " forged";
    const key = `${options.method} ${pathname}${auth ? kind : ""}`;
    if (overrides[key] !== undefined) return { status: overrides[key], body: "{}" };
    const body = options.json as { email: string; password: string; refresh: string } | undefined;
    if (key === "GET /api/v1/health/ready") {
      return redis.down ? { status: 503, body: JSON.stringify({ status: "unavailable" }) } : { status: 200, body: JSON.stringify({ status: "ready" }) };
    }
    if (key === "GET /api/v1/health/live") return { status: 200, body: JSON.stringify({ status: "ok" }) };
    if (key === "POST /api/v1/auth/register") {
      // bcrypt reads 72 bytes: a longer password is a validation error, as on every stack.
      if (Buffer.byteLength(body!.password, "utf8") > 72) {
        return { status: 422, body: JSON.stringify({ error: { status: 422, code: "validation_failed", message: "invalid", details: { password: ["Use at most 72 bytes."] }, requestId: "01JREQUEST" } }) };
      }
      const email = body!.email.toLowerCase();
      if (users.has(email)) return envelope(409, "conflict");
      users.add(email);
      return { status: 201, body: JSON.stringify({ user: { email }, token: "header.payload.signature" }) };
    }
    if (key === "POST /api/v1/auth/login") {
      if (body!.password === "wrong-password") return envelope(401, "unauthorized");
      return { status: 200, body: JSON.stringify({ token: "header.payload.signature", refresh: `refresh.payload.${++issued}` }) };
    }
    if (key === "POST /api/v1/auth/token/refresh" || key === "POST /api/v1/auth/token/revoke") {
      const known = /^refresh\.payload\.\d+$/.test(body!.refresh);
      const first = known && !used.has(body!.refresh);
      if (known) used.add(body!.refresh);
      if (key.endsWith("revoke")) return known ? { status: 204, body: "" } : envelope(401, "invalid_refresh_token");
      if (!first) return envelope(401, "invalid_refresh_token");
      return { status: 200, body: JSON.stringify({ access: "header.payload.signature", refresh: `refresh.payload.${++issued}` }) };
    }
    if (key === "GET /api/v1/me token") return { status: 200, body: JSON.stringify({ user: { email: [...users][0] } }) };
    return envelope(401, "unauthorized");
  };
  return Object.assign(request, { requests });
}

function expressProject(options: { record?: Record<string, unknown>; scripts?: Record<string, string>; env?: string } = {}): string {
  return fakeProject({
    config: expressV4,
    installed: true,
    packageJson: { scripts: { lint: "eslint .", test: "vitest run --project unit", "test:integration": "vitest run --project integration", migrate: "prisma migrate deploy", ...options.scripts } },
    record: { architectureVersion: 1, stack: "express", capabilities: ["jwt-auth"], ...options.record },
    files: {
      "docker-compose.yml": composeYaml,
      ".env.example": options.env ?? "DATABASE_URL=postgresql://app:change-me@localhost:5432/app\nJWT_SIGNING_KEY=\nCORS_ORIGIN=\nSTRIPE_SECRET=\n",
    },
  });
}

async function verify(root: string, options: { fast?: boolean; runner?: CommandRunner; request?: ReturnType<typeof fakeApi>; env?: Record<string, string>; http?: ReturnType<typeof fakeHttp> } = {}) {
  return runVerify({
    project: loadVerifyProject(root),
    praxisVersion: "2.0.0",
    fast: options.fast,
    steps: defaultSteps().filter((step) => step.id !== "static.doctor" && step.id !== "static.doctor-architecture"),
    run: options.runner ?? scriptedDocker(expressCompose),
    httpGet: options.http ?? fakeHttp(),
    request: options.request ?? fakeApi(),
    env: options.env ?? {},
    findExecutable: allTools,
    sleep: async () => undefined,
    signals: { on: vi.fn(), off: vi.fn(), exit: vi.fn() },
  });
}

/** The part of a Compose project's name that stands for its folder, which is another one in every run of these tests. */
const withoutFolder = (text: string) => text.replace(/(praxis-verify-[a-z-]+)-[0-9a-f]{6}(?=[ -]|$)/g, "$1");
const dockerCalls = (runner: { calls: Call[] }) =>
  runner.calls.filter((call) => call.command === "docker").map((call) => withoutFolder(call.args.slice(call.args.indexOf("-p") + 1).join(" ")));

describe("the integration tests' PostgreSQL", () => {
  it("is started from the Compose file on a free port, migrated, used by the tests and removed", async () => {
    const runner = scriptedDocker(expressCompose);
    const run = await verify(expressProject(), { runner, fast: true });
    expect(run.report.ok).toBe(true);
    expect(run.report.steps.filter((step) => step.id.startsWith("tests.")).map((step) => step.id)).toEqual([
      "tests.unit", "tests.database", "tests.integration", "tests.database-down",
    ]);
    expect(dockerCalls(runner)).toEqual([
      "praxis-verify-shop-tests config --format json",
      "praxis-verify-shop-tests up --wait --wait-timeout 300 postgres",
      "praxis-verify-shop-tests port postgres 5432",
      "praxis-verify-shop-tests down --volumes --remove-orphans",
    ]);
    const url = "postgresql://app:app@127.0.0.1:55432/app";
    const migrate = runner.calls.find((call) => call.display === "npm run migrate")!;
    const integration = runner.calls.find((call) => call.display === "npm run test:integration")!;
    expect(migrate.env).toEqual({ DATABASE_URL: url });
    expect(integration.env).toEqual({ DATABASE_URL: url });
    // The unit tests need no database, so they get one nothing listens on.
    expect(runner.calls.find((call) => call.display === "npm run test")!.env).toEqual({ DATABASE_URL: NO_DATABASE_URL });
    // Every published port moves to a free loopback port; the project's own file is untouched.
    const up = runner.calls.find((call) => call.args.includes("up"))!;
    expect(up.override).toContain('"postgres":\n    ports: !override\n      - target: 5432\n        host_ip: "127.0.0.1"');
    expect(existsSync(up.args[up.args.indexOf("-f", up.args.indexOf("-f") + 1) + 1])).toBe(false);
  });

  it("starts the services the capabilities' integration tests need beside it, with the variables the CI job sets", async () => {
    const redpanda = ["redpanda", "start", "--kafka-addr", "internal://0.0.0.0:9092,external://0.0.0.0:19092", "--advertise-kafka-addr", "internal://redpanda:9092,external://localhost:19092"];
    const compose = {
      services: {
        ...expressCompose.services,
        api: {
          ...expressCompose.services.api,
          environment: { ...expressCompose.services.api.environment, S3_BUCKET: "praxis", S3_ACCESS_KEY: "praxis", S3_SECRET_KEY: "local-development-only-object-storage-secret", S3_REGION: "us-east-1" },
        },
        redis: { image: "redis:8.8.6-alpine", ports: [{ target: 6379 }] },
        redpanda: { image: "docker.redpanda.com/redpandadata/redpanda:v25.3.6", command: redpanda, ports: [{ target: 19092 }] },
        "kafka-init": { image: "docker.redpanda.com/redpandadata/redpanda:v25.3.6" },
        elasticsearch: { image: "docker.elastic.co/elasticsearch/elasticsearch:9.5.0", ports: [{ target: 9200 }] },
        "object-storage": { image: "versity/versitygw:v1.12.0", ports: [{ target: 7070 }] },
        mailpit: { image: "axllent/mailpit:v1.27.8", ports: [{ target: 1025 }, { target: 8025 }] },
      },
    };
    const runner = scriptedDocker(compose, {}, {
      "redis 6379": "127.0.0.1:56379",
      "elasticsearch 9200": "127.0.0.1:59200",
      "object-storage 7070": "127.0.0.1:57070",
      "mailpit 1025": "127.0.0.1:51025",
      "mailpit 8025": "127.0.0.1:58025",
    });
    const project = expressProject({ record: { capabilities: ["jwt-auth", "redis-cache", "background-jobs", "email-tasks", "object-storage", "search", "kafka"] } });
    const run = await verify(project, { runner, fast: true });
    expect(run.report.ok).toBe(true);
    const calls = dockerCalls(runner);
    expect(calls).toContain("praxis-verify-shop-tests up --wait --wait-timeout 300 postgres redis redpanda elasticsearch object-storage mailpit");
    expect(calls).toContain("praxis-verify-shop-tests run --rm kafka-init");
    // Kafka clients connect to the address the broker advertises, so verify picks its host port.
    const up = runner.calls.find((call) => call.args.includes("up"))!;
    const published = /"redpanda":\n {4}ports: !override\n {6}- target: 19092\n {8}published: "(\d+)"/.exec(up.override ?? "")?.[1];
    expect(published).toBeDefined();
    expect(up.override).toContain(`      - "internal://redpanda:9092,external://127.0.0.1:${published}"`);
    expect(up.override).toContain('      - "internal://0.0.0.0:9092,external://0.0.0.0:19092"');
    const integration = runner.calls.find((call) => call.display === "npm run test:integration")!;
    expect(integration.env).toEqual({
      DATABASE_URL: "postgresql://app:app@127.0.0.1:55432/app",
      REDIS_URL: "redis://127.0.0.1:56379/0",
      KAFKA_BROKERS: `127.0.0.1:${published}`,
      ELASTICSEARCH_URL: "http://127.0.0.1:59200",
      S3_ENDPOINT: "http://127.0.0.1:57070",
      S3_REGION: "us-east-1",
      S3_BUCKET: "praxis",
      S3_ACCESS_KEY: "praxis",
      S3_SECRET_KEY: "local-development-only-object-storage-secret",
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: "51025",
      SMTP_USE_TLS: "false",
      MAILPIT_URL: "http://127.0.0.1:58025",
    });
    // Migrations need only the database.
    expect(runner.calls.find((call) => call.display === "npm run migrate")!.env).toEqual({ DATABASE_URL: "postgresql://app:app@127.0.0.1:55432/app" });
    expect(calls.at(-1)).toBe("praxis-verify-shop-tests down --volumes --remove-orphans");
  });

  it("fails with the capability when the Compose file lacks a service its integration tests need", async () => {
    const runner = scriptedDocker(expressCompose);
    const run = await verify(expressProject({ record: { capabilities: ["jwt-auth", "search"] } }), { runner, fast: true });
    expect(run.report.steps.find((step) => step.id === "tests.database")).toMatchObject({
      ok: false,
      findings: [expect.objectContaining({ rule: "tests/services", message: expect.stringContaining("no service for search") })],
    });
    expect(dockerCalls(runner)).not.toContainEqual(expect.stringContaining(" up "));
  });

  it("chooses services by capability (implied ones included) and rewrites only the advertised Kafka listener", () => {
    const config = { services: { redis: {}, mailpit: {}, cache: { image: "valkey/valkey:9" } } };
    expect(testServices(["redis-cache"], config).found.map((item) => item.service)).toEqual(["redis"]);
    expect(testServices(["jwt-auth"], config)).toEqual({ found: [], missing: [] });
    expect(testServices(["email-tasks", "kafka"], config)).toMatchObject({ found: [{ service: "mailpit" }], missing: ["kafka"] });
    expect(testServices(["redis-cache"], { services: { cache: { image: "valkey/valkey:9" } } }).found.map((item) => item.service)).toEqual(["cache"]);
    expect(advertisedCommand("redpanda start --advertise-kafka-addr=external://localhost:19092", 19092, 41000))
      .toEqual(["redpanda", "start", "--advertise-kafka-addr=external://127.0.0.1:41000"]);
    expect(advertisedCommand(["redpanda", "start", "--kafka-addr", "external://0.0.0.0:19092"], 19092, 41000)).toBeUndefined();
    expect(advertisedCommand(undefined, 19092, 41000)).toBeUndefined();
  });

  it("is the one CI provides (CI=true and DATABASE_URL) or PRAXIS_VERIFY_DATABASE_URL, never a local DATABASE_URL", async () => {
    for (const [env, url] of [
      [{ CI: "true", DATABASE_URL: "postgresql://app:app@localhost:5432/app" }, "postgresql://app:app@localhost:5432/app"],
      [{ PRAXIS_VERIFY_DATABASE_URL: "postgresql://me@127.0.0.1:6543/scratch", DATABASE_URL: "postgresql://me@127.0.0.1/dev" }, "postgresql://me@127.0.0.1:6543/scratch"],
    ] as const) {
      const runner = scriptedDocker(expressCompose);
      const run = await verify(expressProject(), { runner, fast: true, env });
      expect(dockerCalls(runner)).toEqual([]);
      expect(run.report.steps.map((step) => step.id)).not.toContain("tests.database-down");
      expect(runner.calls.find((call) => call.display === "npm run test:integration")!.env).toEqual({ DATABASE_URL: url });
    }
    const local = scriptedDocker(expressCompose);
    await verify(expressProject(), { runner: local, fast: true, env: { DATABASE_URL: "postgresql://me@127.0.0.1/dev" } });
    expect(dockerCalls(local)[0]).toBe("praxis-verify-shop-tests config --format json");
  });

  it("skips the integration tests when it does not start, and still removes what it started", async () => {
    const runner = scriptedDocker(expressCompose, { "npm run migrate": { code: 1, output: "Error: P3018 A migration failed to apply.\nmigration 20261222000000_users failed" } });
    const run = await verify(expressProject(), { runner, fast: true });
    expect(run.report.steps.find((step) => step.id === "tests.database")).toMatchObject({
      ok: false,
      findings: [{ rule: "tests/migrate", message: expect.stringContaining("migration 20261222000000_users failed") }],
    });
    expect(run.skipped.map((item) => item.id)).toEqual(["tests.integration"]);
    expect(dockerCalls(runner).at(-1)).toBe("praxis-verify-shop-tests down --volumes --remove-orphans");
  });

  it("needs Docker, unless a database URL is given and --fast leaves out the runtime checks", async () => {
    const root = expressProject();
    const attempt = (env: Record<string, string>, fast: boolean) => runVerify({
      project: loadVerifyProject(root),
      praxisVersion: "2.0.0",
      fast,
      steps: defaultSteps(),
      env,
      findExecutable: (name) => (name === "docker" ? undefined : `/usr/bin/${name}`),
      signals: { on: vi.fn(), off: vi.fn(), exit: vi.fn() },
    }).then(() => undefined, (error: unknown) => error as VerifyToolsMissingError);

    const full = await attempt({}, false);
    expect(full).toBeInstanceOf(VerifyToolsMissingError);
    expect(full!.exitCode).toBe(3);
    expect(full!.message).toBe(
      "praxiflow verify did not run: required tools are missing from PATH:\n" +
        "  - docker, needed to start PostgreSQL for the integration tests and to run the runtime checks (docker compose up --wait): " +
        "https://docs.docker.com/get-docker/ (Docker Desktop, or Docker Engine with the Compose plugin); " +
        "or set PRAXIS_VERIFY_DATABASE_URL to a PostgreSQL database verify may migrate and test against and pass --fast",
    );
    expect((await attempt({}, true))!.message).toContain("or set PRAXIS_VERIFY_DATABASE_URL");
    expect((await attempt({ PRAXIS_VERIFY_DATABASE_URL: "postgresql://x@y/z" }, false))!.message).toContain("or pass --fast to skip those checks");
  });

  it("reports a Docker whose daemon is not running as an environment error (exit code 3)", async () => {
    const error = await runVerify({
      project: loadVerifyProject(expressProject()),
      praxisVersion: "2.0.0",
      fast: true,
      env: {},
      findExecutable: allTools,
      toolReady: (name) => (name === "docker" ? { ok: false, detail: "Cannot connect to the Docker daemon at unix:///var/run/docker.sock." } : { ok: true, detail: "" }),
      signals: { on: vi.fn(), off: vi.fn(), exit: vi.fn() },
    }).catch((caught: unknown) => caught as VerifyToolsMissingError);
    expect(error).toBeInstanceOf(VerifyToolsMissingError);
    expect(error.exitCode).toBe(3);
    expect(error.message).toContain("required tools are missing or not running");
    expect(error.message).toContain("docker, needed to start PostgreSQL for the integration tests, is installed but its daemon is not running");
    expect(error.message).toContain("Cannot connect to the Docker daemon");
  });
});

describe("the runtime steps", () => {
  it("start the whole stack on free ports with throwaway secrets, migrate, call health and the probes, and tear down", async () => {
    const runner = scriptedDocker(expressCompose);
    const http = fakeHttp();
    const request = fakeApi();
    const run = await verify(expressProject({ scripts: { seed: "tsx prisma/seed.ts" } }), { runner, http, request });
    expect(run.report.ok).toBe(true);
    expect(run.report.steps.filter((step) => step.id.startsWith("runtime.")).map((step) => step.id)).toEqual([
      "runtime.up", "runtime.migrate", "runtime.seed", "runtime.health", "runtime.probes", "runtime.down",
    ]);
    const runtime = dockerCalls(runner).filter((call) => call.startsWith("praxis-verify-shop "));
    expect(runtime).toEqual([
      "praxis-verify-shop config --format json",
      "praxis-verify-shop up --build --wait --wait-timeout 900",
      // The Compose file's one-shot migrate service, as a deployment applies migrations.
      "praxis-verify-shop run --rm migrate",
      // Seed runs on the host, against the stack's PostgreSQL.
      "praxis-verify-shop port postgres 5432",
      "praxis-verify-shop port api 4000",
      "praxis-verify-shop down --volumes --remove-orphans --rmi local",
    ]);
    expect(runner.calls.find((call) => call.display === "npm run seed")!.env).toEqual({ DATABASE_URL: "postgresql://app:app@127.0.0.1:55432/app" });
    expect(http.urls).toEqual([
      "http://127.0.0.1:54000/api/v1/health/live",
      "http://127.0.0.1:54000/api/v1/health/ready",
      "http://127.0.0.1:54000/api/v1/health/startup",
    ]);
    // The secrets .env.example leaves empty get throwaway values; other empty values stay unset.
    const up = runner.calls.find((call) => call.args.includes("up") && call.args.includes("--build"))!;
    expect(up.override).toMatch(/"api":\n {4}ports: !override\n {6}- target: 4000\n {8}host_ip: "127\.0\.0\.1"\n {4}environment:\n {6}JWT_SIGNING_KEY: "[0-9a-f]{48}"\n {6}STRIPE_SECRET: "[0-9a-f]{48}"\n/);
    expect(up.override).not.toContain("CORS_ORIGIN");
    // The jwt-auth spec: register (twice: a conflict, then a password over bcrypt's 72 bytes),
    // log in (and a wrong password), then /me
    // without a token (and its error envelope), with a forged token, with the real token's
    // signature replaced, with the refresh token and with the token; then the refresh token
    // rotates once, the rotated access token works, and the rotated refresh token is revoked.
    expect(request.requests.map(({ url, options }) => `${options.method} ${new URL(url).pathname}`)).toEqual([
      "POST /api/v1/auth/register", "POST /api/v1/auth/register", "POST /api/v1/auth/register", "POST /api/v1/auth/login", "POST /api/v1/auth/login",
      "GET /api/v1/me", "GET /api/v1/me", "GET /api/v1/me", "GET /api/v1/me", "GET /api/v1/me", "GET /api/v1/me",
      "POST /api/v1/auth/token/refresh", "POST /api/v1/auth/token/refresh", "GET /api/v1/me",
      "POST /api/v1/auth/token/revoke", "POST /api/v1/auth/token/refresh",
    ]);
    expect(request.requests.map(({ options }) => options.headers?.authorization).filter(Boolean)).toEqual([
      "Bearer forged.token.value", "Bearer header.payload.forged-signature", "Bearer refresh.payload.1",
      "Bearer header.payload.signature", "Bearer header.payload.signature",
    ]);
    expect(request.requests.filter(({ url }) => url.includes("/token/")).map(({ options }) => (options.json as { refresh: string }).refresh)).toEqual([
      "refresh.payload.1", "refresh.payload.1", "refresh.payload.2", "refresh.payload.2",
    ]);
    // Nothing of jwt-auth is pending on Express any more.
    const probes = run.report.steps.find((step) => step.id === "runtime.probes")!;
    expect(probes.ok).toBe(true);
    expect(probes.findings.filter((finding) => finding.message.includes("jwt-auth"))).toEqual([]);
  });

  it("fail the probes when a capability misbehaves, naming the spec's probe", async () => {
    const run = await verify(expressProject(), { request: fakeApi({ "GET /api/v1/me forged": 200 }) });
    expect(run.report.steps.find((step) => step.id === "runtime.probes")).toEqual({
      id: "runtime.probes",
      ok: false,
      durationMs: expect.any(Number),
      findings: [
        expect.objectContaining({ rule: "probe/jwt-auth", message: "jwt-auth: the protected route refuses a forged token: status 200, expected 401: {}." }),
      ],
    });
    expect(run.report.steps.at(-1)).toMatchObject({ id: "runtime.down", ok: true });
  });

  it("fail the jwt-auth spec when the API accepts the real token with its signature replaced (it decodes without verifying)", async () => {
    const run = await verify(expressProject(), { request: fakeApi({ "GET /api/v1/me tampered": 200 }) });
    expect(run.report.steps.find((step) => step.id === "runtime.probes")).toEqual({
      id: "runtime.probes",
      ok: false,
      durationMs: expect.any(Number),
      findings: [
        expect.objectContaining({
          rule: "probe/jwt-auth",
          message: "jwt-auth: the protected route refuses the real token with its signature replaced: status 200, expected 401: {}.",
        }),
      ],
    });
    expect(run.report.steps.at(-1)).toMatchObject({ id: "runtime.down", ok: true });
  });

  it("run the redis-cache spec: readiness follows Redis through docker compose stop and start", async () => {
    const redis = { down: false };
    const docker = scriptedDocker(expressComposeWithRedis, {}, REDIS_PORT);
    const runner = (async (spec: CommandSpec) => {
      if (spec.args.includes("stop") && spec.args.includes("redis")) redis.down = true;
      if (spec.args.includes("start") && spec.args.includes("redis")) redis.down = false;
      return docker(spec);
    }) as CommandRunner;
    const run = await verify(expressProject({ record: { capabilities: ["redis-cache"] } }), { runner, request: fakeApi({}, redis) });
    expect(run.report.steps.find((step) => step.id === "runtime.probes")).toMatchObject({ ok: true, findings: [] });
    expect(dockerCalls(docker).filter((call) => /\b(stop|start) redis$/.test(call))).toEqual([
      "praxis-verify-shop stop redis", "praxis-verify-shop start redis",
    ]);
    expect(redis.down).toBe(false);
  });

  it("fail the redis-cache spec when readiness ignores Redis", async () => {
    const run = await verify(expressProject({ record: { capabilities: ["redis-cache"] } }), { request: fakeApi(), runner: scriptedDocker(expressComposeWithRedis, {}, REDIS_PORT) });
    expect(run.report.steps.find((step) => step.id === "runtime.probes")).toMatchObject({
      ok: false,
      findings: [expect.objectContaining({ rule: "probe/redis-cache", message: expect.stringContaining("readiness answers 503 while Redis is down: status 200, expected 503") })],
    });
  });

  it("note the parts of a spec only the runtime harness runs", async () => {
    const run = await verify(expressProject({ record: { capabilities: ["seed-data"] } }));
    expect(run.report.steps.find((step) => step.id === "runtime.probes")).toMatchObject({
      ok: true,
      // The seed-data spec has nothing pending on Express any more: its command and SQL probes run in the harness.
      findings: [
        expect.objectContaining({ rule: "verify/not-available", message: expect.stringContaining("seed-data") }),
      ],
    });
  });

  it("run the record's migrate and seed commands on the host when there is no migrate service, and read the API port from Compose", async () => {
    const root = fakeProject({
      config: ginConfig,
      packageJson: false,
      files: { "docker-compose.yml": "services:\n  api: {}\n" },
      record: { stack: "gin", commands: { migrate: "make migrate", seed: "make seed" } },
    });
    const runner = scriptedDocker({ services: { api: { ports: ["127.0.0.1:8080:8080"] }, postgres: expressCompose.services.postgres } });
    const http = fakeHttp();
    const run = await verify(root, { runner, http });
    expect(run.report.ok).toBe(true);
    expect(runner.calls.filter((call) => call.command === "docker" || call.shell).map((call) => call.shell ? call.display : dockerCalls({ calls: [call] })[0])).toEqual([
      "praxis-verify-api config --format json",
      "praxis-verify-api up --build --wait --wait-timeout 900",
      "praxis-verify-api port postgres 5432",
      "make migrate",
      "praxis-verify-api port postgres 5432",
      "make seed",
      "praxis-verify-api port api 8080",
      "praxis-verify-api down --volumes --remove-orphans --rmi local",
    ]);
    expect(http.urls[0]).toBe("http://127.0.0.1:58080/api/v1/health/live");
  });

  it("report a failing health endpoint and still tear down", async () => {
    const root = fakeProject({
      config: ginConfig,
      packageJson: false,
      files: { "docker-compose.yml": "services:\n  web: {}\n" },
      record: { stack: "gin", runtime: { service: "web", port: 3000, healthPaths: ["/healthz"] } },
    });
    const runner = scriptedDocker({ services: { web: { ports: [{ target: 3000 }] } } });
    const original = runner;
    const withPort = (async (spec: CommandSpec) => (spec.args.includes("port") ? { code: 0, output: "0.0.0.0:3001" } : original(spec))) as CommandRunner;
    const run = await verify(root, { runner: withPort, http: fakeHttp({ "/healthz": 503 }) });
    expect(run.report.steps.find((step) => step.id === "runtime.health")).toMatchObject({
      ok: false,
      findings: [{ rule: "runtime/health", message: "GET /healthz returned 503, expected 200." }],
    });
    expect(run.skipped.map((item) => item.id)).toEqual(["runtime.probes"]);
    expect(dockerCalls(original).at(-1)).toContain("down --volumes --remove-orphans --rmi local");
  });

  it("tear down after a failed start, with the last log lines and how to read the rest", async () => {
    const runner = scriptedDocker(expressCompose, {
      "up --build": { code: 1, output: "container shop-api-1 is unhealthy" },
      "logs --no-color --tail 30 api": { code: 0, output: "api-1  | Invalid configuration: JWT_SIGNING_KEY is required" },
      "logs --no-color": { code: 0, output: "postgres-1  | database system is ready" },
      "docker inspect shop-api-1": { code: 0, output: "connect ECONNREFUSED 127.0.0.1:4000\n" },
    });
    const run = await verify(expressProject(), { runner, env: { PRAXIS_VERIFY_DATABASE_URL: "postgresql://x@y/z" } });
    const up = run.report.steps.find((step) => step.id === "runtime.up")!;
    expect(up.ok).toBe(false);
    expect(up.findings[0]).toMatchObject({ rule: "runtime/compose-up", fix: expect.stringMatching(/docker compose -f docker-compose\.yml -p praxis-verify-shop-[0-9a-f]{6} logs api/) });
    expect(up.findings[0].message).toContain("container shop-api-1 is unhealthy");
    expect(up.findings[0].message).toContain("Last log lines of api:\napi-1  | Invalid configuration: JWT_SIGNING_KEY is required\nIts health check answered:\nconnect ECONNREFUSED 127.0.0.1:4000");
    expect(run.report.steps.at(-1)).toMatchObject({ id: "runtime.down", ok: true });
  });

  it("use Compose projects of their own, named after the project", async () => {
    const root = fakeProject({ config: { ...expressV4, name: "My Shop!" }, packageJson: false, files: { "compose.yaml": "services: {}\n" } });
    const runner = scriptedDocker({ services: {} });
    await verify(root, { runner });
    expect(runner.calls[0].args.slice(0, 5).map(withoutFolder)).toEqual(["compose", "-f", path.join(root, "compose.yaml"), "-p", "praxis-verify-my-shop"]);
  });
});

describe("Compose helpers", () => {
  it("read published ports, target ports, dotenv files and PostgreSQL URLs", () => {
    expect(publishedPort("127.0.0.1:8080\n")).toBe(8080);
    expect(publishedPort("[::]:49153")).toBe(49153);
    expect(publishedPort("")).toBeUndefined();
    expect(publishedPort(":0\n")).toBeUndefined();
    expect(targetPorts({ ports: [{ target: 4000 }, "127.0.0.1:5432:5432", 9000, "8080:80/tcp"] })).toEqual([4000, 5432, 9000, 80]);
    expect(postgresUrl({ environment: { POSTGRES_USER: "app", POSTGRES_PASSWORD: "p@ss word", POSTGRES_DB: "app" } }, 5433))
      .toBe("postgresql://app:p%40ss%20word@127.0.0.1:5433/app");
    expect(postgresUrl({ environment: { POSTGRES_PASSWORD: "x" } }, 1)).toBe("postgresql://postgres:x@127.0.0.1:1/postgres");
    const root = fakeProject({ files: { ".env.example": "# comment\nexport A=1\nB = \"two\"\n\nC=\nD=\"\" # required: 32+ characters\nE=x # note\nF= # note\n" } });
    expect([...readDotenv(path.join(root, ".env.example"))]).toEqual([["A", "1"], ["B", "two"], ["C", ""], ["D", ""], ["E", "x"], ["F", ""]]);
    expect(overrideYaml({ services: { worker: {} } })).toBe("# Written by praxiflow verify for one run; removed when it ends.\nservices: {}\n");
  });

  it("give a throwaway value only to secrets nothing sets, the person's .env included", () => {
    const root = fakeProject({ config: expressV4, files: { ".env.example": "JWT_SIGNING_KEY=\nSESSION_SECRET=\nAPI_KEY=\nCORS_ORIGIN=\n" } });
    const context = { project: loadVerifyProject(root) } as VerifyContext;
    // docker compose config has already merged the person's .env into the environment.
    expect(missingSecrets(context, { services: { api: { environment: { SESSION_SECRET: "from-their-env-file-0123456789abcdef" } } } }, "api")).toEqual(["JWT_SIGNING_KEY"]);
  });

  it("run the synthetic check against the target the project configured, and Prometheus at its own path", async () => {
    const root = fakeProject({ config: expressV4, files: {
      "praxis.architecture.json": JSON.stringify({ stack: "express", apiPrefix: "/api" }),
      "ops/prometheus/prometheus.yml": "  - job_name: blackbox-http\n    static_configs:\n      - targets: [\"http://api:3000/api/health/live\"]\n",
    } });
    const urls: string[] = [];
    const context = {
      project: { ...loadVerifyProject(root), record: { apiPrefix: "/api" } },
      sleep: async () => undefined,
      request: async (url: string) => {
        urls.push(url);
        return { status: 200, headers: {}, body: url.includes("9115") ? "probe_success 1" : JSON.stringify({ data: { activeTargets: [{ labels: { job: "blackbox-http" }, health: "up" }] } }) };
      },
    } as unknown as VerifyContext;
    const run = await runCapabilityProbes(context, ["synthetic-monitoring"], {
      base: "http://127.0.0.1:1",
      published: async (_service, port) => `http://127.0.0.1:${port}`,
      compose: async () => ({ ok: true, output: "" }),
    });
    expect(run.results.flatMap((result) => result.probes.filter((probe) => probe.status === "failed"))).toEqual([]);
    expect(urls).toEqual(["http://127.0.0.1:9115/probe?module=http_2xx&target=http://api:3000/api/health/live", "http://127.0.0.1:9090/api/v1/targets?state=active"]);
  });

  it("leave out the client secret of an OAuth provider the project does not use", () => {
    const root = fakeProject({ config: expressV4, files: { ".env.example": "OAUTH_GITHUB_CLIENT_ID=\nOAUTH_GITHUB_CLIENT_SECRET=\nOAUTH_GOOGLE_CLIENT_ID=\nOAUTH_GOOGLE_CLIENT_SECRET=\nSESSION_SECRET=\n" } });
    const context = { project: loadVerifyProject(root) } as VerifyContext;
    expect(missingSecrets(context, { services: { api: { environment: { OAUTH_GITHUB_CLIENT_ID: "theirs" } } } }, "api")).toEqual(["OAUTH_GITHUB_CLIENT_SECRET", "SESSION_SECRET"]);
  });

  it("give the worker and the scheduler, built from the project like the API, the API's throwaway secrets", async () => {
    const compose = {
      services: {
        ...expressCompose.services,
        api: { ...expressCompose.services.api, build: { context: "." } },
        worker: { build: { context: "." }, environment: { NODE_ENV: "production" } },
        scheduler: { build: { context: "." }, environment: { NODE_ENV: "production", JWT_SIGNING_KEY: "set-by-the-compose-file-0123456789abcdef" } },
        redis: { image: "redis:8.8.6-alpine" },
      },
    };
    const runner = scriptedDocker(compose);
    await verify(expressProject({ record: { capabilities: ["jwt-auth"] } }), { runner, request: fakeApi() });
    const up = runner.calls.find((call) => call.args.includes("up") && call.args.includes("--build"))!;
    const api = /"api":[\s\S]*?JWT_SIGNING_KEY: "([0-9a-f]{48})"/.exec(up.override ?? "")?.[1];
    const worker = /"worker":\n {4}environment:\n {6}JWT_SIGNING_KEY: "([0-9a-f]{48})"/.exec(up.override ?? "")?.[1];
    expect(api).toBeDefined();
    expect(worker).toBe(api);
    // A value the Compose file sets stays; a service Compose pulls gets none.
    const scheduler = /"scheduler":\n {4}environment:\n((?: {6}.*\n)+)/.exec(up.override ?? "")?.[1] ?? "";
    expect(scheduler).toMatch(/^ {6}STRIPE_SECRET: "[0-9a-f]{48}"\n$/);
    expect(up.override).not.toContain('"redis"');
  });
});

describe("the Compose project's name", () => {
  const name = (root: string, suffix?: string) => composeProjectName({ project: { name: "Shop API", root } } as unknown as VerifyContext, suffix);

  it("is the same for one folder and another for a project of the same name elsewhere", () => {
    expect(name("/work/a")).toMatch(/^praxis-verify-shop-api-[0-9a-f]{6}$/);
    expect(name("/work/a")).toBe(name("/work/a"));
    expect(name("/work/b")).not.toBe(name("/work/a"));
    expect(name("/work/a", "tests")).toBe(`${name("/work/a")}-tests`);
  });
});
