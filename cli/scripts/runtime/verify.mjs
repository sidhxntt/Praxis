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
// Every target then runs the capability specs (scripts/runtime/capabilities/specs,
// spec section 7.2) for the capabilities it has, through capabilities/runner.mjs:
// a job is enqueued and finished by the worker, a token pair is used, rotated and
// revoked, a WebSocket broadcast is received, a span reaches the collector, and
// so on. Host targets run the static and host specs, Compose targets the compose
// specs. --capabilities replaces the capability set of a Pro target, or of an
// Express target that chooses capabilities, for reproducing one spec on a small
// machine (for example --target pro-go-all --capabilities kafka, or
// --target compose-express-operations --capabilities nginx).

import { mkdir, mkdtemp, readFile, rm, writeFile, access, readdir } from "node:fs/promises";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { cliRoot, freePort, heldRequest, portIsFree, log, request, retry, run, capture, sleep, startProcess, tail, waitForHttp } from "./lib.mjs";
import {
  composeExecutors, composeForSpecs, hostExecutors, loadEngine, newNonce, runSpecs, SPECS_DIRECTORY, specComposeServices, specProcesses,
  specServices, specsFor, specStack, stackAdapter,
} from "./capabilities/runner.mjs";
import { djangoComposeAdapter } from "./capabilities/stacks/django.mjs";
import { runtimeLabel, startServices } from "./services.mjs";
import { ALL_TARGETS, plan, targetsForTier } from "./targets.mjs";
import { verifyConvex } from "./convex.mjs";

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
  if (target.kind === "convex") return { ...target.config, name: target.id, installDependencies: false, initializeGit: false };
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
  if (target.config.capabilities) return expressRecord(target, base);
  return { ...base, packageManager: "npm", ...target.config };
}

const AUTH_PROVIDERS = { "self-hosted": "jwt", none: "none", clerk: "clerk", supabase: "supabase" };

/**
 * An Express target with operational capabilities, as the version 4 record it
 * is generated from (1.x configurations have no capability list for Express).
 * The target keeps the 1.x shape plus `capabilities`, which the harness reads.
 */
function expressRecord(target, base) {
  const { projectType, backend, frontend, language, deployment = [], capabilities } = target.config;
  const requested = [...(backend.cache && backend.cache !== "none" ? ["redis-cache"] : []), ...capabilities];
  return {
    schemaVersion: 4,
    name: base.name,
    installDependencies: false,
    initializeGit: false,
    shape: projectType,
    backend: {
      architecture: "server",
      stack: "express",
      database: "postgres",
      auth: { provider: AUTH_PROVIDERS[backend.auth ?? "none"] },
      capabilities: { requested },
      deployment: deployment.filter((item) => item !== "vercel" && item !== "netlify"),
    },
    ...(frontend
      ? { frontend: { framework: frontend.framework, language, styling: frontend.styling, ui: frontend.ui, deployment: deployment.filter((item) => item !== "railway" && item !== "render") } }
      : {}),
    packageManager: "npm",
  };
}

/**
 * What the harness reads of a target's configuration: the generated
 * configuration, except that an Express target generated from a version 4
 * record is read in its 1.x shape, with its resolved capabilities.
 */
export function harnessConfig(target, config, pro) {
  if (config.schemaVersion !== 4) return config;
  if (target.kind === "convex") return normalizeV4(config, pro);
  const { backend } = target.config;
  const roots = [...(backend.auth === "self-hosted" ? ["jwt-auth"] : []), ...config.backend.capabilities.requested];
  const resolved = pro.resolveProCapabilities(roots);
  return {
    ...target.config,
    name: config.name,
    packageManager: config.packageManager,
    backend: { ...backend, cache: resolved.includes("redis-cache") ? "redis" : "none" },
    resolvedCapabilities: resolved,
  };
}

/** A Convex target's record as the CLI normalises it (resolved capabilities included). */
function normalizeV4(config) {
  try {
    return require(path.join(cliRoot, "dist/config/normalize.js")).normalizeConfig(config).config;
  } catch {
    return config;
  }
}

/** The closure of a capability list under its implications, from the built CLI when there is one. */
function resolveCapabilities(capabilities) {
  try {
    return require(path.join(cliRoot, "dist/config/capabilities.js")).resolveCapabilities(capabilities);
  } catch {
    return [...new Set(capabilities)];
  }
}

/**
 * The capabilities a target's project has. Pro: its resolved set. Express (a 1.x
 * Flow config): self-hosted auth is jwt-auth, a Redis or Memcached cache is
 * redis-cache (F3), the engine view's `server.auth` adds social sign-in and
 * fine-grained permissions, and the capabilities and infrastructure in its
 * `backend.server` (the engine view's Express choices) add the rest, with what
 * they imply (realtime brings redis-cache). An Express target generated from a
 * version 4 record: its resolved set.
 */
