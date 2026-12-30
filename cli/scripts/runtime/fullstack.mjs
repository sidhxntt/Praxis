#!/usr/bin/env node

// Full-stack pairs (spec 8, phase 5): every frontend with every backend. Each
// target generates a project with the built CLI (installing both sides),
// builds it, runs its own `praxiflow verify --json` (the full run, with the
// Compose or platform runtime checks), then calls the backend through the
// frontend's client:
//
// - Express, Django, Gin: the stack runs in Docker Compose (frontend, API,
//   PostgreSQL and every service), on free loopback ports under its own
//   Compose project name, and the project's e2e/api.e2e.mts calls it through
//   the typed client generated from backend/openapi/openapi.yaml;
// - Convex: an anonymous local backend in a copy of the project, called with
//   the frontend's Convex client (convex/browser);
// - Supabase: a local stack on free ports in a copy, called with the
//   frontend's Supabase client (@supabase/supabase-js and its env validator).
//
//   node scripts/runtime/fullstack.mjs --list
//   node scripts/runtime/fullstack.mjs [--tier core|nightly] [--target ID[,ID]] [--keep] [--json FILE]
//
// "core" is the representative set a pull request runs (each frontend once,
// each backend once, spec 13); "nightly" is every pair. Needs Docker, Go, PDM
// and network access for the installs. Set PRAXIS_RUNTIME_LABEL to prefix the
// Compose and Supabase project names on a shared machine.

import { cp, mkdir, mkdtemp, readFile, realpath, rm, symlink, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { capture, cliRoot, freePort, log, sleep, startProcess, tail } from "./lib.mjs";

const require = createRequire(import.meta.url);
const PRAXIFLOW = path.join(cliRoot, "dist", "index.js");

export const FRONTENDS = ["next", "vite", "vue", "astro", "angular"];
export const BACKENDS = ["express", "django", "gin", "convex", "supabase"];

/** Each frontend once and each backend once (spec 13, "keeping the matrix affordable"). */
export const CORE_PAIRS = [
  ["next", "django"],
  ["vite", "gin"],
  ["vue", "express"],
  ["astro", "supabase"],
  ["angular", "convex"],
];

/** The CLI flags of a pair: platform auth on the serverless backends, JWT on the server stacks. */
export function pairArguments(frontend, backend) {
  const server = ["express", "django", "gin"].includes(backend);
  return [
    "--type", "fullstack",
    "--framework", frontend,
    "--language", "typescript",
    "--ui", "starter",
    ...(server
      ? ["--architecture", "server", "--stack", backend, "--auth", "jwt", "--capabilities", "none", "--deploy", "docker"]
      : ["--architecture", "serverless", "--platform", backend, "--auth", "platform", "--capabilities", "none"]),
    "--pm", "npm",
  ];
}

export const FULLSTACK_TARGETS = FRONTENDS.flatMap((frontend) => BACKENDS.map((backend) => ({
  id: `fullstack-${frontend}-${backend}`,
  frontend,
  backend,
  tier: CORE_PAIRS.some(([f, b]) => f === frontend && b === backend) ? "core" : "nightly",
  args: pairArguments(frontend, backend),
})));

/** Targets of a tier: "core" the representative set, "nightly" (or "all") every pair. */
export function fullstackTargetsForTier(tier) {
  if (tier === "core") return FULLSTACK_TARGETS.filter((target) => target.tier === "core");
  if (tier === "nightly" || tier === "all") return FULLSTACK_TARGETS;
  throw new Error(`unknown tier "${tier}" (use core or nightly)`);
}

const label = () => (process.env.PRAXIS_RUNTIME_LABEL ?? "p5").toLowerCase().replace(/[^a-z0-9-]/g, "-");

class Steps {
  constructor(result) {
    this.result = result;
  }

  async step(name, action) {
    const started = Date.now();
    log(`-- ${name}`);
    try {
      const value = await action();
      this.result.steps.push({ name, status: "passed", seconds: Math.round((Date.now() - started) / 1000) });
      return value;
    } catch (error) {
      this.result.steps.push({ name, status: "failed", seconds: Math.round((Date.now() - started) / 1000) });
      throw error;
    }
  }
}

async function must(executable, args, options = {}) {
  const result = await capture(executable, args, { timeout: 30 * 60_000, ...options });
  if (result.code !== 0) throw new Error(`${executable} ${args.join(" ")} exited with ${result.code}\n${result.output.slice(-4000)}`);
  return result.output;
}

/**
 * The frontend's public settings for a build, as its CI writes them
 * (public-env.mjs example > .env.production.local), also returned as
 * variables for the Compose build arguments.
 */
export async function publicSettings(project) {
  const script = path.join(project, "frontend", "public-env.mjs");
  if (!existsSync(script)) return {};
  const output = await must("node", [script, "example"], { cwd: path.join(project, "frontend") });
  await writeFile(path.join(project, "frontend", ".env.production.local"), output);
  return Object.fromEntries(output.split("\n").filter((line) => line.includes("=")).map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]));
}

