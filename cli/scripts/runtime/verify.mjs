#!/usr/bin/env node

// Generates projects with the built CLI, installs and builds them, starts them
// against real services, checks their health and readiness endpoints over
// HTTP and runs each project's own tests. This is the check that would have
// caught F1 (Prisma) and F2 (Django pooling): it runs what a user runs.
//
//   node scripts/runtime/verify.mjs [--tier core|extended|all] [--target ID[,ID]]
//                                   [--mode host|compose] [--out DIR] [--keep]
//                                   [--json FILE]
//   node scripts/runtime/verify.mjs --list
//   node scripts/runtime/verify.mjs --plan core|extended [--mode host|compose]
//
// Services (PostgreSQL, MongoDB with a replica set, Redis, Memcached and, for
// the all-capability Pro profile, Elasticsearch, Redpanda, Mailpit and an S3
// server) are started with Docker on free loopback ports unless
// PRAXIS_RUNTIME_<SERVICE>=host:port points at one that is already running.

import { mkdir, mkdtemp, readFile, rm, writeFile, access, readdir } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cliRoot, freePort, log, request, retry, run, capture, sleep, startProcess, tail, waitForHttp } from "./lib.mjs";
import { S3_CREDENTIALS, startServices } from "./services.mjs";
import { ALL_TARGETS, plan, targetsForTier } from "./targets.mjs";

const require = createRequire(import.meta.url);
const cleanups = new Set();

function loadCli() {
  try {
    return {
      generateProject: require(path.join(cliRoot, "dist/generator/generate.js")).generateProject,
      pro: require(path.join(cliRoot, "dist/config/pro.js")),
    };
  } catch {
    throw new Error("Build the CLI first: npm run build in cli/ (or npm run build:cli at the repository root).");
  }
}

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

/** The configuration the CLI receives for a target. */
export function projectConfig(target, pro) {
  const base = { schemaVersion: 3, name: target.id, installDependencies: false, initializeGit: false };
  if (target.kind === "pro") {
    const { stack, profile, cloud } = target.config;
    const requested = profile === "all"
      ? [...pro.proCapabilities]
      : profile === "recommended" ? [...pro.recommendedProCapabilities] : [];
    return {
      ...base,
      projectType: "pro-backend",
      pro: {
        stack,
        requestedCapabilities: requested,
        resolvedCapabilities: pro.resolveProCapabilities(requested),
        ...(cloud ? { cloud } : {}),
      },
    };
  }
  return { ...base, packageManager: "npm", ...target.config };
}

/** Backing services a generated project needs to start. */
export function servicesFor(config) {
  if (config.projectType === "pro-backend") {
    const capabilities = new Set(config.pro.resolvedCapabilities);
    const services = ["postgres"];
    if (capabilities.has("redis-cache")) services.push("redis");
    if (capabilities.has("search")) services.push("elasticsearch");
    if (capabilities.has("kafka")) services.push("kafka");
    if (capabilities.has("email-tasks")) services.push("smtp");
    if (capabilities.has("object-storage")) services.push("s3");
    return services;
  }
  const services = [];
  const { database, cache } = config.backend ?? {};
  if (database === "postgres") services.push("postgres");
  if (database === "mongo") services.push("mongo");
  if (cache === "redis") services.push("redis");
  if (cache === "memcached") services.push("memcached");
  return services;
}

/** Fills KEY= lines of an .env.example with the given values; other lines are kept. */
export function fillEnv(example, values) {
  const seen = new Set();
  const lines = example.replace(/\n+$/, "").split("\n").map((line) => {
    const match = line.match(/^([A-Z0-9_]+)=(.*)$/);
    if (!match || !(match[1] in values)) return line;
    seen.add(match[1]);
    return `${match[1]}=${values[match[1]]}`;
  });
  for (const [key, value] of Object.entries(values)) {
    if (!seen.has(key)) lines.push(`${key}=${value}`);
  }
  return `${lines.join("\n").replace(/\n+$/, "")}\n`;
}

async function writeEnvFile(directory, values) {
  const example = path.join(directory, ".env.example");
  const text = await exists(example) ? await readFile(example, "utf8") : "";
  await writeFile(path.join(directory, ".env"), fillEnv(text, values));
}

class Checks {
  constructor(result) {
    this.result = result;
  }

