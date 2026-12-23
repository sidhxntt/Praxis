#!/usr/bin/env node

// Runs the language-neutral capability specs (specs/<capability>.json, spec
// section 7.2) against a generated project, for any stack, in Praxis's runtime
// harness. verify.mjs calls it after it has started the project; the spec
// engine itself (loading, references, patterns, the probe loop) is the one
// `praxiflow verify` uses, src/verify/capabilitySpecs.ts, loaded from dist/.
//
// Contexts:
//   host     the API, worker and scheduler run on the host against harness
//            services (services.mjs); every probe kind except compose ones
//   compose  the project's own docker-compose.yml, with the services the spec
//            names; http probes reach "<service>:<port>" on a published port
//   static   the generated files: content assertions and infra.mjs checks
//
//   node scripts/runtime/capabilities/runner.mjs --status [--stack express|django|gin]
//
// prints, per capability and stack, whether this build can generate it (else the
// PENDING reason from config/transition.ts) and how many probes its spec has there.

import { readdirSync, readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { capture, cliRoot, log, run } from "../lib.mjs";
import { runInfraCheck } from "../infra.mjs";
import { probeOutput } from "./protocol.mjs";
import { djangoAdapter } from "./stacks/django.mjs";
import { expressAdapter } from "./stacks/express.mjs";
import { ginAdapter } from "./stacks/gin.mjs";

const require = createRequire(import.meta.url);

export const SPECS_DIRECTORY = path.join(path.dirname(fileURLToPath(import.meta.url)), "specs");

/** The specs as plain data, in run order; planning needs no build. */
export const SPECS = readdirSync(SPECS_DIRECTORY)
  .filter((file) => file.endsWith(".json"))
  .map((file) => JSON.parse(readFileSync(path.join(SPECS_DIRECTORY, file), "utf8")))
  .sort((left, right) => (left.order ?? 50) - (right.order ?? 50) || left.capability.localeCompare(right.capability));

export const SPEC_BY_CAPABILITY = Object.fromEntries(SPECS.map((spec) => [spec.capability, spec]));

/** The harness services every server project needs, then the ones specs add, in a fixed order. */
const SERVICE_ORDER = ["postgres", "redis", "elasticsearch", "kafka", "smtp", "s3", "sentry"];

/** The specs of a set of capabilities in one context ("host", "compose", "static"), in run order. */
export function specsFor(capabilities, context) {
  const wanted = new Set(capabilities);
  return SPECS.filter((spec) => wanted.has(spec.capability) && (!context || spec.context === context));
}

/** The harness services a project with these capabilities needs (host context). */
export function specServices(capabilities) {
  const needed = new Set(["postgres"]);
  for (const spec of specsFor(capabilities, "host")) for (const service of spec.services) needed.add(service);
  return SERVICE_ORDER.filter((service) => needed.has(service));
}

/** The long-running processes ("worker", "scheduler") the host specs need. */
export function specProcesses(capabilities) {
  return [...new Set(specsFor(capabilities, "host").flatMap((spec) => spec.processes ?? []))];
}

/** The project's Compose services the compose specs need, beside the API. */
export function specComposeServices(capabilities) {
  return [...new Set(specsFor(capabilities, "compose").flatMap((spec) => spec.composeServices ?? []))];
}

/** "<service>:<port>" targets the compose specs call, so the harness can publish those ports. */
export function specComposeTargets(capabilities) {
  return [...new Set(specsFor(capabilities, "compose").flatMap((spec) => spec.probes)
    .map((probe) => probe.target).filter((target) => target && /^[a-z0-9-]+:\d+$/.test(target)))];
}

/**
 * Applies the compose specs' harness-only changes to a normalised Compose file:
 * composeOverrides (a verbose exporter, a smaller JVM heap) and a published
 * loopback port for every "<service>:<port>" a probe calls.
 */
export function composeForSpecs(compose, capabilities) {
  const copy = structuredClone(compose);
  for (const spec of specsFor(capabilities, "compose")) {
    for (const [service, override] of Object.entries(spec.composeOverrides ?? {})) {
      const target = copy.services?.[service];
      if (!target) continue;
      for (const [key, value] of Object.entries(override)) {
        target[key] = key === "environment" && target.environment && !Array.isArray(target.environment) ? { ...target.environment, ...value } : value;
      }
    }
  }
  for (const reference of specComposeTargets(capabilities)) {
    const [service, port] = reference.split(":");
    const target = copy.services?.[service];
    if (!target) continue;
    const ports = Array.isArray(target.ports) ? target.ports : [];
    if (!ports.some((item) => Number(typeof item === "object" ? item.target : String(item).split(":").at(-1)) === Number(port))) {
      target.ports = [...ports, { target: Number(port), host_ip: "127.0.0.1" }];
    }
  }
  return copy;
}

/** The spec engine shared with `praxiflow verify` (src/verify/capabilitySpecs.ts). */
export function loadEngine() {
  try {
    return require(path.join(cliRoot, "dist/verify/capabilitySpecs.js"));
  } catch {
    throw new Error("Build the CLI first: npm run build in cli/ (or npm run build:cli at the repository root).");
  }
}

/** Maps a 1.x Pro stack name to the spec stack. */
export function specStack(stack) {
  return { "go-gin": "gin", "python-django": "django", gin: "gin", django: "django", express: "express" }[stack] ?? stack;
}

/** The stack adapter for a running project. */
export function stackAdapter(stack, options) {
  if (stack === "gin") return ginAdapter(options);
  if (stack === "django") return djangoAdapter(options);
  if (stack === "express") return expressAdapter(options);
  throw new Error(`no capability-spec adapter for stack "${stack}"`);
}

// ---------------------------------------------------------------------------
// Executors

/** Opens a WebSocket and collects its messages. Rejects when the handshake is refused. */
export function openSocket(url, origin, { timeout = 15_000 } = {}) {
  return new Promise((resolve, reject) => {
    const socket = new WebSocket(url, { headers: { origin } });
    const messages = [];
    const waiters = new Set();
    let closed;
    const timer = setTimeout(() => {
      socket.close();
      reject(new Error(`${url} did not open within ${timeout / 1000}s`));
    }, timeout);
    const flush = () => {
      for (const waiter of waiters) waiter();
    };
    socket.addEventListener("message", (event) => {
      messages.push(String(event.data));
      flush();
    });
    socket.addEventListener("close", (event) => {
      closed = event;
      flush();
    });
    socket.addEventListener("error", () => {
      clearTimeout(timer);
      reject(new Error(`${url} refused the WebSocket handshake from ${origin}`));
    });
    socket.addEventListener("open", () => {
      clearTimeout(timer);
      resolve({
        messages,
        send: (text) => socket.send(text),
        close: () => socket.close(),
        /** Resolves with the first message matching the predicate. */
        next(predicate, within = 15_000) {
          return new Promise((done, fail) => {
            const check = () => {
              const found = messages.find(predicate);
              if (found !== undefined) {
                waiters.delete(check);
                clearTimeout(limit);
                done(found);
              } else if (closed) {
                waiters.delete(check);
                clearTimeout(limit);
                fail(new Error(`${url} closed (${closed.code} ${closed.reason}) before the message arrived`));
              }
            };
            const limit = setTimeout(() => {
              waiters.delete(check);
              fail(new Error(`no matching message on ${url} within ${within / 1000}s (got ${JSON.stringify(messages)})`));
            }, within);
            waiters.add(check);
            check();
          });
        },
      });
    });
  });
}

/** fetch() for the engine's HTTP executor: never throws, does not follow redirects unless asked. */
export async function specRequest(url, { method, headers, json, timeoutMs, followRedirects }) {
  try {
    const response = await fetch(url, {
      method,
      headers: json === undefined ? headers : { "content-type": "application/json", ...headers },
      body: json === undefined ? undefined : JSON.stringify(json),
      redirect: followRedirects ? "follow" : "manual",
      signal: AbortSignal.timeout(timeoutMs),
    });
    return { status: response.status, body: await response.text(), headers: Object.fromEntries(response.headers) };
  } catch (error) {
    return { status: 0, body: String(error?.cause ?? error) };
  }
}

function serviceUrl(services, reference) {
  const address = reference.split(".").reduce((value, key) => value?.[key], services);
  if (!address?.host) throw new Error(`no harness service "${reference}" is running`);
  return `http://${address.host}:${address.port}`;
}

/** Reads a file of the generated project and checks it as a `file` probe says. */
export async function fileOutcome(probe, { root, cloud }) {
  const file = path.join(root, probe.file);
  let text;
  try {
    text = await readFile(file, "utf8");
  } catch {
    if (probe.exists === false) return { json: { exists: false } };
    throw new Error(`${probe.file} does not exist`);
  }
  if (probe.exists === false) throw new Error(`${probe.file} exists, and must not`);
  const perCloud = probe.byCloud ? probe.byCloud[cloud] : undefined;
  if (probe.byCloud && !perCloud) throw new Error(`${probe.file}: the spec has no assertions for cloud "${cloud ?? "none"}"`);
  const contains = [...(probe.contains ?? []), ...(perCloud?.contains ?? [])];
  const matches = [...(probe.matches ?? []), ...(perCloud?.matches ?? [])];
  for (const needle of contains) if (!text.includes(needle)) throw new Error(`${probe.file} does not contain ${JSON.stringify(needle)}`);
  let first;
  for (const expression of matches) {
    const match = text.match(new RegExp(expression));
    if (!match) throw new Error(`${probe.file} does not match /${expression}/`);
    first ??= [...match];
  }
  return { text, json: { exists: true, match: first } };
}

/** Structured log lines (JSON objects) of a log file, newest last. */
export async function logLines(file) {
  const text = await readFile(file, "utf8").catch(() => "");
  const lines = [];
  for (const line of text.split("\n")) {
    const start = line.indexOf("{");
    if (start < 0) continue;
    try {
      const value = JSON.parse(line.slice(start));
      if (value && typeof value === "object") lines.push(value);
    } catch {
      // Not a structured line.
    }
  }
  return lines;
}

/**
 * The executors for a project running on the host.
 *   baseUrl    the API (http://127.0.0.1:<port>)
 *   adapter    the stack adapter (programs, commands)
 *   services   the harness services ({ addresses, control, containers })
 *   logs       { api: <file> }
 */
export function hostExecutors(engine, { baseUrl, adapter, services, logs, root, cloud, workDir }) {
  const addresses = services?.addresses ?? {};
  return {
    http: engine.httpExecutor((target) => {
      if (target === "api") return baseUrl;
      if (target.startsWith("service:")) return serviceUrl(addresses, target.slice("service:".length));
      throw new Error(`the host context has no target "${target}"`);
    }, specRequest),
    async program(probe, scope) {
      return adapter.program(probe.program, { PRAXIS_PROBE_NONCE: scope.nonce, ...probe.env });
    },
    async command(probe, scope) {
      return adapter.command(probe.command, { PRAXIS_PROBE_NONCE: scope.nonce, ...probe.env });
    },
    async websocket(probe) {
      const url = `${baseUrl.replace(/^http/, "ws")}${probe.path}`;
      if (probe.mode === "refused") {
        let socket;
        try {
          socket = await openSocket(url, probe.origin);
        } catch {
          return { json: { refused: true } };
        }
        socket.close();
        throw new Error(`${url} accepted a WebSocket from ${probe.origin}`);
      }
      const wanted = probe.expect?.contains ?? [];
      const sender = await openSocket(url, probe.origin);
      const receiver = await openSocket(url, probe.origin);
      // A handler may subscribe to its pub/sub channel just after the handshake; resend until it has.
      const resend = setInterval(() => sender.send(probe.send), 1_000);
      try {
        sender.send(probe.send);
        const message = await receiver.next((text) => wanted.every((needle) => text.includes(needle)), 20_000);
        return { text: message };
      } finally {
        clearInterval(resend);
        sender.close();
        receiver.close();
      }
    },
    async service(probe) {
      if (!services?.control) throw new Error("no harness services to control");
      await services.control(probe.service, probe.action);
      return {};
    },
    async log(probe) {
      const file = logs?.[probe.source ?? "api"];
      if (!file) throw new Error(`no log for "${probe.source ?? "api"}"`);
      const lines = await logLines(file);
      const found = lines.filter((line) => engine.matchPattern(line, probe.match) === undefined);
      if (found.length === 0) throw new Error(`no structured line in the ${probe.source ?? "api"} log matches ${JSON.stringify(probe.match)} (${lines.length} structured lines)`);
      if (probe.schema) {
        const schema = JSON.parse(await readFile(path.join(root, probe.schema), "utf8"));
        const problem = engine.checkSchema(found.at(-1), schema);
        if (problem) throw new Error(`the audit line does not satisfy ${probe.schema}: ${problem} (${JSON.stringify(found.at(-1))})`);
      }
      return { json: found.at(-1), text: JSON.stringify(found.at(-1)) };
    },
    async sql(probe) {
      const container = services?.containers?.postgres;
      const result = container
        ? await capture("docker", ["exec", container, "psql", "-U", "app", "-d", "app", "-tAc", probe.query], { timeout: 60_000 })
        : await capture("psql", [`postgresql://app:app@${addresses.postgres.host}:${addresses.postgres.port}/app`, "-tAc", probe.query], { timeout: 60_000 });
      if (result.code !== 0) throw new Error(`the query failed: ${result.output.trim()}`);
      return { text: result.output.trim() };
    },
    file: (probe) => fileOutcome(probe, { root, cloud }),
    async infra(probe) {
      await runInfraCheck(probe.check, { project: root, cloud, workDir });
      return {};
    },
  };
}

/**
 * The executors for a project running with its own Compose file.
 *   compose    the docker compose arguments (["compose", "-p", name, ...])
 *   published  (service, port) => "http://127.0.0.1:<port>"
 */
export function composeExecutors(engine, { compose, published, apiService = "api", apiPort, root, cloud, workDir }) {
  return {
    http: engine.httpExecutor(async (target) => {
      if (target === "api") return published(apiService, apiPort);
      const match = target.match(/^([a-z0-9-]+):(\d+)$/);
      if (!match) throw new Error(`the compose context has no target "${target}"`);
      return published(match[1], Number(match[2]));
    }, specRequest),
    async "service-log"(probe) {
      const result = await capture("docker", [...compose, "logs", "--no-color", probe.service], { timeout: 120_000 });
      return { text: result.output };
    },
    async "compose-run"(probe) {
      const environment = Object.entries(probe.environment ?? {}).flatMap(([key, value]) => ["-e", `${key}=${value}`]);
      const result = await capture("docker", [...compose, "run", "--rm", ...environment, probe.service], { timeout: 15 * 60_000 });
      // The tool's summary (k6's thresholds, Locust's statistics) is the evidence; keep it in the log.
      log(`docker compose run --rm ${probe.service} (exit ${result.code}), last lines:\n${result.output.split("\n").slice(-40).join("\n")}`);
      return { exitCode: result.code, text: result.output };
    },
    async service(probe) {
      await run("docker", [...compose, probe.action, probe.service], { quiet: true, timeout: 300_000 });
      return {};
    },
    // The project's own PostgreSQL service, with the local credentials its Compose file sets.
    async sql(probe) {
      const result = await capture("docker", [...compose, "exec", "-T", "postgres", "psql", "-U", "app", "-d", "app", "-tAc", probe.query], { timeout: 60_000 });
      if (result.code !== 0) throw new Error(`the query failed: ${result.output.trim()}`);
      return { text: result.output.trim() };
    },
    file: (probe) => fileOutcome(probe, { root, cloud }),
    async infra(probe) {
      await runInfraCheck(probe.check, { project: root, cloud, workDir });
      return {};
    },
  };
}

/** The executors for a static spec: the generated files and infra.mjs's checks. */
export function staticExecutors({ root, cloud, workDir }) {
  return {
    file: (probe) => fileOutcome(probe, { root, cloud }),
    async infra(probe) {
      await runInfraCheck(probe.check, { project: root, cloud, workDir });
      return {};
    },
  };
}

/**
 * Runs the specs for one stack. Each probe is recorded as a step of the target
 * (`checks.step`) so the harness's table and JSON show it; a pending probe is
 * logged. Returns one result per spec; throws after all specs ran when one failed.
 */
export async function runSpecs({ engine, specs, stack, executors, scope, checks, results }) {
  const failed = [];
  for (const spec of specs) {
    log(`\n--- capability ${spec.capability} on ${stack}: ${spec.title}`);
    const recorded = [];
    let result;
    try {
      result = await engine.runSpec(spec, {
        stack,
        executors,
        scope,
        onProbe: (probe) => {
          recorded.push(probe);
          const label = `${spec.capability}: ${probe.title}`;
          if (probe.status === "pending") log(`pending  ${label} (${probe.detail})`);
          else if (probe.status === "unsupported") log(`skipped  ${label} (${probe.detail})`);
          else log(`${probe.status === "passed" ? "passed " : "FAILED "} ${label}${probe.detail ? `\n         ${probe.detail}` : ""}`);
          if (checks && (probe.status === "passed" || probe.status === "failed")) {
            checks.result.steps.push({ name: `capability ${label}`, status: probe.status, seconds: Math.round(probe.durationMs / 1000), ...(probe.detail ? { error: probe.detail.slice(0, 4000) } : {}) });
          }
        },
      });
    } catch (error) {
      result = { capability: spec.capability, stack, status: "failed", probes: recorded, reason: String(error?.message ?? error) };
    }
    results?.push(result);
    if (result.status === "failed") failed.push(spec.capability);
  }
  if (failed.length) throw new Error(`capability specs failed on ${stack}: ${failed.join(", ")}`);
}

/** A nonce for one run: lower-case letters and digits, safe in emails, paths and queries. */
export function newNonce() {
  return `praxis${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

/** Re-exported for the stack adapters' callers. */
export { probeOutput };

// ---------------------------------------------------------------------------
// --status: what this build can generate, per capability and stack

function capabilityModule(capability) {
  if (capability === "jwt-auth") return "auth.jwt";
  if (capability === "social-auth") return "auth.social";
  if (capability === "fine-grained-auth") return "auth.fine-grained";
  if (capability === "kubernetes") return "infra.kubernetes";
  if (capability === "terraform") return "infra.terraform.shared";
  return `capability.${capability}`;
}

/**
 * { status: "available" | "pending", reason? } for a capability on a stack, from
 * config/transition.ts. A capability is generated only with what it implies
 * (synthetic-monitoring needs prometheus), so a pending implied one makes it pending.
 */
export function availability(capability, stack, transition) {
  const { resolveCapabilities } = require(path.join(cliRoot, "dist/config/capabilities.js"));
  for (const needed of [capability, ...resolveCapabilities([capability]).filter((item) => item !== capability)]) {
    try {
      const resolution = transition.resolveTemplate(capabilityModule(needed), stack, path.join(cliRoot, "templates"));
      if (resolution.kind === "skip") return { status: "pending", reason: resolution.reason };
    } catch (error) {
      if (error?.name === "NotAvailableYetError") return { status: "pending", reason: String(error.message) };
      throw error;
    }
  }
  return { status: "available" };
}

async function main() {
  const args = process.argv.slice(2);
  if (!args.includes("--status")) {
    process.stderr.write("Usage: node scripts/runtime/capabilities/runner.mjs --status [--stack express|django|gin]\nSpecs run through scripts/runtime/verify.mjs.\n");
    process.exit(2);
  }
  const at = args.indexOf("--stack");
  const stacks = at >= 0 ? [args[at + 1]] : ["express", "django", "gin"];
  const engine = loadEngine();
  engine.loadSpecs(SPECS_DIRECTORY);
  const transition = require(path.join(cliRoot, "dist/config/transition.js"));
  log("| Capability | Stack | This build | Probes there | Pending probes |\n| --- | --- | --- | --- | --- |");
  for (const spec of SPECS) {
    for (const stack of stacks) {
      const state = availability(spec.capability, stack, transition);
      const { run: probes, pending } = engine.probesForStack(spec, stack);
      log(`| ${spec.capability} | ${stack} | ${state.status === "available" ? "generates" : `pending: ${state.reason}`} | ${probes.length} | ${pending.length} |`);
    }
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