async function verifyJson(project) {
  const result = await capture("node", [PRAXIFLOW, "verify", "--json"], { cwd: project, timeout: 60 * 60_000 });
  let report;
  try {
    report = JSON.parse(result.output.slice(result.output.indexOf("{")));
  } catch {
    throw new Error(`praxiflow verify printed no JSON report (exit ${result.code}):\n${result.output.slice(-3000)}`);
  }
  if (!report.ok) {
    const failed = report.steps.filter((step) => !step.ok);
    throw new Error(`verify failed: ${failed.map((step) => `${step.id}: ${step.findings.map((finding) => finding.message.slice(0, 400)).join("; ")}`).join("\n")}`);
  }
  return report;
}

// ---------------------------------------------------------------------------
// Express, Django, Gin: Docker Compose and the typed client.

const SECRET_NAME = /^([A-Z0-9_]*(?:_SECRET|_SECRET_KEY|_SIGNING_KEY|_PRIVATE_KEY))=/;

async function serverEndToEnd(project, target) {
  // Throwaway secrets for this run, as the generated CI's e2e job writes them.
  const example = await readFile(path.join(project, "backend", ".env.example"), "utf8");
  const secrets = example.split("\n").map((line) => SECRET_NAME.exec(line)?.[1]).filter(Boolean)
    .map((key) => `${key}=${require("node:crypto").randomBytes(24).toString("hex")}`);
  await writeFile(path.join(project, "backend", ".env"), `${secrets.join("\n")}\n`);
  const name = `${label()}-${target.frontend}-${target.backend}`;
  const config = JSON.parse(await must("docker", ["compose", "-p", name, "config", "--format", "json"], { cwd: project }));
  // Every published port on a free loopback port, so a run never collides with another stack.
  const published = {};
  const lines = ["services:"];
  for (const [service, definition] of Object.entries(config.services ?? {})) {
    const ports = (definition.ports ?? []).map((port) => Number(port.target)).filter(Boolean);
    if (ports.length === 0) continue;
    lines.push(`  ${JSON.stringify(service)}:`, "    ports: !override");
    for (const port of ports) {
      const host = await freePort();
      published[`${service}:${port}`] = host;
      lines.push(`      - target: ${port}`, `        published: "${host}"`, '        host_ip: "127.0.0.1"');
    }
  }
  const overrideDir = await mkdtemp(path.join(os.tmpdir(), "praxis-fullstack-compose-"));
  const override = path.join(overrideDir, "compose.override.yml");
  await writeFile(override, `${lines.join("\n")}\n`);
  const compose = ["compose", "-p", name, "-f", path.join(project, "docker-compose.yml"), "-f", override];
  const env = await publicSettings(project);
  try {
    await must("docker", [...compose, "up", "--build", "--wait", "--wait-timeout", "900"], { cwd: project, env, timeout: 40 * 60_000 })
      .catch(async (error) => {
        const logs = await capture("docker", [...compose, "logs", "--no-color", "--tail", "80"], { cwd: project });
        throw new Error(`${error.message}\n${logs.output.slice(-4000)}`);
      });
    const apiPort = Object.entries(published).find(([key]) => key.startsWith("api:"))?.[1];
    const frontendPort = Object.entries(published).find(([key]) => key.startsWith("frontend:"))?.[1];
    if (!apiPort || !frontendPort) throw new Error(`the Compose stack publishes no api or frontend port (${JSON.stringify(published)})`);
    const output = await must("node", ["--disable-warning=MODULE_TYPELESS_PACKAGE_JSON", "e2e/api.e2e.mts"], {
      cwd: project,
      env: { E2E_API_URL: `http://127.0.0.1:${apiPort}`, E2E_FRONTEND_URL: `http://127.0.0.1:${frontendPort}`, E2E_ORIGIN: "http://localhost:3000" },
      timeout: 5 * 60_000,
    });
    log(output.trim());
  } finally {
    await capture("docker", [...compose, "down", "--volumes", "--remove-orphans", "--rmi", "local"], { cwd: project, timeout: 10 * 60_000 });
    await rm(overrideDir, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// Convex: an anonymous local backend, called with the frontend's Convex client.

const CONVEX_CLIENT_SCRIPT = `
import { ConvexHttpClient } from "convex/browser";
import { anyApi } from "convex/server";
const [url, site] = process.argv.slice(2);
// The frontends' client package (ConvexClient / ConvexReactClient use the same protocol).
const client = new ConvexHttpClient(url);
let refused;
try {
  await client.query(anyApi.notes.queries.list, { paginationOpts: { numItems: 1, cursor: null } });
} catch (error) {
  refused = error;
}
if (!refused || !/unauthori[sz]ed|unauthenticated|sign in/i.test(String(refused.data?.code ?? refused.data?.message ?? refused.message))) {
  throw new Error("notes.queries.list must refuse a caller without a session, got " + (refused ? String(refused.message) : "data"));
}
console.log("ok    the Convex client reaches notes.queries.list, which refuses a caller without a session");
const health = await fetch(site + "/health");
const body = await health.json();
if (health.status !== 200 || body.status !== "ok") throw new Error("GET /health answered " + health.status + " " + JSON.stringify(body));
console.log("ok    GET /health on the deployment's site answers ok");
`;

async function convexEndToEnd(project) {
  // A clean copy: the project's own .env.local and .convex/ select no deployment there.
  const copy = await mkdtemp(path.join(os.tmpdir(), "praxis-fullstack-convex-"));
  try {
    await cp(project, copy, { recursive: true, filter: (source) => !/[\\/](node_modules|\.convex|\.git)$/.test(source) && !source.endsWith(".env.local") });
    await symlink(path.join(project, "node_modules"), path.join(copy, "node_modules"));
    const [cloud, site] = [await freePort(), await freePort()];
    const convex = path.join(copy, "node_modules", ".bin", "convex");
    const env = { CONVEX_AGENT_MODE: "anonymous" };
    const ports = ["--local-cloud-port", String(cloud), "--local-site-port", String(site)];
    await capture(convex, ["dev", "--once", ...ports], { cwd: copy, env, timeout: 10 * 60_000 });
    for (const [key, value] of [["AUTH_ISSUER_URL", "https://issuer.e2e.invalid"], ["AUTH_APPLICATION_ID", "e2e"], ["RATE_LIMIT_SECRET", require("node:crypto").randomBytes(32).toString("hex")], ["WEBHOOK_SECRET", require("node:crypto").randomBytes(32).toString("hex")]]) {
      await must(convex, ["env", "set", key, value], { cwd: copy, env });
    }
    await must(convex, ["dev", "--once", ...ports], { cwd: copy, env, timeout: 10 * 60_000 });
    const logFile = path.join(copy, "convex-dev.log");
    const server = startProcess("convex dev", convex, ["dev", "--tail-logs", "disable", ...ports], { cwd: copy, env, logFile });
    try {
      const siteUrl = `http://127.0.0.1:${site}`;
      for (let attempt = 0; attempt < 90; attempt += 1) {
        const answer = await fetch(`${siteUrl}/health`).then((response) => response.status).catch(() => 0);
        if (answer === 200) break;
        if (attempt === 89) throw new Error(`the local backend did not answer /health\n${await tail(logFile)}`);
        await sleep(1_000);
      }
      const script = path.join(copy, "frontend", "praxis-e2e.mjs");
      await writeFile(script, CONVEX_CLIENT_SCRIPT);
      log((await must("node", [script, `http://127.0.0.1:${cloud}`, siteUrl], { cwd: path.join(copy, "frontend"), timeout: 120_000 })).trim());
    } finally {
      await server.stop();
      await capture("pkill", ["-f", `convex-local-backend.*${copy}`]);
    }
  } finally {
    await rm(copy, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------
// Supabase: a local stack on free ports, called with the frontend's Supabase client.

const SUPABASE_CLIENT_SCRIPT = `
import { createClient } from "@supabase/supabase-js";
const [url, publishableKey, validator] = process.argv.slice(2);
// The frontend's own validator (when it has one), then the browser client it builds.
const { readSupabaseEnv } = validator ? await import(validator) : { readSupabaseEnv: (values) => values };
const env = readSupabaseEnv({ url, publishableKey }, { url: "SUPABASE_URL", publishableKey: "SUPABASE_PUBLISHABLE_KEY" });
const client = createClient(env.url, env.publishableKey);
const missing = await client.from("praxis_e2e_missing").select("*").limit(1);
// A wrong key is a 401; a reachable Data API names the missing table.
if (missing.status === 401 || missing.status === 0 || !missing.error) {
  throw new Error("the Data API answered " + missing.status + " " + JSON.stringify(missing.error));
}
console.log("ok    the Supabase client reaches the Data API with the publishable key (" + missing.status + " " + missing.error.code + ")");
const session = await client.auth.getSession();
if (session.error) throw new Error("auth.getSession failed: " + session.error.message);
console.log("ok    the Supabase client's auth answers (no session)");
`;

async function supabaseEndToEnd(project, target) {
  const supabase = require(path.join(cliRoot, "dist", "verify", "supabase.js"));
  const copy = await mkdtemp(path.join(os.tmpdir(), "praxis-fullstack-supabase-"));
  const projectId = supabase.supabaseProjectId(label(), `${target.frontend}-e2e`);
  const binary = path.join(project, "node_modules", ".bin", "supabase");
  try {
    await cp(path.join(project, "supabase"), path.join(copy, "supabase"), { recursive: true });
    const toml = path.join(copy, "supabase", "config.toml");
    const ports = await supabase.freePorts(supabase.portSettings(await readFile(toml, "utf8")));
    const rewritten = supabase.rewriteConfigToml(await readFile(toml, "utf8"), projectId, ports);
    await writeFile(toml, rewritten.text);
    await must(binary, ["start", "--workdir", copy, "-x", supabase.EXCLUDED_SERVICES.join(",")], { cwd: copy, timeout: 30 * 60_000 });
    const status = await must(binary, ["status", "--workdir", copy, "-o", "json"], { cwd: copy });
    const keys = supabase.parseStatus(status);
    if (!keys) throw new Error(`supabase status printed no keys:\n${status.slice(-2000)}`);
    const script = path.join(project, "frontend", "praxis-e2e.mjs");
    const compiled = path.join(project, "frontend", "praxis-e2e-env.mjs");
    await writeFile(script, SUPABASE_CLIENT_SCRIPT);
    try {
      const url = `http://127.0.0.1:${rewritten.api}`;
      const validator = ["src/lib/supabase-env.ts", "lib/supabase-env.ts", "src/app/supabase-env.ts"]
        .map((file) => path.join(project, "frontend", file)).find((file) => existsSync(file));
      if (validator) {
        // The validator has TypeScript-only syntax (a parameter property), which Node does not
        // strip: the frontend's own TypeScript compiles it.
        const ts = createRequire(path.join(project, "frontend", "package.json"))("typescript");
        const { outputText } = ts.transpileModule(await readFile(validator, "utf8"), { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } });
        await writeFile(compiled, outputText);
      }
      const args = [script, url, keys.publishableKey ?? keys.anonKey, ...(validator ? [compiled] : [])];
      log((await must("node", args, { cwd: path.join(project, "frontend"), timeout: 120_000 })).trim());
    } finally {
      await rm(script, { force: true });
      await rm(compiled, { force: true });
    }
  } finally {
    await capture(binary, ["stop", "--workdir", copy, "--no-backup"], { cwd: copy, timeout: 10 * 60_000 });
    await rm(copy, { recursive: true, force: true });
  }
}

// ---------------------------------------------------------------------------

async function runTarget(target, root) {
  const result = { target: target.id, status: "passed", steps: [] };
  const steps = new Steps(result);
  const started = Date.now();
  const name = target.id.replace(/^fullstack-/, "fs-");
  try {
    const workDir = path.join(root, target.id);
    await mkdir(workDir, { recursive: true });
    await steps.step("generate and install with the built CLI", () => must("node", [PRAXIFLOW, name, ...target.args], { cwd: workDir, timeout: 40 * 60_000 }));
    const project = path.join(workDir, name);
    const settings = await publicSettings(project);
    await steps.step("build (both sides, as CI builds them)", () => must("npm", ["run", "build"], { cwd: project, env: settings, timeout: 30 * 60_000 }));
    await steps.step("praxiflow verify (full)", async () => {
      const report = await verifyJson(project);
      log(`verify: ${report.steps.length} steps passed`);
    });
    if (target.backend === "convex") await steps.step("end to end: the frontend's Convex client against a local backend", () => convexEndToEnd(project));
    else if (target.backend === "supabase") await steps.step("end to end: the frontend's Supabase client against a local stack", () => supabaseEndToEnd(project, target));
    else await steps.step("end to end: Docker Compose and the typed client (e2e/api.e2e.mts)", () => serverEndToEnd(project, target));
  } catch (error) {
    result.status = "failed";
    result.error = String(error?.message ?? error).slice(0, 4000);
    process.stderr.write(`\n${target.id} FAILED: ${result.error}\n`);
  }
  result.seconds = Math.round((Date.now() - started) / 1000);
  return result;
}

async function main() {
  const args = process.argv.slice(2);
  const value = (flag) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
  if (args.includes("--list")) {
    for (const target of FULLSTACK_TARGETS) log(`${target.id.padEnd(30)} ${target.tier.padEnd(8)} ${target.frontend} + ${target.backend}`);
    return;
  }
  const ids = value("--target")?.split(",");
  const targets = ids
    ? ids.map((id) => FULLSTACK_TARGETS.find((target) => target.id === id) ?? (() => {
      process.stderr.write(`unknown target "${id}"; see --list\n`);
      process.exit(2);
    })())
    : fullstackTargetsForTier(value("--tier") ?? "core");
  if (!existsSync(PRAXIFLOW)) throw new Error("Build the CLI first: npm run build in cli/ (or npm run build:cli at the repository root).");
  // The real path: a script that compares import.meta.url with process.argv[1]
  // (the frontend's public-env.mjs) does nothing under a symlinked temp folder (macOS /var).
  const root = await realpath(await mkdtemp(path.join(os.tmpdir(), "praxis-runtime-fullstack-")));
  const results = [];
  for (const target of targets) {
    log(`\n=== ${target.id} (${target.frontend} + ${target.backend})`);
    results.push(await runTarget(target, root));
  }
  log("\n| Target | Result | Seconds | Failed step |\n| --- | --- | --- | --- |");
  for (const result of results) log(`| ${result.target} | ${result.status} | ${result.seconds} | ${result.steps.find((step) => step.status === "failed")?.name ?? ""} |`);
  const json = value("--json");
  if (json) await writeFile(json, `${JSON.stringify(results, null, 2)}\n`);
  if (!args.includes("--keep") && results.every((result) => result.status === "passed")) await rm(root, { recursive: true, force: true });
  else log(`Generated projects kept in ${root}`);
  if (results.some((result) => result.status !== "passed")) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
