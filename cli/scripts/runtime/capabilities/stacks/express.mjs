// Express's side of the capability specs. Express follows the shared
// conventions (spec 5.5), so most of its specs are HTTP probes. Where HTTP
// cannot reach a behaviour, a program probe is a small TypeScript file written
// to praxisprobe/<name>.ts inside the generated project (as Gin's are Go
// programs in praxisprobe/<name>/main.go). It imports the project's own
// src/config and src/platform modules, reads the API's environment (and .env),
// and prints one line `PRAXIS_PROBE <json>`. It runs with tsx's ES module hook
// only: @platformatic/kafka requires its own ES modules, which tsx's CommonJS
// hook would load a second time.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { capture, run } from "../../lib.mjs";
import { MARKER, probeOutput } from "../protocol.mjs";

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

const program = (imports, body) => `${prelude}${imports}\n\ntry {\n${body}\n} catch (error) {\n  console.error("probe failed:", error);\n  process.exit(1);\n}\nprocess.exit(0);\n`;

export const EXPRESS_PROGRAMS = {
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
    async prepare(names) {
      written = new Set(await writeExpressPrograms(project, names));
    },
    async program(name, extra) {
      if (!written.has(name)) throw new Error(`no Express program "${name}" was written`);
      const output = await run(process.execPath, ["--import", "tsx/esm", path.join("praxisprobe", `${name}.ts`)], {
        cwd: project, env: { ...env, ...extra }, quiet: true, timeout: 180_000,
      });
      return { json: probeOutput(output), text: output };
    },
    async command(name, extra) {
      const result = await capture("npm", ["run", name], { cwd: project, env: { ...env, ...extra }, timeout: 300_000 });
      return { exitCode: result.code, text: result.output };
    },
  };
}
