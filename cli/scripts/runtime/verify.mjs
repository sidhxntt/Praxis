#!/usr/bin/env node

// Generates projects with the built CLI, installs and builds them, starts them
// against real services, checks their health and readiness endpoints over
// HTTP and runs each project's own tests. This is the check that would have
// caught F1 (Prisma) and F2 (Django pooling): it runs what a user runs.
//
//   node scripts/runtime/verify.mjs [--tier core|extended|all] [--target ID[,ID]]
//                                   [--mode host|compose] [--out DIR] [--keep]
//                                   [--json FILE] [--capabilities ID[,ID]]
//   node scripts/runtime/verify.mjs --list
//   node scripts/runtime/verify.mjs --plan core|extended [--mode host|compose]
//
// Services (PostgreSQL, MongoDB with a replica set, Redis, Memcached and, for
// the all-capability Pro profile, Elasticsearch, Redpanda, Mailpit and an S3
// server) are started with Docker on free loopback ports unless
// PRAXIS_RUNTIME_<SERVICE>=host:port points at one that is already running.
//
// Pro targets also run a functional probe per capability (scripts/runtime/probes.mjs):
// a job is enqueued and finished by the worker, a token pair is used, rotated and
// revoked, a WebSocket broadcast is received, and so on. --capabilities replaces
// a Pro target's capability set, for reproducing one probe on a small machine
// (for example --target pro-go-all --capabilities kafka).