  async step(name, action) {
    const started = Date.now();
    log(`\n--- ${this.result.target}: ${name}`);
    try {
      const value = await action();
      this.result.steps.push({ name, status: "passed", seconds: Math.round((Date.now() - started) / 1000) });
      return value;
    } catch (error) {
      this.result.steps.push({ name, status: "failed", seconds: Math.round((Date.now() - started) / 1000), error: String(error?.message ?? error).slice(0, 4000) });
      throw error;
    }
  }

  async expect(name, url, { status = 200, method, body, headers, contains, json } = {}) {
    return this.step(`${method ?? "GET"} ${name}`, async () => {
      const response = await request(url, { method, body, headers });
      if (response.status !== status) {
        throw new Error(`${url} answered ${response.status}, expected ${status}: ${response.text.slice(0, 500)}`);
      }
      if (contains && !response.text.includes(contains)) {
        throw new Error(`${url} did not contain "${contains}": ${response.text.slice(0, 500)}`);
      }
      if (json) json(response.json, response);
      log(`${url} -> ${response.status}`);
      return response;
    });
  }
}

function track(cleanup) {
  cleanups.add(cleanup);
  return async () => {
    cleanups.delete(cleanup);
    await cleanup();
  };
}

/** Serves a built single-page app; unknown paths fall back to index.html. */
async function serveStatic(directory, port) {
  const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".json": "application/json", ".ico": "image/x-icon" };
  const server = createServer(async (incoming, outgoing) => {
    const pathname = decodeURIComponent(new URL(incoming.url, "http://localhost").pathname);
    let file = path.join(directory, pathname);
    if (!file.startsWith(directory) || !(await exists(file)) || pathname.endsWith("/")) file = path.join(directory, "index.html");
    try {
      const bytes = await readFile(file);
      outgoing.writeHead(200, { "content-type": types[path.extname(file)] ?? "application/octet-stream" });
      outgoing.end(bytes);
    } catch {
      outgoing.writeHead(404).end();
    }
  });
  await new Promise((resolve) => server.listen(port, "127.0.0.1", resolve));
  return () => new Promise((resolve) => server.close(resolve));
}

// ---------------------------------------------------------------------------
// Praxis Flow on the host