export function capabilitiesOf(config) {
  if (config.projectType === "pro-backend") return [...config.pro.resolvedCapabilities];
  if (config.resolvedCapabilities) return [...config.resolvedCapabilities];
  if (!config.backend) return [];
  const capabilities = [];
  if (config.backend.auth === "self-hosted") capabilities.push("jwt-auth");
  if (config.backend.server?.auth?.social) capabilities.push("social-auth");
  if (config.backend.server?.auth?.fineGrained) capabilities.push("fine-grained-auth");
  if (config.backend.cache && config.backend.cache !== "none") capabilities.push("redis-cache");
  const server = config.backend.server;
  if (!server) return capabilities;
  const requested = [...(server.requested ?? [])];
  if (server.infrastructure?.kubernetes) requested.push("kubernetes");
  if (server.infrastructure?.terraform) requested.push("terraform");
  return requested.length ? resolveCapabilities([...capabilities, ...requested]) : capabilities;
}

/**
 * The variables the capability specs of a project need, filled from the harness
 * services (spec 5.5 names). The stack is the project's unless given.
 */
function specEnvironmentFor(config, addresses, stack = config.projectType === "pro-backend" ? specStack(config.pro.stack) : "express") {
  const capabilities = capabilitiesOf(config);
  if (!capabilities.length) return {};
  const engine = loadEngine();
  const specs = engine.specsFor(capabilities, engine.loadSpecs(SPECS_DIRECTORY));
  return engine.specEnvironment(specs, { stack, nonce: "", project: { name: config.name, root: "" }, services: addresses });
}

/** The variables an Express project's capability specs need, with the same names on every stack (spec 5.5). */
function expressSpecEnvironment(config, addresses, capabilities = capabilitiesOf(config)) {
  const engine = loadEngine();
  const specs = engine.specsFor(capabilities, engine.loadSpecs(SPECS_DIRECTORY));
  return engine.specEnvironment(specs, { stack: "express", nonce: "", project: { name: config.name, root: "" }, services: addresses });
}

/** Backing services a generated project needs to start: PostgreSQL for every server backend (F2), and what its specs name. */
export function servicesFor(config) {
  if (config.projectType !== "pro-backend" && !config.backend) return [];
  return specServices(capabilitiesOf(config));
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
  // What the capability specs require (S3_*, ELASTICSEARCH_URL, KAFKA_*, ...), pointed at the harness services.
  const capabilityEnv = backendConfig ? specEnvironmentFor(config, addresses, "express") : {};

  if (backendConfig) {
    const values = { ...capabilityEnv, PORT: String(backendPort) };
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
    // Every variable a capability needs comes from its spec, with the same name on every stack (spec 5.5).
    Object.assign(values, expressSpecEnvironment(config, addresses));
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
    const integration = { ...capabilityEnv, DATABASE_URL: addresses.postgres && `postgresql://app:app@${addresses.postgres.host}:${addresses.postgres.port}/app` };
    if (addresses.redis) integration.REDIS_URL = `redis://${addresses.redis.host}:${addresses.redis.port}/0`;
    if (addresses.smtp) {
      // Mailpit, as the generated CI starts it: SMTP for the mailer, its API for the assertions.
      Object.assign(integration, {
        SMTP_HOST: addresses.smtp.host,
        SMTP_PORT: String(addresses.smtp.port),
        MAILPIT_URL: `http://${addresses.smtp.http.host}:${addresses.smtp.http.port}`,
      });
    }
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
      // The worker and the scheduler the specs need, from the build, reading the same .env.
      const processes = specProcesses(capabilitiesOf(config)).map((name) => [name, "node", [`dist/jobs/${name}.js`]]);
      await withBackground(checks, processes, { cwd: backendDir, env: {}, logDir: context.logDir }, (background) => runHostSpecs(checks, context, {
        stack: "express", project: backendDir, env: {}, baseUrl: backendUrl, background, logs: { api: logFile },
      }));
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
      // HTTP_ADDRESS, the alias of PORT, also names the interface: loopback only here.
      HTTP_ADDRESS: `127.0.0.1:${port}`,
    });
  } else {
    Object.assign(env, {
      DJANGO_SETTINGS_MODULE: "config.settings.development",
      DJANGO_SECRET_KEY: "runtime-verification-only-secret-key-runtime-verification",
      ALLOWED_HOSTS: "localhost,127.0.0.1",
      // The shared names (spec 5.5): one DATABASE_URL, PORT for the listener.
      DATABASE_URL: `postgresql://app:app@${pg.host}:${pg.port}/app`,
      PORT: String(port),
    });
  }
  // Every variable a capability needs comes from its spec, with the same name on every stack (spec 5.5).
  Object.assign(env, specEnvironmentFor(config, addresses));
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
 * Runs the host capability specs (capabilities/specs) for the capabilities the
 * project has, against the API running on the host: HTTP probes from here, the
 * stack's programs and commands for what has no route. The static specs
 * (Kubernetes and Terraform) run in infra.mjs --specs, beside the tools they need.
 */
