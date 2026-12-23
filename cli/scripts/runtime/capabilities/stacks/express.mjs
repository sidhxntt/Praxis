// Express's side of the capability specs. Express follows the shared
// conventions (spec 5.5), so most of its specs are HTTP probes. Where HTTP
// cannot reach a behaviour (a job the worker runs, a schedule the scheduler
// registered, an object stored), a program probe is a small TypeScript file in
// EXPRESS_PROGRAMS, written to praxisprobe/<name>.ts inside the generated
// project (as Gin's are Go programs in praxisprobe/<name>/main.go). It imports
// the project's own src/ code, loads the project's .env (variables the harness
// sets win) and prints one line `PRAXIS_PROBE <json>`. It runs with tsx's ES
// module hook only: @platformatic/kafka requires its own ES modules, which
// tsx's CommonJS hook would load a second time. A name with no program here
// falls back to the project's own `praxis:probe` npm script. Most Express
// specs are HTTP probes; `sentry-error` runs the project's own app with a
// failing handler against the fake Sentry receiver.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { capture, run } from "../../lib.mjs";
import { MARKER, probeOutput } from "../protocol.mjs";

/** Loads .env without overriding what the harness set, then the project's configuration. */
const PRELUDE = `import { existsSync } from "node:fs";
import { loadConfig } from "../src/config/index.js";
import { createLogger } from "../src/platform/logger.js";

if (existsSync(".env")) process.loadEnvFile(".env");
const config = loadConfig(process.env);
const logger = createLogger({ level: "warn", service: "praxis-probe" });
const nonce = process.env.PRAXIS_PROBE_NONCE ?? "probe";
const report = (value: unknown) => console.log(\`PRAXIS_PROBE \${JSON.stringify(value)}\`);
`;

/** Waits until a job has completed or failed, through the project's queue adapter. */
const SETTLE = `
async function settle(queue: { inspect(id: string): Promise<{ state: string; attemptsMade: number; failedReason?: string } | undefined> }, id: string) {
  for (let attempt = 0; attempt < 120; attempt += 1) {
    const info = await queue.inspect(id);
    if (info && (info.state === "completed" || info.state === "failed")) return info;
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  throw new Error(\`job \${id} was not finished within 60s: is the worker running?\`);
}
`;

const prelude = `// Written by Praxis runtime verification; not part of the generated project.
import { existsSync } from "node:fs";
import { loadConfig } from "../src/config/index.js";
import { createLogger } from "../src/platform/logger.js";

if (existsSync(".env")) process.loadEnvFile(".env");
const logger = createLogger({ level: "warn", service: "praxis-probe" });
const nonce = process.env.PRAXIS_PROBE_NONCE ?? "probe";

function report(value: unknown): void {
  console.log("${MARKER}" + JSON.stringify(value));
}
`;

/** Loads .env only: a program that builds the project's configuration itself. */
const barePrelude = `// Written by Praxis runtime verification; not part of the generated project.
import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");

function report(value: unknown): void {
  console.log(${JSON.stringify(MARKER)} + JSON.stringify(value));
}
`;

const program = (imports, body) => `${prelude}${imports}\n\ntry {\n${body}\n} catch (error) {\n  console.error("probe failed:", error);\n  process.exit(1);\n}\nprocess.exit(0);\n`;