async function startFrontend(checks, directory, framework, port, logDir, env = {}) {
  const logFile = path.join(logDir, "frontend.log");
  if (framework === "angular") {
    const dist = path.join(directory, "dist");
    const [name] = await readdir(dist);
    const browser = path.join(dist, name, "browser");
    return { stop: track(await serveStatic(await exists(browser) ? browser : path.join(dist, name), port)), logFile };
  }
  const args = {
    next: ["start", "--", "-p", String(port), "-H", "127.0.0.1"],
    vite: ["run", "preview", "--", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
    vue: ["run", "preview", "--", "--host", "127.0.0.1", "--port", String(port), "--strictPort"],
    astro: ["run", "preview", "--", "--host", "127.0.0.1", "--port", String(port)],
  }[framework];
  const server = startProcess("frontend", "npm", args, { cwd: directory, env, logFile });
  // Without a terminal, astro preview may move itself to the background and exit.
  server.daemonizes = framework === "astro";
  const stop = track(async () => {
    await server.stop();
    if (framework === "astro") await capture("npx", ["astro", "preview", "stop"], { cwd: directory });
  });
  return { stop, server, logFile };
}

async function verifyFlowHost(target, project, checks, context) {
  const config = context.config;
  const backendConfig = config.backend;
  const backendDir = config.projectType === "fullstack" ? path.join(project, "backend") : project;
  const frontendDir = config.projectType === "fullstack" ? path.join(project, "frontend") : project;
  const backendPort = await freePort();
  const frontendPort = await freePort();
  const frontendOrigin = `http://127.0.0.1:${frontendPort}`;
  const backendUrl = `http://127.0.0.1:${backendPort}`;
  const { addresses } = context.services;

  if (backendConfig) {
    const values = { PORT: String(backendPort) };
    if (addresses.postgres) values.DATABASE_URL = `postgresql://app:app@${addresses.postgres.host}:${addresses.postgres.port}/app?schema=public`;
    if (addresses.mongo) values.DATABASE_URL = `mongodb://${addresses.mongo.host}:${addresses.mongo.port}/app?directConnection=true`;
    if (addresses.redis) values.CACHE_URL = `redis://${addresses.redis.host}:${addresses.redis.port}`;
    if (addresses.memcached) values.CACHE_URL = `${addresses.memcached.host}:${addresses.memcached.port}`;
    if (backendConfig.auth === "self-hosted") values.JWT_SECRET = "runtime-verification-only-jwt-secret-0123456789";
    if (backendConfig.auth === "clerk") {
      // Not a real Clerk instance: the API must still start and refuse unauthenticated requests.
      // Built at run time from plain words so no key-shaped literal sits in the repo.
      values.CLERK_SECRET_KEY = `sk_test_${Buffer.from("praxis-runtime-verification").toString("base64url")}`;
      values.CLERK_PUBLISHABLE_KEY = `pk_test_${Buffer.from("praxis.clerk.accounts.dev$").toString("base64").replace(/=+$/, "")}`;
    }
    if (backendConfig.auth === "supabase") {
      values.SUPABASE_URL = "http://127.0.0.1:9";
      values.SUPABASE_SERVICE_ROLE_KEY = "runtime-verification-only-service-role-key";
    }
    if (config.projectType === "fullstack") values.CORS_ORIGIN = frontendOrigin;
    await checks.step("write backend .env from .env.example", () => writeEnvFile(backendDir, values));
  }
  if (config.frontend && config.projectType === "fullstack") {
    const key = { next: "NEXT_PUBLIC_API_URL", vite: "VITE_API_URL", vue: "VITE_API_URL", astro: "PUBLIC_API_URL" }[config.frontend.framework];
    if (key) await checks.step("write frontend .env from .env.example", () => writeEnvFile(frontendDir, { [key]: backendUrl }));
  }

  await checks.step("npm install", () => retry(() => run("npm", ["install", "--no-audit", "--no-fund"], { cwd: project })));
  if (backendConfig?.database === "postgres") {
    await checks.step("prisma migrate deploy (npm run db:deploy)", () => run("npm", ["run", "db:deploy"], { cwd: backendDir }));
  } else if (backendConfig?.database === "mongo") {
    await checks.step("prisma db push (npm run db:push)", () => run("npm", ["run", "db:push"], { cwd: backendDir }));
  }
  await checks.step("npm run build", () => run("npm", ["run", "build"], { cwd: project }));
  await checks.step("npm test", () => run("npm", ["test"], { cwd: project }));
  for (const file of ["vercel.json", "railway.json"]) {
    for (const directory of new Set([project, backendDir, frontendDir])) {
      const candidate = path.join(directory, file);
      if (await exists(candidate)) await checks.step(`parse ${path.relative(project, candidate)}`, async () => JSON.parse(await readFile(candidate, "utf8")));
    }
  }

  if (backendConfig) {
    const logFile = path.join(context.logDir, "backend.log");
    const server = startProcess("backend", "npm", ["start"], { cwd: backendDir, logFile });
    const stop = track(() => server.stop());
    try {
      await checks.step("backend answers /health", () => waitForHttp(`${backendUrl}/health`, { server, timeout: 90_000 }));
      await checks.expect("/health", `${backendUrl}/health`, { json: (body) => { if (body?.status !== "ok") throw new Error(`unexpected body ${JSON.stringify(body)}`); } });
      if (backendConfig.cache !== "none") {
        await checks.expect("/api/cache (round trip through the cache)", `${backendUrl}/api/cache`, { contains: "Cache is working" });
      }
      if (backendConfig.auth === "self-hosted") {
        const credentials = { email: `Runtime.${Date.now()}@Example.com`, password: "correct-horse-battery-staple" };
        const registered = await checks.expect("/api/auth/register", `${backendUrl}/api/auth/register`, { method: "POST", body: credentials, status: 201 });
        await checks.expect("/api/auth/register (duplicate)", `${backendUrl}/api/auth/register`, { method: "POST", body: credentials, status: 409 });
        const login = await checks.expect("/api/auth/login", `${backendUrl}/api/auth/login`, { method: "POST", body: credentials });
        const token = login.json?.token ?? registered.json?.token;
        await checks.expect("/api/me with a token", `${backendUrl}/api/me`, {
          headers: { authorization: `Bearer ${token}` },
          json: (body) => { if (!JSON.stringify(body).includes(credentials.email.toLowerCase())) throw new Error(`/api/me did not return the user: ${JSON.stringify(body)}`); },
        });
      }
      if (backendConfig.auth !== "none") {
        // Self-hosted auth protects /api/me; the Clerk and Supabase modules protect /api/protected.
        const protectedPath = backendConfig.auth === "self-hosted" ? "/api/me" : "/api/protected";
        await checks.expect(`${protectedPath} without a token`, `${backendUrl}${protectedPath}`, { status: 401 });
        await checks.expect(`${protectedPath} with a forged token`, `${backendUrl}${protectedPath}`, { status: 401, headers: { authorization: "Bearer forged.token.value" } });
      }
      if (config.projectType === "fullstack") {
        // /health sits before the CORS middleware on purpose; a preflight for an API route does not.
        const preflight = (origin) => ({ method: "OPTIONS", status: 204, headers: { origin, "access-control-request-method": "POST" } });
        await checks.expect("/api/auth/login preflight from the frontend origin (CORS)", `${backendUrl}/api/auth/login`, {
          ...preflight(frontendOrigin),
          json: (_body, response) => {
            if (response.headers.get("access-control-allow-origin") !== frontendOrigin) {
              throw new Error(`Access-Control-Allow-Origin was ${response.headers.get("access-control-allow-origin")}, expected ${frontendOrigin}`);
            }
          },
        });
        await checks.expect("/api/auth/login preflight from a foreign origin (CORS)", `${backendUrl}/api/auth/login`, {
          ...preflight("https://foreign.example"),
          json: (_body, response) => {
            if (response.headers.get("access-control-allow-origin")) {
              throw new Error(`a foreign origin got Access-Control-Allow-Origin: ${response.headers.get("access-control-allow-origin")}`);
            }
          },
        });
      }
      if (config.frontend) await verifyFrontend(checks, frontendDir, config, frontendPort, context, backendUrl);
    } catch (error) {
      log(`backend log (last lines):\n${await tail(logFile)}`);
      throw error;
    } finally {
      await stop();
    }
  } else {
    await verifyFrontend(checks, frontendDir, config, frontendPort, context);
  }
}

async function verifyFrontend(checks, directory, config, port, context, backendUrl) {
  const framework = config.frontend.framework;
  const frontend = await checks.step(`start the ${framework} frontend`, () => startFrontend(checks, directory, framework, port, context.logDir));
  try {
    const url = `http://127.0.0.1:${port}`;
    await checks.step("frontend answers /", () => waitForHttp(`${url}/`, { server: frontend.server, timeout: 90_000 }));
    await checks.expect("/ (frontend page)", `${url}/`, { contains: "<html" });
    if (backendUrl && framework === "next") {
      // Server-rendered on request: proves the frontend reaches the API.
      await checks.expect("/status (frontend calls the API)", `${url}/status`, { contains: "<strong>ok</strong>" });
    }
  } catch (error) {
    if (frontend.server) log(`frontend log (last lines):\n${await tail(frontend.logFile)}`);
    throw error;
  } finally {
    await frontend.stop();
  }
}

// ---------------------------------------------------------------------------
// Praxis Pro on the host

function proEnvironment(config, addresses, port) {
  const capabilities = new Set(config.pro.resolvedCapabilities);
  const env = {
    LOG_LEVEL: "INFO",
    // No collector runs here; exporters must not stop the service from starting.
    OTEL_EXPORTER_OTLP_ENDPOINT: "http://127.0.0.1:4318",
    OTEL_SERVICE_NAME: config.name,
    SENTRY_DSN: "",
  };
  const pg = addresses.postgres;
  if (config.pro.stack === "go-gin") {
    Object.assign(env, {
      APP_ENV: "development",
      DATABASE_URL: `postgres://app:app@${pg.host}:${pg.port}/app?sslmode=disable`,
      HTTP_ADDRESS: `127.0.0.1:${port}`,
    });
  } else {
    Object.assign(env, {
      DJANGO_SETTINGS_MODULE: "config.settings.development",
      DJANGO_SECRET_KEY: "runtime-verification-only-secret-key-runtime-verification",
      ALLOWED_HOSTS: "localhost,127.0.0.1",
      DATABASE_HOST: pg.host,
      DATABASE_PORT: String(pg.port),
      DATABASE_NAME: "app",
      DATABASE_USER: "app",
      DATABASE_PASSWORD: "app",
    });
  }
  if (addresses.redis) env.REDIS_URL = `redis://${addresses.redis.host}:${addresses.redis.port}/0`;
  if (addresses.elasticsearch) env.ELASTICSEARCH_URL = `http://${addresses.elasticsearch.host}:${addresses.elasticsearch.port}`;
  if (addresses.kafka) env.KAFKA_BROKERS = `${addresses.kafka.host}:${addresses.kafka.port}`;
  if (addresses.smtp) Object.assign(env, { SMTP_HOST: addresses.smtp.host, SMTP_PORT: String(addresses.smtp.port) });
  if (addresses.s3) {
    Object.assign(env, {
      S3_ENDPOINT: `http://${addresses.s3.host}:${addresses.s3.port}`,
      S3_ACCESS_KEY: S3_CREDENTIALS.accessKey,
      S3_SECRET_KEY: S3_CREDENTIALS.secretKey,
      S3_BUCKET: S3_CREDENTIALS.bucket,
      S3_REGION: "us-east-1",
    });
  }
  if (capabilities.has("jwt-auth")) env.JWT_SIGNING_KEY = "runtime-verification-only-jwt-signing-key-32-bytes";
  if (capabilities.has("social-auth")) {
    Object.assign(env, {
      OAUTH_GITHUB_CLIENT_ID: "runtime", OAUTH_GITHUB_CLIENT_SECRET: "runtime",
      OAUTH_GOOGLE_CLIENT_ID: "runtime", OAUTH_GOOGLE_CLIENT_SECRET: "runtime",
      SESSION_SECRET: "runtime-verification-only-session-secret-32-bytes",
    });
  }
  return env;
}

async function checkHealth(checks, baseUrl, server) {
  await checks.step("API answers /api/v1/health/live", () => waitForHttp(`${baseUrl}/api/v1/health/live`, { server, timeout: 120_000 }));
  for (const probe of ["live", "ready", "startup"]) {
    await checks.expect(`/api/v1/health/${probe}`, `${baseUrl}/api/v1/health/${probe}`);
  }
}

/** Starts a long-running process and fails if it exits within the grace period. */
async function staysUp(checks, name, executable, args, options, seconds = 15) {
  const server = startProcess(name, executable, args, { ...options, logFile: path.join(options.logDir, `${name}.log`) });
  const stop = track(() => server.stop());
  try {
    await checks.step(`${name} keeps running for ${seconds}s`, async () => {
      for (let elapsed = 0; elapsed < seconds; elapsed += 1) {
        if (server.state.exited) throw new Error(`${name} exited with ${server.state.code}\n${await tail(server.logFile)}`);
        await sleep(1_000);
      }
    });
  } finally {
    await stop();
  }
}

async function verifyGo(target, project, checks, context) {
  const port = await freePort();
  const env = proEnvironment(context.config, context.services.addresses, port);
  const options = { cwd: project, env };
  await checks.step("go mod tidy", () => retry(() => run("go", ["mod", "tidy"], options)));
  await checks.step("go build ./...", () => run("go", ["build", "./..."], options));
  await checks.step("go vet ./...", () => run("go", ["vet", "./..."], options));
  await checks.step("apply migrations (golang-migrate, as docker compose run migrate does)", () => run("go", [
    "run", "-tags", "postgres", "github.com/golang-migrate/migrate/v4/cmd/migrate@v4.18.3",
    "-path", "db/migrations", "-database", env.DATABASE_URL, "up",
  ], options));
  await checks.step("go test ./...", () => run("go", ["test", "./..."], options));
  const bin = path.join(project, ".runtime-bin");
  await checks.step("build commands", () => run("go", ["build", "-o", bin + path.sep, "./cmd/..."], options));
  if (await exists(path.join(bin, "seed"))) {
    await checks.step("run the seed command", () => run(path.join(bin, "seed"), [], { ...options, env: { ...env, SEED_ADMIN_EMAIL: "admin@example.com", SEED_ADMIN_PASSWORD: "runtime-verification-password", SEED_METADATA_VALUE: "runtime-verification" } }));
  }
  const logFile = path.join(context.logDir, "api.log");
  const server = startProcess("api", path.join(bin, "api"), [], { ...options, logFile });
  const stop = track(() => server.stop());
  try {
    await checkHealth(checks, `http://127.0.0.1:${port}`, server);
    await checks.step("api healthcheck subcommand (the Compose health check)", () => run(path.join(bin, "api"), ["healthcheck"], options));
    if (context.config.pro.resolvedCapabilities.includes("prometheus")) {
      await checks.expect("/metrics", `http://127.0.0.1:${port}/metrics`, { contains: "# TYPE" });
    }
    for (const name of ["worker", "scheduler"]) {
      if (await exists(path.join(bin, name))) await staysUp(checks, name, path.join(bin, name), [], { ...options, logDir: context.logDir });
    }
  } catch (error) {
    log(`api log (last lines):\n${await tail(logFile)}`);
    throw error;
  } finally {
    await stop();
  }
}

async function verifyDjango(target, project, checks, context) {
  const port = await freePort();
  const env = proEnvironment(context.config, context.services.addresses, port);
  const options = { cwd: project, env };
  await checks.step("pdm install", () => retry(() => run("pdm", ["install"], options)));
  await checks.step("manage.py check", () => run("pdm", ["run", "python", "manage.py", "check"], options));
  await checks.step("manage.py makemigrations --check", () => run("pdm", ["run", "python", "manage.py", "makemigrations", "--check", "--dry-run"], options));
  await checks.step("manage.py migrate", () => run("pdm", ["run", "python", "manage.py", "migrate", "--noinput"], options));
  await checks.step("pytest (against PostgreSQL, as the generated CI runs it)", () => run("pdm", ["run", "pytest"], { ...options, env: { ...env, DJANGO_SETTINGS_MODULE: "config.settings.test" } }));
  if (context.config.pro.resolvedCapabilities.includes("seed-data")) {
    await checks.step("manage.py seed", () => run("pdm", ["run", "python", "manage.py", "seed"], { ...options, env: { ...env, SEED_ADMIN_EMAIL: "admin@example.com", SEED_ADMIN_PASSWORD: "runtime-verification-password", SEED_METADATA_VALUE: "runtime-verification" } }));
  }
  const logFile = path.join(context.logDir, "api.log");
  const server = startProcess("api", "pdm", [
    "run", "gunicorn", "config.asgi:application", "--worker-class", "uvicorn_worker.UvicornWorker",
    "--bind", `127.0.0.1:${port}`, "--workers", "1",
  ], { ...options, logFile });
  const stop = track(() => server.stop());
  try {
    await checkHealth(checks, `http://127.0.0.1:${port}`, server);
    const capabilities = new Set(context.config.pro.resolvedCapabilities);
    if (capabilities.has("prometheus")) {
      await checks.expect("/metrics/metrics", `http://127.0.0.1:${port}/metrics/metrics`, { contains: "# TYPE" });
    }
    if (capabilities.has("background-jobs")) {
      await staysUp(checks, "worker", "pdm", ["run", "celery", "-A", "config", "worker", "--loglevel", "INFO", "--concurrency", "1"], { ...options, logDir: context.logDir });
    }
    if (capabilities.has("scheduled-jobs")) {
      await staysUp(checks, "scheduler", "pdm", ["run", "celery", "-A", "config", "beat", "--loglevel", "INFO", "--schedule", path.join(context.logDir, "celerybeat-schedule")], { ...options, logDir: context.logDir });
    }
  } catch (error) {
    log(`api log (last lines):\n${await tail(logFile)}`);
    throw error;
  } finally {
    await stop();
  }
}

// ---------------------------------------------------------------------------
// The Docker Compose path

/**
 * Normalises the generated Compose file with `docker compose config` and
 * publishes every port on a free loopback port instead of a fixed one, so
 * runs never collide with anything already listening on 5432, 4000 or 8080.
 * Everything else is exactly what the generated file says.
 */
export function withEphemeralPorts(compose) {
  const copy = structuredClone(compose);
  for (const service of Object.values(copy.services ?? {})) {
    if (!Array.isArray(service.ports)) continue;
    service.ports = service.ports.map((port) => {
      const { published, ...rest } = typeof port === "object" ? port : { target: Number(port) };
      return { ...rest, host_ip: "127.0.0.1" };
    });
  }
  return copy;
}

/**
 * The command that writes a Flow project's lockfile without installing, which
 * is what the generator's own install leaves behind: the generated images
 * install from it with a frozen lockfile.
 */
const LOCKFILE_COMMANDS = {
  npm: ["install", "--package-lock-only", "--ignore-scripts", "--no-audit", "--no-fund"],
  pnpm: ["install", "--lockfile-only", "--ignore-scripts"],
  yarn: ["install", "--ignore-scripts"],
  bun: ["install", "--lockfile-only", "--ignore-scripts"],
};

async function writeLockfile(packageManager, project) {
  const args = LOCKFILE_COMMANDS[packageManager];
  try {
    await run(packageManager, args, { cwd: project });
  } catch (error) {
    // pnpm and Yarn come from Corepack on a runner that has not enabled them.
    if (error?.code !== "ENOENT" || !["pnpm", "yarn"].includes(packageManager)) throw error;
    await run("corepack", [packageManager, ...args], { cwd: project, env: { COREPACK_ENABLE_DOWNLOAD_PROMPT: "0" } });
  }
}

async function verifyCompose(target, project, checks, context) {
  const config = context.config;
  if (target.kind === "flow") {
    await checks.step(`write the ${config.packageManager} lockfile the images install from`, () =>
      retry(() => writeLockfile(config.packageManager, project)));
  }
  const name = `praxis-${target.id}`.toLowerCase();
  const composeFile = path.join(context.workDir, `${target.id}.compose.json`);
  const backendDir = config.projectType === "fullstack" ? path.join(project, "backend") : project;
  if (config.backend?.auth === "self-hosted") {
    // The README's first step: the API refuses to start without JWT_SECRET.
    await checks.step("write backend .env from .env.example", () => writeEnvFile(backendDir, { JWT_SECRET: "runtime-verification-only-jwt-secret-0123456789" }));
  }
  const normalized = await checks.step("docker compose config", async () => JSON.parse(await run("docker", ["compose", "--project-directory", project, "-f", path.join(project, "docker-compose.yml"), "config", "--format", "json"], { cwd: project, quiet: true })));
  await writeFile(composeFile, JSON.stringify(withEphemeralPorts(normalized), null, 2));
  const compose = ["compose", "-p", name, "--project-directory", project, "-f", composeFile];
  const down = track(async () => {
    const logs = await capture("docker", [...compose, "logs", "--no-color", "--tail", "80"], { timeout: 60_000 });
    await writeFile(path.join(context.logDir, "compose.log"), logs.output);
    await capture("docker", [...compose, "down", "--volumes", "--remove-orphans", "--rmi", "local"], { timeout: 300_000 });
  });
  try {
    await checks.step("docker compose up --build --wait", () => run("docker", [...compose, "up", "--build", "--detach", "--wait", "--wait-timeout", "900"], { cwd: project, timeout: 30 * 60_000 }));
    const published = async (service, port) => {
      const output = (await run("docker", [...compose, "port", service, String(port)], { quiet: true })).trim();
      const match = output.match(/:(\d+)\s*$/);
      if (!match) throw new Error(`${service}:${port} is not published (${output})`);
      return `http://127.0.0.1:${match[1]}`;
    };
    if (config.projectType === "pro-backend") {
      const apiPort = config.pro.stack === "go-gin" ? 8080 : 8000;
      await checkHealth(checks, await published("api", apiPort), undefined);
      if (normalized.services.nginx) {
        const nginxPort = normalized.services.nginx.ports?.[0]?.target ?? 80;
        await checks.expect("/api/v1/health/ready through nginx", `${await published("nginx", nginxPort)}/api/v1/health/ready`);
      }
      return;
    }
    if (config.backend) {
      const api = await published("backend", 4000);
      await checks.expect("/health", `${api}/health`);
      if (config.backend.cache !== "none") await checks.expect("/api/cache", `${api}/api/cache`, { contains: "Cache is working" });
      if (config.backend.auth === "self-hosted") {
        const credentials = { email: `compose.${Date.now()}@example.com`, password: "correct-horse-battery-staple" };
        await checks.expect("/api/auth/register", `${api}/api/auth/register`, { method: "POST", body: credentials, status: 201 });
        const login = await checks.expect("/api/auth/login", `${api}/api/auth/login`, { method: "POST", body: credentials });
        await checks.expect("/api/me with a token", `${api}/api/me`, { headers: { authorization: `Bearer ${login.json?.token}` } });
      }
    }
    if (config.frontend) {
      const service = normalized.services.frontend;
      const port = service?.ports?.[0]?.target;
      await checks.expect("/ (frontend container)", `${await published("frontend", port)}/`, { contains: "<html" });
    }
  } catch (error) {
    const logs = await capture("docker", [...compose, "logs", "--no-color", "--tail", "60"], { timeout: 60_000 });
    log(`compose logs (last lines):\n${logs.output}`);
    throw error;
  } finally {
    await down();
  }
}

// ---------------------------------------------------------------------------

async function verifyTarget(target, root, cli) {
  const result = { target: target.id, mode: target.mode, status: "passed", steps: [] };
  const checks = new Checks(result);
  const workDir = path.join(root, target.id);
  const logDir = path.join(workDir, "logs");
  await rm(workDir, { recursive: true, force: true });
  await mkdir(logDir, { recursive: true });
  const config = projectConfig(target, cli.pro);
  const started = Date.now();
  let services = { addresses: {}, stop: async () => {} };
  try {
    const project = await checks.step("generate with the built CLI", () => cli.generateProject(config, { cwd: workDir, templatesRoot: path.join(cliRoot, "templates") }));
    const context = { config, logDir, workDir, services };
    if (target.mode === "compose") {
      await verifyCompose(target, project, checks, context);
    } else {
      const needed = servicesFor(config);
      if (needed.length) {
        services = await checks.step(`start services: ${needed.join(", ")}`, () => startServices(needed, { label: `praxis-${target.id}` }));
        context.services = services;
      }
      const stopServices = track(() => services.stop());
      try {
        if (target.kind === "flow") await verifyFlowHost(target, project, checks, context);
        else if (config.pro.stack === "go-gin") await verifyGo(target, project, checks, context);
        else await verifyDjango(target, project, checks, context);
      } finally {
        await stopServices();
      }
    }
  } catch (error) {
    result.status = "failed";
    result.error = String(error?.message ?? error).slice(0, 4000);
    process.stderr.write(`\n${target.id} FAILED: ${result.error}\n`);
  }
  result.seconds = Math.round((Date.now() - started) / 1000);
  return result;
}

function parseArgs(args) {
  const options = { tier: undefined, target: undefined, mode: undefined, out: undefined, keep: false, json: undefined, list: false, plan: undefined };
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--keep" || argument === "--list") {
      options[argument.slice(2)] = true;
      continue;
    }
    if (["--tier", "--target", "--mode", "--out", "--json", "--plan"].includes(argument)) {
      const value = args[++index];
      if (!value) usage(`${argument} requires a value`);
      options[argument.slice(2)] = value;
      continue;
    }
    usage(`unknown argument "${argument}"`);
  }
  if (options.mode && !["host", "compose"].includes(options.mode)) usage("--mode must be host or compose");
  return options;
}