async function runHostSpecs(checks, context, { stack, project, env, baseUrl, background, schedule, logs }) {
  const capabilities = capabilitiesOf(context.config);
  const specs = specsFor(capabilities, "host");
  if (!specs.length) return;
  const engine = loadEngine();
  const cloud = context.config.pro?.cloud;
  const adapter = stackAdapter(stack, { project, env, background, schedule });
  const programs = [...new Set(specs.flatMap((spec) => engine.probesForStack(spec, stack, cloud).run)
    .filter((probe) => probe.kind === "program").map((probe) => probe.program))];
  if (programs.length) await checks.step(`build the capability programs (${programs.join(", ")})`, () => adapter.prepare(programs));
  const executors = hostExecutors(engine, { baseUrl, adapter, services: context.services, logs, root: project, cloud, workDir: context.workDir });
  const scope = { nonce: newNonce(), project: { name: context.config.name, root: project }, services: context.services.addresses, cloud };
  await runSpecs({ engine, specs, stack, executors, scope, checks, results: checks.result.capabilities });
}

async function verifyGo(target, project, checks, context) {
  const port = await freePort();
  const env = proEnvironment(context.config, context.services.addresses, port);
  const options = { cwd: project, env };
  await checks.step("go mod tidy", () => retry(() => run("go", ["mod", "tidy"], options)));
  // The image builds the same way: GOFLAGS=-mod=readonly, from the go.sum tidy wrote.
  await checks.step("go build -mod=readonly ./...", () => run("go", ["build", "-mod=readonly", "./..."], options));
  await checks.step("go vet ./...", () => run("go", ["vet", "./..."], options));
  // cmd/migrate is what Compose's migrate service and the Kubernetes init container run.
  await checks.step("apply migrations (go run ./cmd/migrate)", () => run("go", ["run", "./cmd/migrate"], options));
  await checks.step("go test ./...", () => run("go", ["test", "./..."], options));
  await checks.step("integration tests against PostgreSQL (go test -tags integration ./...)", () =>
    run("go", ["test", "-tags", "integration", "./..."], options));
  const bin = path.join(project, ".runtime-bin");
  await checks.step("build commands", () => run("go", ["build", "-o", bin + path.sep, "./cmd/..."], options));
  const logFile = path.join(context.logDir, "api.log");
  const server = startProcess("api", path.join(bin, "api"), [], { ...options, logFile });
  const stop = track(() => server.stop());
  try {
    await checkHealth(checks, `http://127.0.0.1:${port}`, server);
    // The subcommand reads the same PORT or HTTP_ADDRESS as the API, so it follows the port.
    await checks.step("api healthcheck subcommand (the Compose health check)", () => run(path.join(bin, "api"), ["healthcheck"], options));
    const processes = [];
    for (const name of specProcesses(capabilitiesOf(context.config))) {
      if (!(await exists(path.join(bin, name)))) throw new Error(`the capability specs need a ${name}, but the project builds no cmd/${name}`);
      processes.push([name, path.join(bin, name), []]);
    }
    await withBackground(checks, processes, { ...options, logDir: context.logDir }, (background) => runHostSpecs(checks, context, {
      stack: "gin", project, env, baseUrl: `http://127.0.0.1:${port}`, background, logs: { api: logFile },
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
  const logFile = path.join(context.logDir, "api.log");
  // The image's command (config/gunicorn.py: uvicorn workers, the shared timeouts), on loopback.
  const server = startProcess("api", "pdm", [
    "run", "gunicorn", "-c", "config/gunicorn.py", "config.asgi:application", "--bind", `127.0.0.1:${port}`, "--workers", "1",
  ], { ...options, logFile });
  const stop = track(() => server.stop());
  try {
    await checkHealth(checks, `http://127.0.0.1:${port}`, server);
    const needed = specProcesses(capabilitiesOf(context.config));
    const schedule = path.join(context.logDir, "celerybeat-schedule");
    const processes = [];
    if (needed.includes("worker")) {
      processes.push(["worker", "pdm", ["run", "celery", "-A", "config", "worker", "--loglevel", "INFO", "--concurrency", "1"]]);
    }
    if (needed.includes("scheduler")) {
      processes.push(["scheduler", "pdm", ["run", "celery", "-A", "config", "beat", "--loglevel", "INFO", "--schedule", schedule]]);
    }
    await withBackground(checks, processes, { ...options, logDir: context.logDir }, (background) => runHostSpecs(checks, context, {
      stack: "django", project, env, baseUrl: `http://127.0.0.1:${port}`, background, schedule, logs: { api: logFile },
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
 * The capability specs' variables an Express project's docker-compose.yml does
 * not set for the API (WEBSOCKET_ORIGINS, say), for its .env. Those it does set
 * (S3_*, ELASTICSEARCH_URL, KAFKA_*) keep the Compose values.
 */
async function composeOnlyEnv(config, project) {
  const composeText = await readFile(path.join(project, "docker-compose.yml"), "utf8");
  const inCompose = (key) => new RegExp(`^\\s+${key}:`, "m").test(composeText);
  // Only these are expanded: the others name harness services, which Compose replaces. A value
  // that names a harness service the Compose file does not have (the fake Sentry receiver's
  // SENTRY_DSN) is left out: its spec runs only on the host.
  const specs = specsFor(capabilitiesOf(config)).map((spec) => ({
    ...spec,
    env: Object.fromEntries(Object.entries(spec.env ?? {}).filter(([key, value]) => !inCompose(key) && !String(value).includes("{service."))),
  }));
  return loadEngine().specEnvironment(specs, { stack: "express", nonce: "", project: { name: config.name, root: "" }, services: {} });
}

/**
 * Redpanda advertises its external listener as localhost:19092, which a
 * published ephemeral port would not match. The harness publishes it on a free
 * loopback port and advertises that port instead, so programs on this machine
 * can reach the broker. Returns the port, or undefined without Redpanda.
 */
export async function advertiseKafkaOnLoopback(compose) {
  const redpanda = compose.services?.redpanda;
  if (!redpanda || !Array.isArray(redpanda.command)) return undefined;
  const port = await freePort();
  redpanda.command = redpanda.command.map((part) => String(part).replace("external://localhost:19092", `external://127.0.0.1:${port}`));
  redpanda.ports = (redpanda.ports ?? []).filter((item) => Number(item.target) !== 19092)
    .concat({ target: 19092, published: String(port), host_ip: "127.0.0.1" });
  return port;
}

/**
 * An environment for programs on this machine from the API's Compose
 * environment: every "<service>:<port>" the API uses becomes the port Compose
 * published for it, and Kafka's internal listener becomes the loopback one.
 */
async function hostEnvironmentFromCompose(compose, published, kafkaPort) {
  const environment = { ...(compose.services?.api?.environment ?? {}) };
  const replacements = [];
  for (const [service, definition] of Object.entries(compose.services ?? {})) {
    for (const port of definition.ports ?? []) {
      const target = Number(typeof port === "object" ? port.target : String(port).split(":").at(-1));
      if (service === "api" || !target) continue;
      const url = await published(service, target).catch(() => undefined);
      if (url) replacements.push([`${service}:${target}`, url.replace(/^http:\/\//, "")]);
    }
  }
  if (kafkaPort) replacements.push(["redpanda:9092", `127.0.0.1:${kafkaPort}`]);
  for (const [key, value] of Object.entries(environment)) {
    let text = String(value ?? "");
    for (const [from, to] of replacements) text = text.split(from).join(to);
    environment[key] = text;
  }
  return environment;
}

/** The harness service names the host specs use, as the generated Compose file names them. */
const COMPOSE_SERVICE_NAMES = { postgres: "postgres", redis: "redis", smtp: "mailpit", elasticsearch: "elasticsearch", kafka: "redpanda", s3: "object-storage" };

/** The probe kinds the Compose context below can run (no API log, which the harness reads only on the host). */
const COMPOSE_HOST_PROBES = new Set(["http", "program", "websocket", "sql", "command", "service"]);

/**
 * Runs an Express project's host specs against its own Compose stack: the
 * worker, the scheduler, Mailpit, the seed service and the integration
 * services (Versity Gateway, Elasticsearch, Redpanda) are the generated
 * Compose file's, not the harness's. HTTP and WebSocket probes call the
 * published ports. Program probes run the project's code on this machine with
 * the API's Compose environment, its in-network addresses replaced by the
 * published ports, so a job they enqueue is taken by the Compose worker.
 * `seed` is `docker compose run --rm seed`; SQL runs in the postgres container;
 * a service probe stops and starts the Compose service. A spec runs here when
 * every probe is one of those kinds and every service it names is in the
 * Compose file (the fake Sentry receiver and API log probes are host-only).
 */
async function runComposeHostSpecs(checks, context, { project, backendDir, compose, published, api, normalized, kafkaPort, stack = "express" }) {
  const present = (service) => Boolean(normalized.services?.[COMPOSE_SERVICE_NAMES[service] ?? service]);
  const specs = specsFor(capabilitiesOf(context.config), "host")
    .filter((spec) => spec.probes.every((probe) => COMPOSE_HOST_PROBES.has(probe.kind)) && (spec.services ?? []).every(present));
  if (!specs.length) return;
  const engine = loadEngine();
  const port = async (service, target) => Number(new URL(await published(service, target)).port);
  const addresses = {};
  if (normalized.services.postgres) addresses.postgres = { host: "127.0.0.1", port: await port("postgres", 5432) };
  if (normalized.services.redis) addresses.redis = { host: "127.0.0.1", port: await port("redis", 6379) };
  if (normalized.services.mailpit) {
    addresses.smtp = { host: "127.0.0.1", port: await port("mailpit", 1025), http: { host: "127.0.0.1", port: await port("mailpit", 8025) } };
  }
  const postgres = (await run("docker", [...compose, "ps", "-q", "postgres"], { quiet: true })).trim();
  const services = {
    addresses,
    containers: postgres ? { postgres } : {},
    async control(name, action) {
      await run("docker", [...compose, action, COMPOSE_SERVICE_NAMES[name] ?? name], { quiet: true, timeout: 300_000 });
      if (action === "start") await run("docker", [...compose, "up", "--wait", "--no-recreate", COMPOSE_SERVICE_NAMES[name] ?? name], { quiet: true, timeout: 300_000 });
    },
  };
  const env = {
    ...(await hostEnvironmentFromCompose(normalized, published, kafkaPort)),
    ...(addresses.postgres ? { DATABASE_URL: `postgresql://app:app@127.0.0.1:${addresses.postgres.port}/app${stack === "gin" ? "?sslmode=disable" : ""}` } : {}),
    ...(addresses.redis ? { REDIS_URL: `redis://127.0.0.1:${addresses.redis.port}/0` } : {}),
  };
  const scope = { nonce: newNonce(), project: { name: context.config.name, root: backendDir }, services: addresses };
  const specEnv = engine.specEnvironment(specs.filter((spec) => spec.capability === "seed-data"), scope);
  const adapter = stackAdapter(stack, { project: backendDir, env });
  const programs = [...new Set(specs.flatMap((spec) => engine.probesForStack(spec, stack).run)
    .filter((probe) => probe.kind === "program").map((probe) => probe.program))];
  if (programs.length) {
    // The programs import the project's code and packages; the images installed theirs inside Docker.
    if (stack === "express") {
      await checks.step("npm ci (the capability programs run the project's code on this machine)", () => retry(() => run("npm", ["ci", "--no-audit", "--no-fund"], { cwd: project })));
    }
    await checks.step(`${stack === "gin" ? "build" : "write"} the capability programs (${programs.join(", ")})`, () => adapter.prepare(programs));
  }
  const executors = hostExecutors(engine, { baseUrl: api, adapter, services, logs: {}, root: backendDir, workDir: context.workDir });
  executors.command = async (probe) => {
    if (probe.command !== "seed") throw new Error(`the Compose context has no "${probe.command}" command`);
    const seedEnv = Object.entries(specEnv).filter(([key]) => key.startsWith("SEED_")).flatMap(([key, value]) => ["-e", `${key}=${value}`]);
    const result = await capture("docker", [...compose, "run", "--rm", ...seedEnv, "seed"], { timeout: 15 * 60_000 });
    return { exitCode: result.code, text: result.output };
  };
  await runSpecs({ engine, specs, stack, executors, scope, checks, results: checks.result.capabilities });
  for (const name of ["worker", "scheduler"]) {
    if (!normalized.services[name]) continue;
    // SIGTERM: stop taking jobs, wait for the running ones, close the adapters and exit 0.
    await checks.step(`SIGTERM stops the ${name} cleanly (docker compose stop ${name}, exit code 0)`, async () => {
      await run("docker", [...compose, "stop", "--timeout", "60", name], { quiet: true });
      const code = (await run("docker", [...compose, "ps", "--all", "--format", "{{.ExitCode}}", name], { quiet: true })).trim();
      if (code !== "0") throw new Error(`the ${name} exited with ${code}`);
    });
  }
}

/**
 * Gives the Django services of the harness's Compose file (API, worker,
 * scheduler, seed) the capability specs' variables the generated file does not
 * set or leaves empty (JWT_SIGNING_KEY, OAUTH_*, SEED_*), as a person puts them in
 * the stack's environment. The generated values win, and values that name harness
 * services are left out: the Compose file has its own services.
 */
function withDjangoSpecEnvironment(compose, config) {
  const engine = loadEngine();
  const specs = specsFor(capabilitiesOf(config)).map((spec) => ({
    ...spec,
    env: Object.fromEntries(Object.entries(spec.env ?? {}).filter(([, value]) => !String(value).includes("{service."))),
  }));
  const env = engine.specEnvironment(specs, { stack: "django", nonce: "", project: { name: config.name, root: "" }, services: {} });
  for (const name of ["api", "worker", "scheduler", "seed"]) {
    const service = compose.services?.[name];
    // An empty generated value (SEED_ADMIN_EMAIL: ${SEED_ADMIN_EMAIL:-}) asks for one: the spec's fills it.
    const own = Object.fromEntries(Object.entries(service?.environment ?? {}).filter(([, value]) => value !== "" && value !== null));
    if (service) service.environment = { ...env, ...own };
  }
  return compose;
}

/**
 * Runs a Django project's host specs against its own Compose stack: HTTP and
 * WebSocket probes call the published ports, programs run in a one-off API
 * container (djangoComposeAdapter), SQL runs in the postgres container, a
 * service probe stops and starts the Compose service. A spec runs here when
 * every probe is one of those kinds and every service it names is in the
 * Compose file; `only` lists the capabilities to run ("all" for every one).
 */
async function runDjangoComposeHostSpecs(checks, context, { project, compose, published, api, normalized, only }) {
  const present = (service) => Boolean(normalized.services?.[COMPOSE_SERVICE_NAMES[service] ?? service]);
  const wanted = (capability) => only === "all" || only.includes(capability);
  const specs = specsFor(capabilitiesOf(context.config).filter(wanted), "host")
    .filter((spec) => spec.probes.every((probe) => COMPOSE_HOST_PROBES.has(probe.kind)) && (spec.services ?? []).every(present));
  if (!specs.length) return;
  const engine = loadEngine();
  const port = async (service, target) => Number(new URL(await published(service, target)).port);
  const addresses = {};
  if (normalized.services.postgres) addresses.postgres = { host: "127.0.0.1", port: await port("postgres", 5432) };
  if (normalized.services.redis) addresses.redis = { host: "127.0.0.1", port: await port("redis", 6379) };
  if (normalized.services.mailpit) {
    addresses.smtp = { host: "127.0.0.1", port: await port("mailpit", 1025), http: { host: "127.0.0.1", port: await port("mailpit", 8025) } };
  }
  const postgres = (await run("docker", [...compose, "ps", "-q", "postgres"], { quiet: true })).trim();
  const services = {
    addresses,
    containers: postgres ? { postgres } : {},
    async control(name, action) {
      await run("docker", [...compose, action, COMPOSE_SERVICE_NAMES[name] ?? name], { quiet: true, timeout: 300_000 });
      if (action === "start") await run("docker", [...compose, "up", "--wait", "--no-recreate", COMPOSE_SERVICE_NAMES[name] ?? name], { quiet: true, timeout: 300_000 });
    },
  };
  const scope = { nonce: newNonce(), project: { name: context.config.name, root: project }, services: addresses };
  // The specs' variables are in the services' environment already (withDjangoSpecEnvironment).
  const adapter = djangoComposeAdapter({ compose, workDir: context.workDir });
  const executors = hostExecutors(engine, { baseUrl: api, adapter, services, logs: {}, root: project, workDir: context.workDir });
  await runSpecs({ engine, specs, stack: "django", executors, scope, checks, results: checks.result.capabilities });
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
  const name = runtimeLabel(`praxis-${target.id}`).toLowerCase();
  const composeFile = path.join(context.workDir, `${target.id}.compose.json`);
  const backendDir = config.projectType === "fullstack" ? path.join(project, "backend") : project;
  const ginProject = config.projectType === "pro-backend" && config.pro.stack === "go-gin";
  if (config.backend || ginProject) {
    // The README's first step: the API refuses to start without JWT_SIGNING_KEY (32+ characters in
    // production), or without what the capabilities whose specs run here require (SESSION_SECRET, ...).
    // A capability spec's variables the Compose file does not set (WEBSOCKET_ORIGINS) go in the
    // same .env, which the API reads; the Compose file sets the service addresses itself.
    const values = {
      ...expressSpecEnvironment(config, {}, capabilitiesOf(config).filter((capability) => (target.hostSpecsInCompose ?? []).includes(capability))),
      ...(await composeOnlyEnv(config, project)),
      ...(config.backend?.auth === "self-hosted" ? { JWT_SIGNING_KEY: RUNTIME_JWT_SIGNING_KEY } : {}),
    };
    if (Object.keys(values).length > 0) await checks.step("write backend .env from .env.example", () => writeEnvFile(backendDir, values));
  }
  // --profile "*" keeps the tool services (load-test, seed) in the normalised file, with their
  // profiles, so a spec can `docker compose run` them while a plain `up` still leaves them out.
  const normalized = await checks.step("docker compose config", async () => JSON.parse(await run("docker", ["compose", "--project-directory", project, "-f", path.join(project, "docker-compose.yml"), "--profile", "*", "config", "--format", "json"], { cwd: project, quiet: true })));
  const capabilities = capabilitiesOf(config);
  const djangoHostSpecs = config.projectType === "pro-backend" && config.pro.stack === "python-django" && Boolean(target.hostSpecsInCompose);
  const harnessCompose = withEphemeralPorts(composeForSpecs(djangoHostSpecs ? withDjangoSpecEnvironment(normalized, config) : normalized, capabilities));
  // Programs on this machine (Express and Gin host specs) reach Redpanda on a loopback port.
  const kafkaPort = config.backend || ginProject ? await advertiseKafkaOnLoopback(harnessCompose) : undefined;
  await writeFile(composeFile, JSON.stringify(harnessCompose, null, 2));
  // A target may bring up only the API and the services its compose specs need (not Kibana, say).
  const upServices = target.composeUp === "specs" ? ["api", ...specComposeServices(capabilities)] : [];
  const compose = ["compose", "-p", name, "--project-directory", project, "-f", composeFile];
  const down = track(async () => {
    const logs = await capture("docker", [...compose, "logs", "--no-color", "--tail", "80"], { timeout: 60_000 });
    await writeFile(path.join(context.logDir, "compose.log"), logs.output);
    // --profile "*" includes the tool services (seed, load-test), so the images `docker compose run` built for them go too.
    await capture("docker", [...compose, "--profile", "*", "down", "--volumes", "--remove-orphans", "--rmi", "local"], { timeout: 300_000 });
  });
  try {
    await checks.step(`docker compose up --build --wait${upServices.length ? ` ${upServices.join(" ")}` : ""}`, () => run("docker", [...compose, "up", "--build", "--detach", "--wait", "--wait-timeout", "900", ...upServices], { cwd: project, timeout: 30 * 60_000 }));
    const published = async (service, port) => {
      const output = (await run("docker", [...compose, "port", service, String(port)], { quiet: true })).trim();
      const match = output.match(/:(\d+)\s*$/);
      if (!match) throw new Error(`${service}:${port} is not published (${output})`);
      return `http://127.0.0.1:${match[1]}`;
    };
    // The compose capability specs (OpenTelemetry, ELK, nginx, load-testing, ...) against the running stack; `root` is where
    // docker-compose.yml and ops/ live (the workspace root of a full-stack project).
    const runComposeSpecs = async (stack, apiPort, cloud) => {
      const specs = specsFor(capabilities, "compose");
      if (!specs.length) return;
      const engine = loadEngine();
      const executors = composeExecutors(engine, { compose, published, apiPort, root: project, cloud, workDir: context.workDir });
      const scope = { nonce: newNonce(), project: { name: config.name, root: project }, services: {}, cloud };
      await runSpecs({ engine, specs, stack, executors, scope, checks, results: checks.result.capabilities });
    };
    if (ginProject) {
      // As Express below: the one-shot migrate service, the probes, every host spec the
      // Compose stack can serve (its worker, scheduler, Mailpit, seed service and integration
      // services), the compose specs, readiness following PostgreSQL, and a clean SIGTERM.
      await checks.step("the migrate service applied the migrations and exited 0", async () => {
        const code = (await run("docker", [...compose, "ps", "--all", "--format", "{{.ExitCode}}", "migrate"], { quiet: true })).trim();
        if (code !== "0") throw new Error(`migrate exited with ${code || "nothing"}`);
      });
      const api = await published("api", 8080);
      await checkHealth(checks, api, undefined);
      if (target.composeUp !== "specs") {
        await runComposeHostSpecs(checks, context, { project, backendDir: project, compose, published, api, normalized: harnessCompose, kafkaPort, stack: "gin" });
      }
      await runComposeSpecs("gin", 8080, config.pro.cloud);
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
      await checks.step("SIGTERM stops the API cleanly (docker compose stop api, exit code 0)", async () => {
        await run("docker", [...compose, "stop", "--timeout", "30", "api"], { quiet: true });
        const code = (await run("docker", [...compose, "ps", "--all", "--format", "{{.ExitCode}}", "api"], { quiet: true })).trim();
        if (code !== "0") throw new Error(`the API exited with ${code}`);
      });
      return;
    }
    if (config.projectType === "pro-backend") {
      const apiPort = config.pro.stack === "go-gin" ? 8080 : 8000;
      const api = await published("api", apiPort);
      await checkHealth(checks, api, undefined);
      if (config.pro.stack === "python-django") {
        // server.django: migrations ran once, in their own service, before the API started.
        await checks.step("the migrate service applied the migrations and exited 0", async () => {
          const code = (await run("docker", [...compose, "ps", "--all", "--format", "{{.ExitCode}}", "migrate"], { quiet: true })).trim();
          if (code !== "0") throw new Error(`migrate exited with ${code || "nothing"}`);
        });
        // The host specs Compose can serve, against the project's own stack (target.hostSpecsInCompose).
        if (target.hostSpecsInCompose) await runDjangoComposeHostSpecs(checks, context, { project, compose, published, api, normalized: harnessCompose, only: target.hostSpecsInCompose });
      }
      await runComposeSpecs(specStack(config.pro.stack), apiPort, config.pro.cloud);
      if (config.pro.stack === "python-django") {
        // Readiness follows the database, and SIGTERM drains and stops the adapters, exit code 0.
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
        await checks.step("SIGTERM: /api/v1/health/ready answers 503 while the API drains, then it exits 0 (docker compose stop api)", () =>
          djangoReadyOnSigterm(compose, api));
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
      if (target.hostSpecsInCompose) {
        // A target may run the host specs of chosen capabilities against the Compose stack, which
        // serves them in production mode (NODE_ENV=production) with its own PostgreSQL.
        const hostSpecs = specsFor(target.hostSpecsInCompose.filter((capability) => capabilities.includes(capability)), "host");
        if (hostSpecs.length) {
          const engine = loadEngine();
          const executors = composeExecutors(engine, { compose, published, apiPort: 4000, root: backendDir, workDir: context.workDir });
          const scope = { nonce: newNonce(), project: { name: config.name, root: backendDir }, services: {} };
          await runSpecs({ engine, specs: hostSpecs, stack: "express", executors, scope, checks, results: checks.result.capabilities });
        }
      } else {
        // Otherwise the host specs Compose can serve run against the project's own stack (its
        // worker, scheduler, Mailpit, seed service and integration services).
        await runComposeHostSpecs(checks, context, { project, backendDir, compose, published, api, normalized: harnessCompose, kafkaPort });
      }
      // The compose specs (OpenTelemetry, ELK, ...), before the checks below stop PostgreSQL and the API.
      await runComposeSpecs("express", 4000, config.backend.server?.infrastructure?.terraform ?? undefined);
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

/** How many times `pattern` occurs in the API container's log so far. */
async function apiLogCount(compose, pattern) {
  const { output } = await capture("docker", [...compose, "logs", "--no-color", "api"], { timeout: 60_000 });
  return output.match(new RegExp(pattern.source, "g"))?.length ?? 0;
}

/**
 * Django on SIGTERM: readiness answers 503 from the signal on, before the drain ends,
 * and the API exits 0. A /ready request is held in flight across the signal (its body
 * goes out only once every worker has logged "shutdown started"), so the drain waits
 * for it and Django answers it with the state after SIGTERM. The 503 must come from
 * the shutdown flag, which answers before any dependency check runs: a readiness check
 * that fails meanwhile (a pooled connection left over from the PostgreSQL restart
 * above, say) would also give 503, so no readiness-check failure may be logged.
 * Without the flag the request was answered by the checks, after the drain began.
 */
export async function djangoReadyOnSigterm(compose, api) {
  const workers = await apiLogCount(compose, /Booting worker with pid/);
  if (workers === 0) throw new Error("the API log names no gunicorn worker");
  if (await apiLogCount(compose, /shutdown started/)) throw new Error('the API logged "shutdown started" before SIGTERM');
  const checkFailures = /readiness check (?:failed|timed out)/;
  const failuresBefore = await apiLogCount(compose, checkFailures);
  const held = await heldRequest(`${api}/api/v1/health/ready`);
  // The headers reach a worker, which starts the request and waits for the body.
  await sleep(1_000);
  const stopping = run("docker", [...compose, "stop", "--timeout", "30", "api"], { quiet: true });
  stopping.catch(() => undefined);
  // Well inside the 10 s drain (SHUTDOWN_DRAIN_TIMEOUT_MS), so the held request is still answered.
  let marked = 0;
  for (const deadline = Date.now() + 5_000; Date.now() < deadline && marked < workers;) {
    await sleep(250);
    marked = await apiLogCount(compose, /shutdown started/);
  }
  const response = await held.finish();
  await stopping;
  if (response.status !== 503 || response.json?.status !== "unavailable") {
    throw new Error(`/api/v1/health/ready during the drain answered ${response.status} ${response.text.slice(0, 200)}; expected 503 {"status":"unavailable"}`);
  }
  if (marked < workers) throw new Error(`${marked} of ${workers} workers logged "shutdown started" within 5 s of SIGTERM`);
  if ((await apiLogCount(compose, checkFailures)) !== failuresBefore) {
    throw new Error("the 503 came from a failing readiness check, not from the shutdown flag (the probe ran its checks after SIGTERM)");
  }
  const code = (await run("docker", [...compose, "ps", "--all", "--format", "{{.ExitCode}}", "api"], { quiet: true })).trim();
  if (code !== "0") throw new Error(`the API exited with ${code}`);
}

// ---------------------------------------------------------------------------

async function verifyTarget(target, root, cli) {
  const result = { target: target.id, mode: target.mode, status: "passed", steps: [], capabilities: [] };
  const checks = new Checks(result);
  const workDir = path.join(root, target.id);
  const logDir = path.join(workDir, "logs");
  await rm(workDir, { recursive: true, force: true });
  await mkdir(logDir, { recursive: true });
  const generated = projectConfig(target, cli.pro);
  const config = harnessConfig(target, generated, cli.pro);
  const started = Date.now();
  let services = { addresses: {}, stop: async () => {} };
  try {
    const project = await checks.step("generate with the built CLI", () => cli.generateProject(generated, { cwd: workDir, templatesRoot: path.join(cliRoot, "templates") }));
    const context = { config, logDir, workDir, services };
    if (target.kind === "convex") {
      await verifyConvex(target, project, checks, context);
    } else if (target.mode === "compose") {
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

/**
 * Replaces the capability set of the Pro targets and of the Express capability
 * targets (those whose backend has a `server` entry) for --capabilities; other
 * Flow targets are unchanged.
 */
export function withCapabilities(targets, capabilities) {
  return targets.map((target) => {
    if (target.kind === "pro") return { ...target, config: { ...target.config, capabilities } };
    const server = target.config.backend?.server;
    if (!server) return target;
    return { ...target, config: { ...target.config, backend: { ...target.config.backend, server: { ...server, requested: [...capabilities] } } } };
  });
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

  const capabilityRows = results.flatMap((result) => result.capabilities.map((spec) => {
    const count = (status) => spec.probes.filter((probe) => probe.status === status).length;
    return `| ${spec.capability} | ${spec.stack} | ${result.target} | ${spec.status} | ${count("passed")} passed, ${count("failed")} failed, ${count("pending")} pending${count("unsupported") ? `, ${count("unsupported")} not run here` : ""} |`;
  }));
  if (capabilityRows.length) log(`\n| Capability | Stack | Target | Spec | Probes |\n| --- | --- | --- | --- | --- |\n${capabilityRows.join("\n")}`);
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