export const EXPRESS_PROGRAMS = {
  // A valid example job is processed by the running worker; an invalid one fails at once, without retries.
  "background-jobs": `${PRELUDE}import { createJobQueue } from "../src/platform/queue.js";
${SETTLE}
const queue = createJobQueue(config.jobs, config.redis, logger);
await queue.start!();
try {
  const processed = await queue.enqueue("example.process", { resourceId: \`runtime-probe-\${nonce}\` });
  const archived = await queue.enqueue("example.process", { notAResource: nonce });
  const done = await settle(queue, processed);
  if (done.state !== "completed") throw new Error(\`example.process \${processed} ended \${done.state}: \${done.failedReason ?? ""}\`);
  const refused = await settle(queue, archived);
  if (refused.state !== "failed" || refused.attemptsMade !== 1) {
    throw new Error(\`the invalid job \${archived} ended \${refused.state} after \${refused.attemptsMade} attempts; expected failed after 1\`);
  }
  report({ processed, archived });
} finally {
  await queue.stop!();
}
`,
  // The running scheduler registered the example schedule (every five minutes) in Redis.
  "scheduled-jobs": `${PRELUDE}import { listSchedules } from "../src/platform/scheduler.js";

let entry;
for (let attempt = 0; attempt < 60 && !entry; attempt += 1) {
  entry = (await listSchedules(config.jobs, config.redis, logger)).find((schedule) => schedule.name === "example.tick");
  if (!entry) await new Promise((resolve) => setTimeout(resolve, 500));
}
if (!entry) throw new Error("the scheduler has not registered example.tick: is it running?");
report({ entry: entry.name, seconds: entry.everyMs === undefined ? null : entry.everyMs / 1000, cron: entry.cron ?? null });
`,
  // An email queued through the notifications module is sent by the running worker.
  "email-tasks": `${PRELUDE}import { createJobQueue } from "../src/platform/queue.js";
import { queueEmail } from "../src/modules/notifications/index.js";
${SETTLE}
const queue = createJobQueue(config.jobs, config.redis, logger);
await queue.start!();
try {
  const id = await queueEmail(queue, {
    to: process.env.PRAXIS_PROBE_RECIPIENT ?? \`probe-\${nonce}@example.com\`,
    subject: process.env.PRAXIS_PROBE_SUBJECT ?? \`Praxis runtime probe \${nonce}\`,
    text: "Sent by the Praxis runtime harness through the worker.",
  });
  const done = await settle(queue, id);
  if (done.state !== "completed") throw new Error(\`notifications.sendEmail \${id} ended \${done.state}: \${done.failedReason ?? ""}\`);
  report({ queued: id, state: done.state });
} finally {
  await queue.stop!();
}
`,

  // Put, get back through the adapter and through a presigned (SigV4) URL, delete.
  "object-storage": program('import { createStorage } from "../src/platform/storage.js";', `
  const storage = createStorage(loadConfig(process.env).storage, logger);
  await storage.start!();
  const key = \`runtime-probe/\${nonce}.txt\`;
  const body = \`praxis runtime probe \${nonce}\`;
  await storage.put(key, body, { contentType: "text/plain" });
  const read = Buffer.from((await storage.get(key)) ?? new Uint8Array()).toString("utf8");
  if (read !== body) throw new Error(\`get \${key} returned \${JSON.stringify(read)}\`);
  const presigned = await fetch(await storage.presignGet(key, { expiresInSeconds: 60 }));
  const viaUrl = await presigned.text();
  if (presigned.status !== 200 || viaUrl !== body) throw new Error(\`the presigned URL answered \${presigned.status}: \${viaUrl.slice(0, 200)}\`);
  await storage.delete(key);
  if ((await storage.get(key)) !== undefined) throw new Error(\`\${key} still exists after delete\`);
  await storage.stop!();
  report({ bucket: storage.bucket, key, bytes: Buffer.byteLength(read), presigned: true });`),

  search: program('import { createSearch } from "../src/platform/search.js";', `
  const search = createSearch(loadConfig(process.env).search, logger);
  await search.start!();
  const index = "praxis-runtime-probe";
  await search.index(index, nonce, { title: nonce }, { refresh: true });
  const hits = await search.search<{ title: string }>(index, { match: { title: nonce } });
  if (hits[0]?.id !== nonce) throw new Error(\`search for \${nonce} returned \${JSON.stringify(hits)}\`);
  await search.remove(index, nonce);
  await search.stop!();
  report({ index, hits: hits.length });`),

  // Published through the project's adapter and consumed back in a fresh consumer group.
  kafka: program('import { createEvents } from "../src/platform/events.js";', `
  const events = createEvents(loadConfig(process.env).kafka, logger);
  await events.start!();
  await events.publish(nonce, { probe: nonce });
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 90_000);
  let seen = 0;
  let found = false;
  await events.consume(async (event) => {
    seen += 1;
    if ((event.value as { probe?: string } | undefined)?.probe === nonce) {
      found = true;
      controller.abort();
    }
  }, { signal: controller.signal });
  clearTimeout(timer);
  await events.stop!();
  if (!found) throw new Error(\`the published event was not consumed (\${seen} other records)\`);
  report({ key: nonce, recordsBefore: seen - 1 });`),

  "feature-flags": program('import { parseFeatureFlags } from "../src/config/flags.js";\nimport { createFlags } from "../src/platform/flags.js";', `
  let refused = false;
  try {
    parseFeatureFlags("not-a-flag", (key, detail) => { throw new Error(\`\${key} \${detail}\`); });
  } catch {
    refused = true;
  }
  if (!refused) throw new Error("FEATURE_FLAGS=not-a-flag was accepted");
  process.env.FEATURE_FLAGS = "runtime-probe-on=true, runtime-probe-off=false";
  const flags = createFlags(loadConfig(process.env).flags, logger, "praxis-probe");
  await flags.start!();
  const on = await flags.enabled("runtime-probe-on", false, "probe-user");
  const off = await flags.enabled("runtime-probe-off", true, "probe-user");
  // An unknown flag falls back to the caller's default.
  const unknownFallback = await flags.enabled("runtime-probe-unknown", true, "probe-user");
  await flags.stop!();
  if (!on || off || !unknownFallback) throw new Error(\`flags evaluated to on=\${on} off=\${off} unknown=\${unknownFallback}\`);
  report({ on, off, unknownFallback });`),

  // The project's own app (src/app.ts) and Sentry adapter (src/platform/sentry.ts), with a
  // handler that fails, called with a bearer token and a session cookie.
  "sentry-error": `${barePrelude}
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import type { RequestHandler } from "express";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config/index.js";
import { createRuntimeState } from "../src/http/health.js";
import { createLogger } from "../src/platform/logger.js";
import { createSentry } from "../src/platform/sentry.js";

const config = loadConfig(process.env);
const logger = createLogger({ level: "silent", service: "praxis-probe" });
const sentry = createSentry(config.sentry, logger);
await sentry.start!();
const message = process.env.PRAXIS_PROBE_MESSAGE ?? "praxis sentry probe";
const secret = process.env.PRAXIS_PROBE_SECRET ?? "praxis-secret";
const failing: RequestHandler = (request, _response, next) => {
  if (request.path === "/api/v1/praxis-probe/fail") throw new Error(message);
  next();
};
// Nothing below touches the database: the failing handler answers before any module route.
const app = createApp({
  config,
  logger,
  health: { state: Object.assign(createRuntimeState(), { started: true }), checks: [] },
  idempotency: {} as never,
  middleware: [failing],
  api: { config, logger, db: {} as never, locks: {} as never },
});
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
const { port } = server.address() as AddressInfo;
const response = await fetch(\`http://127.0.0.1:\${port}/api/v1/praxis-probe/fail\`, {
  headers: { Authorization: \`Bearer \${secret}\`, Cookie: \`session=\${secret}\` },
});
await response.text();
server.close();
if (!(await sentry.flush(10_000))) throw new Error("Sentry did not send the event within 10 seconds");
await sentry.stop!();
report({ status: response.status });
`,
};