import { mkdir, mkdtemp, readFile, rm, writeFile, access, readdir } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cliRoot, freePort, portIsFree, log, request, retry, run, capture, sleep, startProcess, tail, waitForHttp } from "./lib.mjs";
import { DJANGO_PROBES, FRONTEND_ORIGIN, buildGoProbes, metricsPath, openSocket, probeOutput, probesFor, roomPath, waitForMail } from "./probes.mjs";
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
    const { stack, profile, cloud, capabilities } = target.config;
    const requested = capabilities
      ? [...capabilities]
      : profile === "all"
        ? [...pro.proCapabilities]
        : profile === "recommended" ? [...pro.recommendedProCapabilities] : [];
    const resolved = pro.resolveProCapabilities(requested);
    return {
      ...base,
      projectType: "pro-backend",
      pro: {
        stack,
        requestedCapabilities: requested,
        resolvedCapabilities: resolved,
        // A cloud is only valid with Terraform; --capabilities can drop it.
        ...(cloud && resolved.includes("terraform") ? { cloud } : {}),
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
  // Express (server.express) always has PostgreSQL (F2); a 1.x Memcached cache reads as the
  // redis-cache capability (F3).
  if (!config.backend) return [];
  const services = ["postgres"];
  if (config.backend.cache && config.backend.cache !== "none") services.push("redis");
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
  // Every value the harness supplies must be one the project documents;
  // otherwise a key the app needs but .env.example omits goes unnoticed
  // (a Clerk backend without CLERK_PUBLISHABLE_KEY answered 500 to everything).
  const listed = new Set([...text.matchAll(/^([A-Z0-9_]+)=/gm)].map((match) => match[1]));
  const missing = Object.keys(values).filter((key) => !listed.has(key));
  if (missing.length > 0) throw new Error(`${path.relative(process.cwd(), example)} does not list ${missing.join(", ")}`);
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
    if (addresses.postgres) values.DATABASE_URL = `postgresql://app:app@${addresses.postgres.host}:${addresses.postgres.port}/app`;
    if (addresses.redis) values.REDIS_URL = `redis://${addresses.redis.host}:${addresses.redis.port}/0`;
    if (backendConfig.auth === "self-hosted") values.JWT_SIGNING_KEY = RUNTIME_JWT_SIGNING_KEY;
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
  if (backendConfig) {
    // Migrations are their own step, never part of API start (spec 5.4).
    await checks.step("apply migrations (npm run migrate)", () => run("npm", ["run", "migrate"], { cwd: backendDir }));
    await checks.step("npm run lint", () => run("npm", ["run", "lint"], { cwd: project }));
    await checks.step("npm run typecheck", () => run("npm", ["run", "typecheck"], { cwd: backendDir }));
    await checks.step("architecture check (npm run lint:architecture)", () => run("npm", ["run", "lint:architecture"], { cwd: backendDir }));
  }
  await checks.step("npm run build", () => run("npm", ["run", "build"], { cwd: project }));
  await checks.step("npm test", () => run("npm", ["test"], { cwd: project }));
  if (backendConfig) {
    // The integration tests read the real services from the environment, as the generated CI sets them.
    const integration = { DATABASE_URL: addresses.postgres && `postgresql://app:app@${addresses.postgres.host}:${addresses.postgres.port}/app` };
    if (addresses.redis) integration.REDIS_URL = `redis://${addresses.redis.host}:${addresses.redis.port}/0`;
    await checks.step("integration tests against PostgreSQL (npm run test:integration)", () =>
      run("npm", ["run", "test:integration"], { cwd: backendDir, env: { ...process.env, ...integration } }));
  }
  for (const file of ["vercel.json", "railway.json"]) {
    for (const directory of new Set([project, backendDir, frontendDir])) {
      const candidate = path.join(directory, file);
      if (await exists(candidate)) await checks.step(`parse ${path.relative(project, candidate)}`, async () => JSON.parse(await readFile(candidate, "utf8")));
    }
  }
  // netlify.toml sits at the repository root; its publish directory is
  // relative to its base directory and must exist after the build.
  const netlifyToml = path.join(project, "netlify.toml");
  if (await exists(netlifyToml)) {
    await checks.step("netlify.toml publish directory exists after the build", async () => {
      const { parse } = await import("smol-toml");
      const { build } = parse(await readFile(netlifyToml, "utf8"));
      const publish = path.join(project, build.base ?? "", build.publish);
      if (!(await exists(publish))) throw new Error(`netlify.toml publishes ${path.relative(project, publish)}, which the build did not write`);
    });
  }

  if (backendConfig) {
    const logFile = path.join(context.logDir, "backend.log");
    const server = startProcess("backend", "npm", ["start"], { cwd: backendDir, logFile });
    const stop = track(() => server.stop());
    try {
      await checkHealth(checks, backendUrl, server);
      await expressApiChecks(checks, backendUrl, backendConfig);
      if (config.projectType === "fullstack") {
        // The health probes sit before the CORS middleware on purpose; a preflight for an API route does not.
        const preflight = (origin) => ({ method: "OPTIONS", status: 204, headers: { origin, "access-control-request-method": "POST" } });
        await checks.expect("/api/v1/auth/login preflight from the frontend origin (CORS)", `${backendUrl}/api/v1/auth/login`, {
          ...preflight(frontendOrigin),
          json: (_body, response) => {
            if (response.headers.get("access-control-allow-origin") !== frontendOrigin) {
              throw new Error(`Access-Control-Allow-Origin was ${response.headers.get("access-control-allow-origin")}, expected ${frontendOrigin}`);
            }
          },
        });
        await checks.expect("/api/v1/auth/login preflight from a foreign origin (CORS)", `${backendUrl}/api/v1/auth/login`, {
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

/** A signing key for the harness only: 32+ characters and no example placeholder, so production accepts it. */
const RUNTIME_JWT_SIGNING_KEY = "runtime-verification-only-jwt-signing-key-0123456789";

/**
 * What every Express API answers, whichever way it runs: the auth module's
 * routes under /api/v1 and the protected /api/v1/me.
 */
async function expressApiChecks(checks, baseUrl, backendConfig) {
  if (backendConfig.auth === "self-hosted") {
    const credentials = { email: `Runtime.${Date.now()}@Example.com`, password: "correct-horse-battery-staple" };
    const registered = await checks.expect("/api/v1/auth/register", `${baseUrl}/api/v1/auth/register`, { method: "POST", body: credentials, status: 201 });
    await checks.expect("/api/v1/auth/register (duplicate)", `${baseUrl}/api/v1/auth/register`, { method: "POST", body: credentials, status: 409 });
    const login = await checks.expect("/api/v1/auth/login", `${baseUrl}/api/v1/auth/login`, { method: "POST", body: credentials });
    const token = login.json?.token ?? registered.json?.token;
    await checks.expect("/api/v1/me with a token", `${baseUrl}/api/v1/me`, {
      headers: { authorization: `Bearer ${token}` },
      json: (body) => { if (body?.user?.email !== credentials.email.toLowerCase()) throw new Error(`/api/v1/me did not return the user: ${JSON.stringify(body)}`); },
    });
  }
  if (backendConfig.auth !== "none") {
    // Every provider protects /api/v1/me; a missing or forged token is a 401 in the error envelope.
    const envelope = (body) => { if (body?.error?.status !== 401 || body?.error?.code !== "unauthorized") throw new Error(`unexpected body ${JSON.stringify(body)}`); };
    await checks.expect("/api/v1/me without a token", `${baseUrl}/api/v1/me`, { status: 401, json: envelope });
    await checks.expect("/api/v1/me with a forged token", `${baseUrl}/api/v1/me`, { status: 401, headers: { authorization: "Bearer forged.token.value" }, json: envelope });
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
  if (addresses.kafka) Object.assign(env, { KAFKA_BROKERS: `${addresses.kafka.host}:${addresses.kafka.port}`, KAFKA_GROUP_ID: `${config.name}-runtime` });
  // The Go realtime route checks the Origin against WEBSOCKET_ORIGINS; Django checks ALLOWED_HOSTS.
  if (capabilities.has("realtime")) env.WEBSOCKET_ORIGINS = new URL(FRONTEND_ORIGIN).host;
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

/**
 * Starts long-running processes (worker, scheduler), fails if any exits within
 * the grace period, and leaves them running for the capability probes.
 * Returns { name: { server, stop } }.
 */
async function startBackground(checks, processes, options, seconds = 15) {
  const running = {};
  for (const [name, executable, args] of processes) {
    const server = startProcess(name, executable, args, { ...options, logFile: path.join(options.logDir, `${name}.log`) });
    running[name] = { server, stop: track(() => server.stop()) };
  }
  if (!processes.length) return running;
  const names = processes.map(([name]) => name).join(" and ");
  try {
    await checks.step(`${names} keep${processes.length === 1 ? "s" : ""} running for ${seconds}s`, async () => {
      for (let elapsed = 0; elapsed < seconds; elapsed += 1) {
        for (const { server } of Object.values(running)) {
          if (server.state.exited) throw new Error(`${server.name} exited with ${server.state.code}\n${await tail(server.logFile)}`);
        }
        await sleep(1_000);
      }
    });
  } catch (error) {
    await stopBackground(running);
    throw error;
  }
  return running;
}

async function stopBackground(running) {
  for (const { stop } of Object.values(running)) await stop();
}

/** Starts the worker and scheduler, runs the capability probes, prints their logs on failure. */
async function withBackground(checks, processes, options, action) {
  const background = await startBackground(checks, processes, options);
  try {
    await action(background);
  } catch (error) {
    for (const { server } of Object.values(background)) log(`${server.name} log (last lines):\n${await tail(server.logFile)}`);
    throw error;
  } finally {
    await stopBackground(background);
  }
}

/**
 * Runs the functional probe of every capability the project has (probes.mjs):
 * HTTP checks from here, and the stack's probe programs for what has no route.
 */
async function runCapabilityProbes(checks, probe) {
  const { config, baseUrl, addresses, background } = probe;
  const stack = config.pro.stack;
  const nonce = `praxis${Date.now().toString(36)}`;
  const ids = probesFor(config);
  let binaries = {};
  if (stack === "go-gin" && ids.length) {
    binaries = await checks.step("build the capability probes (praxisprobe/*)", () => buildGoProbes(probe.project, ids, { cwd: probe.project, env: probe.env }));
  }
  const program = async (id, extra = {}) => {
    const env = { ...probe.env, PRAXIS_PROBE_NONCE: nonce, ...extra };
    const output = stack === "go-gin"
      ? await run(binaries[id], [], { cwd: probe.project, env, quiet: true, timeout: 180_000 })
      : await run("pdm", ["run", "python", "manage.py", "shell", "-c", DJANGO_PROBES[id]], { cwd: probe.project, env, quiet: true, timeout: 180_000 });
    const result = probeOutput(output);
    // Tokens are shortened in the log.
    log(`${id}: ${JSON.stringify(result, (_key, value) => (typeof value === "string" && value.length > 80 ? `${value.slice(0, 16)}...` : value))}`);
    return result;
  };
  const bearer = (token) => ({ authorization: `Bearer ${token}` });
  const pairOf = (body) => {
    if (typeof body?.access !== "string" || typeof body?.refresh !== "string") throw new Error(`expected an access and a refresh token, got ${JSON.stringify(body)}`);
  };

  const probes = {
    async prometheus() {
      // Gin counts every request by route template; django-prometheus counts by method.
      const counted = stack === "go-gin"
        ? 'http_requests_total{method="GET",route="/api/v1/health/live"'
        : 'django_http_requests_total_by_method_total{method="GET"}';
      await checks.expect(`prometheus: ${metricsPath()} counts the requests served`, `${baseUrl}${metricsPath()}`, { contains: counted });
    },

    async "jwt-auth"() {
      if (stack === "go-gin") {
        const pair = await checks.step("jwt-auth: issue a token pair with internal/auth", () => program("jwt-auth", { PRAXIS_PROBE_SUBJECT: "runtime-probe-user" }));
        const me = `${baseUrl}/api/v1/auth/me`;
        await checks.expect("jwt-auth: /api/v1/auth/me without a token", me, { status: 401 });
        await checks.expect("jwt-auth: /api/v1/auth/me with a forged token", me, { status: 401, headers: bearer("forged.token.value") });
        await checks.expect("jwt-auth: /api/v1/auth/me with the refresh token", me, { status: 401, headers: bearer(pair.refresh) });
        await checks.expect("jwt-auth: /api/v1/auth/me with the access token", me, {
          headers: bearer(pair.access),
          json: (body) => { if (body?.subject !== "runtime-probe-user") throw new Error(`unexpected body ${JSON.stringify(body)}`); },
        });
        const refresh = `${baseUrl}/api/v1/auth/token/refresh`;
        const rotated = await checks.expect("jwt-auth: refresh rotates the pair", refresh, { method: "POST", body: { refresh: pair.refresh }, json: pairOf });
        await checks.expect("jwt-auth: a used refresh token is refused", refresh, { method: "POST", body: { refresh: pair.refresh }, status: 401 });
        await checks.expect("jwt-auth: the rotated access token works", me, { headers: bearer(rotated.json.access) });
        await checks.expect("jwt-auth: revoke the rotated refresh token", `${baseUrl}/api/v1/auth/token/revoke`, { method: "POST", body: { refresh: rotated.json.refresh }, status: 204 });
        await checks.expect("jwt-auth: a revoked refresh token is refused", refresh, { method: "POST", body: { refresh: rotated.json.refresh }, status: 401 });
        return;
      }
      const credentials = { username: `probe-${nonce}@example.com`, password: "runtime-probe-password-0123" };
      await checks.step("jwt-auth: create a user", () => program("jwt-auth:user", { PRAXIS_PROBE_USERNAME: credentials.username, PRAXIS_PROBE_PASSWORD: credentials.password }));
      const token = `${baseUrl}/api/v1/auth/token/`;
      await checks.expect("jwt-auth: a wrong password gets no token", token, { method: "POST", body: { ...credentials, password: "wrong-password" }, status: 401 });
      const pair = await checks.expect("jwt-auth: obtain a token pair", token, { method: "POST", body: credentials, json: pairOf });
      await checks.expect("jwt-auth: the API refuses a forged bearer token", `${baseUrl}/api/schema/`, { status: 401, headers: bearer("forged.token.value") });
      await checks.expect("jwt-auth: the API accepts the access token", `${baseUrl}/api/schema/`, { headers: bearer(pair.json.access) });
      await checks.step("jwt-auth: a view requiring login accepts only the access token", () => program("jwt-auth:protected", {
        PRAXIS_PROBE_USERNAME: credentials.username, PRAXIS_PROBE_ACCESS: pair.json.access, PRAXIS_PROBE_REFRESH: pair.json.refresh,
      }));
      const refresh = `${baseUrl}/api/v1/auth/token/refresh/`;
      const rotated = await checks.expect("jwt-auth: refresh rotates the pair", refresh, { method: "POST", body: { refresh: pair.json.refresh }, json: pairOf });
      await checks.expect("jwt-auth: a used refresh token is refused", refresh, { method: "POST", body: { refresh: pair.json.refresh }, status: 401 });
      await checks.expect("jwt-auth: revoke the rotated refresh token", `${baseUrl}/api/v1/auth/token/revoke/`, { method: "POST", body: { refresh: rotated.json.refresh } });
      await checks.expect("jwt-auth: a revoked refresh token is refused", refresh, { method: "POST", body: { refresh: rotated.json.refresh }, status: 401 });
    },

    async "feature-flags"() {
      await checks.step("feature-flags: enabled, disabled and unknown flags evaluate as configured", () => program("feature-flags"));
    },

    async "object-storage"() {
      await checks.step(`object-storage: put and get an object on the S3 gateway${stack === "go-gin" ? "" : " (and through a presigned URL)"}`, () => program("object-storage"));
    },

    async realtime() {
      const url = `${baseUrl.replace(/^http/, "ws")}${roomPath(stack, `probe-${nonce}`)}`;
      await checks.step("realtime: a WebSocket from a foreign Origin is refused", async () => {
        let socket;
        try {
          socket = await openSocket(url, "https://foreign.example");
        } catch {
          return;
        }
        socket.close();
        throw new Error(`${url} accepted a WebSocket from https://foreign.example`);
      });
      await checks.step("realtime: a client receives another client's broadcast", async () => {
        const sender = await openSocket(url, FRONTEND_ORIGIN);
        const receiver = await openSocket(url, FRONTEND_ORIGIN);
        const text = `hello from ${nonce}`;
        const payload = stack === "go-gin" ? text : JSON.stringify({ message: text });
        const matches = (message) => {
          if (stack === "go-gin") return message === text;
          try {
            return JSON.parse(message).message === text;
          } catch {
            return false;
          }
        };
        // The Go handler subscribes to Redis just after the handshake; resend until it has.
        const resend = setInterval(() => sender.send(payload), 1_000);
        try {
          sender.send(payload);
          await receiver.next(matches, 20_000);
        } finally {
          clearInterval(resend);
          sender.close();
          receiver.close();
        }
      });
    },

    async "background-jobs"() {
      await checks.step(stack === "go-gin"
        ? "background-jobs: the worker finishes an enqueued job and archives an invalid one"
        : "background-jobs: the Celery worker runs example_task and returns its result", () => program("background-jobs"));
    },

    async "email-tasks"() {
      const subject = `Praxis runtime probe ${nonce}`;
      const recipient = `probe-${nonce}@example.com`;
      await checks.step("email-tasks: queue an email for the worker", () => program("email-tasks", { PRAXIS_PROBE_SUBJECT: subject, PRAXIS_PROBE_RECIPIENT: recipient }));
      const api = addresses.smtp?.http;
      if (!api) throw new Error("no Mailpit API address: set PRAXIS_RUNTIME_SMTP_HTTP along with PRAXIS_RUNTIME_SMTP");
      await checks.step("email-tasks: the email arrives in Mailpit", () => waitForMail(`http://${api.host}:${api.port}`, subject, recipient));
    },

    async kafka() {
      await checks.step("kafka: publish an event and consume it back", () => program("kafka", { KAFKA_GROUP_ID: `${config.name}-probe-${nonce}` }));
    },

    async search() {
      await checks.step("search: index a document and find it in Elasticsearch", () => program("search"));
    },

    async "scheduled-jobs"() {
      if (stack === "go-gin") {
        await checks.step("scheduled-jobs: the scheduler registers the example schedule", () => program("scheduled-jobs"));
        return;
      }
      // Beat writes its schedule store on start and closes it on exit.
      await background.scheduler?.stop();
      await checks.step("scheduled-jobs: celery beat persisted the example schedule", () => program("scheduled-jobs", { PRAXIS_PROBE_SCHEDULE: probe.schedule }));
    },
  };

  for (const id of ids) await probes[id]();
}

async function verifyGo(target, project, checks, context) {
  // `api healthcheck` (the Compose and Kubernetes probe) always calls 127.0.0.1:8080, so the
  // API listens there when the port is free; otherwise that one step is skipped.
  const port = (await portIsFree(8080)) ? 8080 : await freePort();
  const env = proEnvironment(context.config, context.services.addresses, port);
  const options = { cwd: project, env };
  await checks.step("go mod tidy", () => retry(() => run("go", ["mod", "tidy"], options)));
  // The image builds the same way: GOFLAGS=-mod=readonly, from the go.sum tidy wrote.
  await checks.step("go build -mod=readonly ./...", () => run("go", ["build", "-mod=readonly", "./..."], options));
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
    if (port === 8080) {
      await checks.step("api healthcheck subcommand (the Compose health check)", () => run(path.join(bin, "api"), ["healthcheck"], options));
    } else {
      log("port 8080 is taken here: skipping the api healthcheck subcommand, which always calls 127.0.0.1:8080");
    }
    const processes = [];
    for (const name of ["worker", "scheduler"]) {
      if (await exists(path.join(bin, name))) processes.push([name, path.join(bin, name), []]);
    }
    await withBackground(checks, processes, { ...options, logDir: context.logDir }, (background) => runCapabilityProbes(checks, {
      config: context.config, project, env, baseUrl: `http://127.0.0.1:${port}`, addresses: context.services.addresses, background,
    }));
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
  // Generation's install writes pdm.lock, which the image and the generated CI install from with --check.
  await checks.step("pdm lock --check (pdm install wrote a current pdm.lock)", () => run("pdm", ["lock", "--check"], options));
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
    const schedule = path.join(context.logDir, "celerybeat-schedule");
    const processes = [];
    if (capabilities.has("background-jobs")) {
      processes.push(["worker", "pdm", ["run", "celery", "-A", "config", "worker", "--loglevel", "INFO", "--concurrency", "1"]]);
    }
    if (capabilities.has("scheduled-jobs")) {
      processes.push(["scheduler", "pdm", ["run", "celery", "-A", "config", "beat", "--loglevel", "INFO", "--schedule", schedule]]);
    }
    await withBackground(checks, processes, { ...options, logDir: context.logDir }, (background) => runCapabilityProbes(checks, {
      config: context.config, project, env, baseUrl: `http://127.0.0.1:${port}`, addresses: context.services.addresses, background, schedule,
    }));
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
  } else if (config.pro.stack === "go-gin") {
    // The image builds with -mod=readonly from go.sum and stops without it, as generation's install writes it.
    await checks.step("go mod tidy (writes the go.sum the image builds from)", () =>
      retry(() => run("go", ["mod", "tidy"], { cwd: project })));
  } else {
    // The image runs `pdm install --check` and stops without a current pdm.lock.
    await checks.step("pdm lock (writes the pdm.lock the image installs from)", () =>
      retry(() => run("pdm", ["lock"], { cwd: project })));
  }
  const name = `praxis-${target.id}`.toLowerCase();
  const composeFile = path.join(context.workDir, `${target.id}.compose.json`);
  const backendDir = config.projectType === "fullstack" ? path.join(project, "backend") : project;
  if (config.backend?.auth === "self-hosted") {
    // The README's first step: the API refuses to start without JWT_SIGNING_KEY (32+ characters in production).
    await checks.step("write backend .env from .env.example", () => writeEnvFile(backendDir, { JWT_SIGNING_KEY: RUNTIME_JWT_SIGNING_KEY }));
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
      // The migrate service ran once and exited 0 before the API started.
      await checks.step("the migrate service applied the migrations and exited 0", async () => {
        const code = (await run("docker", [...compose, "ps", "--all", "--format", "{{.ExitCode}}", "migrate"], { quiet: true })).trim();
        if (code !== "0") throw new Error(`migrate exited with ${code || "nothing"}`);
      });
      const api = await published("api", 4000);
      await checkHealth(checks, api, undefined);
      await expressApiChecks(checks, api, config.backend);
      // Readiness follows the database: 503 while it is down, ready again once it is back.
      await checks.step("docker compose stop postgres", () => run("docker", [...compose, "stop", "postgres"], { quiet: true }));
      await checks.expect("/api/v1/health/ready with PostgreSQL stopped", `${api}/api/v1/health/ready`, {
        status: 503,
        json: (body) => { if (body?.status !== "unavailable") throw new Error(`unexpected body ${JSON.stringify(body)}`); },
      });
      await checks.expect("/api/v1/health/live with PostgreSQL stopped", `${api}/api/v1/health/live`);
      await checks.step("docker compose start postgres", () => run("docker", [...compose, "start", "postgres"], { quiet: true }));
      await checks.step("/api/v1/health/ready recovers", () => retry(async () => {
        const response = await request(`${api}/api/v1/health/ready`);
        if (response.status !== 200) throw new Error(`ready answered ${response.status}`);
      }, { attempts: 30, delay: 1_000 }));
      if (config.frontend) {
        const service = normalized.services.frontend;
        const port = service?.ports?.[0]?.target;
        if (port) await checks.expect("/ (frontend container)", `${await published("frontend", port)}/`, { contains: "<html" });
      }
      // SIGTERM: drain, stop the adapters in reverse order and exit 0.
      await checks.step("SIGTERM stops the API cleanly (docker compose stop api, exit code 0)", async () => {
        await run("docker", [...compose, "stop", "--timeout", "30", "api"], { quiet: true });
        const code = (await run("docker", [...compose, "ps", "--all", "--format", "{{.ExitCode}}", "api"], { quiet: true })).trim();
        if (code !== "0") throw new Error(`the API exited with ${code}`);
      });
      return;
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
  const options = { tier: undefined, target: undefined, mode: undefined, out: undefined, keep: false, json: undefined, list: false, plan: undefined, capabilities: undefined };
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "--keep" || argument === "--list") {
      options[argument.slice(2)] = true;
      continue;
    }
    if (["--tier", "--target", "--mode", "--out", "--json", "--plan", "--capabilities"].includes(argument)) {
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
  process.stderr.write(`${message}\nUsage: node scripts/runtime/verify.mjs [--tier core|extended|all] [--target ID[,ID]] [--mode host|compose] [--out DIR] [--keep] [--json FILE] [--capabilities ID[,ID]]\n       node scripts/runtime/verify.mjs --list | --plan TIER [--mode host|compose]\n`);
  process.exit(2);
}

function selectTargets(options) {
  const targets = options.target
    ? options.target.split(",").map((id) => ALL_TARGETS.find((target) => target.id === id)
      ?? usage(`unknown target "${id}"; see --list`))
    : targetsForTier(options.tier ?? "core").filter((target) => !options.mode || target.mode === options.mode);
  return options.capabilities ? withCapabilities(targets, options.capabilities.split(",")) : targets;
}

/** Replaces the capability set of the Pro targets (--capabilities); Flow targets are unchanged. */
export function withCapabilities(targets, capabilities) {
  return targets.map((target) => (target.kind === "pro" ? { ...target, config: { ...target.config, capabilities } } : target));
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
