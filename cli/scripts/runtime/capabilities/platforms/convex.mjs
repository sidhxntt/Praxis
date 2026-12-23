#!/usr/bin/env node

// The Convex capability specs (platforms/convex/<capability>.json) against a
// generated Convex project on a throwaway anonymous local backend: no Convex
// account, no secrets. The spec engine is the one every stack uses
// (src/verify/capabilitySpecs.ts, from dist/); this file holds the Convex
// executors:
//
//   convex-run        npx convex run [--identity <json>] <function> <args>; the
//                     result is the probe's JSON, or { error: <envelope> } when
//                     the function refused (exit code 1)
//   convex-subscribe  npx convex run --watch, then the trigger function; the
//                     watched output must show the change
//   http              a URL (an upload URL a function returned) or a path on
//                     the deployment's .convex.site URL
//   file              a file of the generated project
//   service-log       what the harness's HTTP receiver recorded (email
//                     provider, Sentry DSN), one line per request
//   command           seed, load-test, synthetic-check, synthetic-check-down
//
//   node scripts/runtime/capabilities/platforms/convex.mjs <project> [capability ...]
//
// runs the specs of the capabilities the project has (or those named).

import { spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { capture, cliRoot, freePort, log, request, sleep } from "../../lib.mjs";

const require = createRequire(import.meta.url);

export const CONVEX_SPECS_DIRECTORY = path.join(path.dirname(fileURLToPath(import.meta.url)), "convex");

function engine() {
  try {
    return require(path.join(cliRoot, "dist/verify/capabilitySpecs.js"));
  } catch {
    throw new Error("Build the CLI first: npm run build:cli at the repository root.");
  }
}

function codegen() {
  return require(path.join(cliRoot, "dist/generators/convex/codegen.js"));
}

/**
 * The Convex specs, validated by the shared engine, in run order. They are
 * Convex's own files, so a probe without `stacks` runs on Convex: the engine
 * runs such a probe only on the server stacks (SERVER_SPEC_STACKS).
 */
export function convexSpecs() {
  return engine().loadSpecs(CONVEX_SPECS_DIRECTORY).map((spec) => ({
    ...spec,
    probes: spec.probes.map((probe) => (probe.stacks ? probe : { ...probe, stacks: ["convex"] })),
  }));
}

export function convexSpecCapabilities() {
  return readdirSync(CONVEX_SPECS_DIRECTORY).filter((file) => file.endsWith(".json")).map((file) => file.replace(/\.json$/, "")).sort();
}

/** An HTTP server that records every request and answers { id } (the email provider, the Sentry DSN). */
async function startReceiver() {
  const lines = [];
  let count = 0;
  const server = createServer((incoming, response) => {
    let body = "";
    incoming.on("data", (chunk) => { body += chunk; });
    incoming.on("end", () => {
      count += 1;
      lines.push(`${incoming.method} ${incoming.url} ${JSON.stringify(incoming.headers)} ${body}`);
      response.writeHead(200, { "content-type": "application/json" });
      response.end(JSON.stringify({ id: `receiver-${count}` }));
    });
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address();
  return { host: "127.0.0.1", port, url: `http://127.0.0.1:${port}`, lines, close: () => new Promise((resolve) => server.close(resolve)) };
}

/** `npx convex run` output to the probe's JSON: the result, or { error } for a refusal. */
export function convexRunJson(output, code) {
  if (code !== 0) {
    const match = /(?:AppError|ConvexError): (\{[^\n]*\})/.exec(output);
    if (match) {
      try {
        return { error: JSON.parse(match[1]) };
      } catch {
        // fall through
      }
    }
    return { error: { message: output.slice(-500) } };
  }
  const lines = output.split("\n");
  for (let index = 0; index < lines.length; index += 1) {
    if (!/^[[{]/.test(lines[index])) continue;
    try {
      return JSON.parse(lines.slice(index).join("\n").trim());
    } catch {
      // a log line that only starts like JSON
    }
  }
  const last = lines.map((line) => line.trim()).filter(Boolean).pop();
  if (last === undefined) return undefined;
  try {
    return JSON.parse(last);
  } catch {
    return undefined;
  }
}

/**
 * A throwaway local backend for `project`: create the deployment, set the
 * required variables (throwaway values) and the specs' variables, push, then
 * serve it with `convex dev` in the background.
 */
async function startLocalBackend(project, env) {
  const bin = path.join(project, "node_modules", ".bin", "convex");
  const cloudPort = await freePort();
  const sitePort = await freePort();
  const environment = { CONVEX_AGENT_MODE: "anonymous" };
  const convex = (args, timeout = 600_000) => capture(bin, args, { cwd: project, env: environment, timeout });
  await convex(["dev", "--once", "--local-cloud-port", String(cloudPort), "--local-site-port", String(sitePort), "--typecheck", "disable"]);
  if (!existsSync(path.join(project, ".env.local"))) throw new Error("npx convex dev --once could not create a local deployment");
  const config = readFileSync(path.join(project, "convex", "convex.config.ts"), "utf8");
  const values = {};
  for (const variable of codegen().declaredEnv(config)) {
    if (variable.type.includes("undefined")) continue;
    values[variable.name] = /_URL$/.test(variable.name) ? "https://issuer.praxis.invalid" : /APPLICATION_ID$/.test(variable.name) ? "praxis-runtime" : randomBytes(32).toString("hex");
  }
  Object.assign(values, env);
  const envFile = path.join(project, ".env.praxis-runtime");
  writeFileSync(envFile, `${Object.entries(values).map(([name, value]) => `${name}=${value}`).join("\n")}\n`);
  const set = await convex(["env", "set", "--from-file", envFile], 120_000);
  if (set.code !== 0) throw new Error(`npx convex env set failed:\n${set.output.slice(-2000)}`);
  const push = await convex(["dev", "--once", "--typecheck", "disable"]);
  if (push.code !== 0) throw new Error(`the local backend refused the push:\n${push.output.slice(-3000)}`);
  const server = spawn(bin, ["dev", "--tail-logs", "disable", "--typecheck", "disable"], { cwd: project, env: { ...process.env, ...environment }, stdio: "ignore" });
  const site = `http://127.0.0.1:${sitePort}`;
  for (let attempt = 0; attempt < 90; attempt += 1) {
    if ((await request(`${site}/health`, { timeout: 2_000 })).status === 200) break;
    await sleep(1_000);
  }
  return {
    bin,
    site,
    sitePort,
    environment,
    stop() {
      if (server.exitCode === null) server.kill("SIGTERM");
      spawnSync("pkill", ["-f", `convex-local-backend.*${project}`], { stdio: "ignore" });
    },
  };
}

function identityArgs(identity) {
  return identity ? ["--identity", JSON.stringify(identity)] : [];
}

function executors(project, backend, receiver) {
  const convexRun = async (fn, args, identity) => {
    const result = await capture(backend.bin, ["run", ...identityArgs(identity), fn, JSON.stringify(args ?? {})], { cwd: project, env: backend.environment, timeout: 120_000 });
    return { exitCode: result.code, text: result.output, json: convexRunJson(result.output, result.code) };
  };
  const commands = {
    seed: () => capture("npm", ["run", "seed"], { cwd: project, env: backend.environment, timeout: 120_000 }),
    // The project's own `npm run load:test`, so the spec runs the shipped command.
    "load-test": () => capture("npm", ["run", "load:test"], {
      cwd: project,
      env: { BASE_URL: `http://host.docker.internal:${backend.sitePort}`, REQUEST_RATE: "5", DURATION: "5s" },
      timeout: 300_000,
    }),
    "synthetic-check": () => capture("node", ["scripts/synthetic-check.mjs"], { cwd: project, env: { CONVEX_SITE_URL: backend.site }, timeout: 60_000 }),
    "synthetic-check-down": () => capture("node", ["scripts/synthetic-check.mjs"], { cwd: project, env: { CONVEX_SITE_URL: "http://127.0.0.1:9", SYNTHETIC_BUDGET_MS: "200" }, timeout: 60_000 }),
  };
  return {
    "convex-run": (probe) => convexRun(probe.function, probe.args, probe.identity),
    async "convex-subscribe"(probe) {
      const watcher = spawn(backend.bin, ["run", "--watch", ...identityArgs(probe.identity), probe.function, JSON.stringify(probe.args ?? {})], {
        cwd: project,
        env: { ...process.env, ...backend.environment },
        stdio: ["ignore", "pipe", "pipe"],
      });
      let text = "";
      watcher.stdout.on("data", (chunk) => { text += chunk; });
      watcher.stderr.on("data", (chunk) => { text += chunk; });
      try {
        for (let attempt = 0; attempt < 40 && !text.includes("{"); attempt += 1) await sleep(250);
        const before = text.length;
        await convexRun(probe.trigger.function, probe.trigger.args, probe.trigger.identity);
        const wanted = probe.expect?.contains ?? [];
        for (let attempt = 0; attempt < 40; attempt += 1) {
          if (wanted.every((item) => text.slice(before).includes(item))) break;
          await sleep(250);
        }
        return { text: text.slice(before) };
      } finally {
        watcher.kill("SIGTERM");
      }
    },
    async http(probe) {
      const url = /^https?:\/\//.test(probe.path) ? probe.path : `${backend.site}${probe.path}`;
      const raw = typeof probe.json === "string";
      const response = await fetch(url, {
        method: probe.method ?? "GET",
        headers: { ...(raw || probe.json === undefined ? {} : { "content-type": "application/json" }), ...(probe.headers ?? {}) },
        body: probe.json === undefined ? undefined : raw ? probe.json : JSON.stringify(probe.json),
      });
      const text = await response.text();
      let json;
      try {
        json = JSON.parse(text);
      } catch {
        json = undefined;
      }
      return { status: response.status, headers: Object.fromEntries(response.headers), text, json };
    },
    async file(probe) {
      const file = path.join(project, ...probe.file.split("/"));
      const exists = existsSync(file);
      if (probe.exists === false) return { text: exists ? "exists" : "", exitCode: exists ? 1 : 0 };
      if (!exists) throw new Error(`${probe.file} does not exist`);
      const text = readFileSync(file, "utf8");
      const missing = (probe.contains ?? []).find((item) => !text.includes(item));
      if (missing) throw new Error(`${probe.file} does not contain ${JSON.stringify(missing)}`);
      return { text };
    },
    "service-log": async (probe) => {
      if (probe.service !== "receiver") throw new Error(`no service ${probe.service} in the Convex harness`);
      for (let attempt = 0; attempt < 20; attempt += 1) {
        const text = receiver.lines.join("\n");
        if ((probe.expect?.contains ?? []).every((item) => text.includes(item))) return { text };
        await sleep(250);
      }
      return { text: receiver.lines.join("\n") };
    },
    async command(probe) {
      const run = commands[probe.command];
      if (!run) throw new Error(`no command ${probe.command} in the Convex harness`);
      const result = await run();
      return { exitCode: result.code, text: result.output };
    },
  };
}

/** Runs the Convex specs of `capabilities` against `project` (installed). Returns the engine's SpecResults. */
export async function runConvexSpecs(project, capabilities, { onProbe } = {}) {
  const { runSpec, expandDeep } = engine();
  const wanted = new Set(capabilities);
  const specs = convexSpecs().filter((spec) => wanted.has(spec.capability));
  const receiver = await startReceiver();
  const nonce = randomBytes(4).toString("hex");
  const scope = { nonce, project: { name: path.basename(project), root: project }, services: { receiver: { host: receiver.host, port: receiver.port, url: receiver.url } } };
  const env = {};
  for (const spec of specs) Object.assign(env, expandDeep(spec.env, { ...scope, stack: "convex", saved: {}, values: spec.values }));
  let backend;
  const results = [];
  try {
    backend = await startLocalBackend(project, env);
    const run = executors(project, backend, receiver);
    for (const spec of specs) {
      log(`\n--- convex spec: ${spec.capability}`);
      const result = await runSpec(spec, { stack: "convex", executors: run, scope, onProbe });
      for (const probe of result.probes) log(`  ${probe.status === "passed" ? "ok" : probe.status.toUpperCase()} ${probe.id}${probe.detail ? `: ${probe.detail.slice(0, 600)}` : ""}`);
      results.push(result);
    }
  } finally {
    backend?.stop();
    await receiver.close();
  }
  return results;
}

async function main() {
  const [project, ...named] = process.argv.slice(2);
  if (!project) {
    process.stderr.write("Usage: node scripts/runtime/capabilities/platforms/convex.mjs <project> [capability ...]\n");
    process.exit(2);
  }
  const root = path.resolve(project);
  const config = JSON.parse(readFileSync(path.join(root, "praxis.config.json"), "utf8"));
  const capabilities = named.length ? named : config.backend?.capabilities?.resolved ?? [];
  const results = await runConvexSpecs(root, capabilities);
  log("\n| Capability | Spec | Probes |\n| --- | --- | --- |");
  for (const result of results) {
    const count = (status) => result.probes.filter((probe) => probe.status === status).length;
    log(`| ${result.capability} | ${result.status} | ${count("passed")} passed, ${count("failed")} failed |`);
  }
  if (results.some((result) => result.status !== "passed")) process.exitCode = 1;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