/** Writes the programs the specs name into praxisprobe/; returns the ones written. */
export async function writeExpressPrograms(project, names) {
  const wanted = [...new Set(names)].filter((name) => EXPRESS_PROGRAMS[name]);
  if (!wanted.length) return [];
  await mkdir(path.join(project, "praxisprobe"), { recursive: true });
  for (const name of wanted) await writeFile(path.join(project, "praxisprobe", `${name}.ts`), EXPRESS_PROGRAMS[name]);
  return wanted;
}

/**
 * The Express adapter for one running project: { programs, prepare(names), program(name, env), command(name, env) }.
 * `env` is added to the environment the programs run with (the project's .env fills the rest).
 */
export function expressAdapter({ project, env }) {
  let written = new Set();
  return {
    stack: "express",
    programs: Object.keys(EXPRESS_PROGRAMS),
    commands: ["seed"],
    async prepare(names = []) {
      written = new Set(await writeExpressPrograms(project, names));
    },
    async program(name, extra) {
      const options = { cwd: project, env: { ...env, ...extra }, quiet: true, timeout: 180_000 };
      let output;
      if (name in EXPRESS_PROGRAMS) {
        if (!written.has(name)) throw new Error(`no Express program "${name}" was written`);
        output = await run(process.execPath, ["--import", "tsx/esm", path.join("praxisprobe", `${name}.ts`)], options);
      } else {
        output = await run("npm", ["run", "--silent", "praxis:probe", "--", name], options);
      }
      return { json: probeOutput(output), text: output };
    },
    async command(name, extra) {
      const result = await capture("npm", ["run", name], { cwd: project, env: { ...env, ...extra }, timeout: 300_000 });
      return { exitCode: result.code, text: result.output };
    },
  };
}