function usage(message) {
  process.stderr.write(`${message}\nUsage: node scripts/runtime/verify.mjs [--tier core|extended|all] [--target ID[,ID]] [--mode host|compose] [--out DIR] [--keep] [--json FILE]\n       node scripts/runtime/verify.mjs --list | --plan TIER [--mode host|compose]\n`);
  process.exit(2);
}

function selectTargets(options) {
  if (options.target) {
    return options.target.split(",").map((id) => ALL_TARGETS.find((target) => target.id === id)
      ?? usage(`unknown target "${id}"; see --list`));
  }
  return targetsForTier(options.tier ?? "core").filter((target) => !options.mode || target.mode === options.mode);
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.plan) {
    process.stdout.write(`${JSON.stringify(plan(options.plan, options.mode))}\n`);
    return;
  }
  if (options.list) {
    for (const target of ALL_TARGETS) log(`${target.id.padEnd(34)} ${target.tier.padEnd(9)} ${target.mode.padEnd(8)} ${target.group}`);
    return;
  }
  const targets = selectTargets(options);
  const cli = loadCli();
  const root = options.out ? path.resolve(options.out) : await mkdtemp(path.join(os.tmpdir(), "praxis-runtime-"));
  await mkdir(root, { recursive: true });
  for (const signal of ["SIGINT", "SIGTERM"]) {
    process.once(signal, async () => {
      process.stderr.write(`\n${signal}: stopping servers and removing containers\n`);
      for (const cleanup of [...cleanups].reverse()) await cleanup().catch(() => undefined);
      process.exit(130);
    });
  }

  const results = [];
  for (const target of targets) {
    log(`\n=== ${target.id} (${target.mode})`);
    results.push(await verifyTarget(target, root, cli));
  }

  log("\n| Target | Mode | Result | Seconds | Failed step |\n| --- | --- | --- | --- | --- |");
  for (const result of results) {
    const failed = result.steps.find((step) => step.status === "failed");
    log(`| ${result.target} | ${result.mode} | ${result.status} | ${result.seconds} | ${failed?.name ?? ""} |`);
  }
  if (options.json) await writeFile(options.json, `${JSON.stringify(results, null, 2)}\n`);
  if (process.env.GITHUB_STEP_SUMMARY) {
    const lines = ["| Target | Result | Seconds | Steps |", "| --- | --- | --- | --- |",
      ...results.map((result) => `| ${result.target} | ${result.status} | ${result.seconds} | ${result.steps.map((step) => `${step.status === "passed" ? "ok" : "FAILED"} ${step.name}`).join("<br>")} |`)];
    await writeFile(process.env.GITHUB_STEP_SUMMARY, `${lines.join("\n")}\n`, { flag: "a" });
  }
  if (!options.keep && !options.out && results.every((result) => result.status === "passed")) {
    await rm(root, { recursive: true, force: true });
  } else {
    log(`Generated projects and logs kept in ${root}`);
  }
  if (results.some((result) => result.status !== "passed")) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
