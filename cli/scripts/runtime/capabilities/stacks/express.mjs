// Express's side of the capability specs: the program probes and project
// commands the specs name, for a generated Express backend.
//
// Express follows the shared conventions (spec 5.5), so most of its specs are
// HTTP probes. Where HTTP cannot reach a behaviour, a program probe is a small
// TypeScript program written to praxisprobe/<name>.ts inside the generated
// backend. It imports the project's own src/ modules, runs with the project's
// tsx (`node --import tsx`) and prints one line `PRAXIS_PROBE <json>`; the spec
// says what that JSON must hold.

import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { capture, run } from "../../lib.mjs";
import { MARKER, probeOutput } from "../protocol.mjs";

const prelude = `// Written by Praxis runtime verification; not part of the generated project.
import { existsSync } from "node:fs";

if (existsSync(".env")) process.loadEnvFile(".env");

function report(value: unknown): void {
  console.log(${JSON.stringify(MARKER)} + JSON.stringify(value));
}
`;

/** name -> the program's source. */
export const EXPRESS_PROGRAMS = {
  // The project's own app (src/app.ts) and Sentry adapter (src/platform/sentry.ts), with a
  // handler that fails, called with a bearer token and a session cookie.
  "sentry-error": () => `${prelude}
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

/** Writes the programs the specs name into the generated backend; returns name -> file. */
export async function writeExpressPrograms(project, names) {
  const wanted = [...new Set(names)].filter((name) => EXPRESS_PROGRAMS[name]);
  const directory = path.join(project, "praxisprobe");
  if (wanted.length) await mkdir(directory, { recursive: true });
  const files = {};
  for (const name of wanted) {
    files[name] = path.join(directory, `${name}.ts`);
    await writeFile(files[name], EXPRESS_PROGRAMS[name]());
  }
  return files;
}

/**
 * The Express adapter for one running project: { programs, prepare(names), program(name, env), command(name, env) }.
 * `env` is the environment the API runs with; the programs also read the backend's .env, as the API does.
 */
export function expressAdapter({ project, env }) {
  let files = {};
  return {
    stack: "express",
    programs: Object.keys(EXPRESS_PROGRAMS),
    commands: ["seed"],
    async prepare(names) {
      files = await writeExpressPrograms(project, names);
    },
    async program(name, extra) {
      const file = files[name];
      if (!file) throw new Error(`no Express program "${name}" was written`);
      const output = await run(process.execPath, ["--import", "tsx", path.relative(project, file)], { cwd: project, env: { ...env, ...extra }, quiet: true, timeout: 180_000 });
      return { json: probeOutput(output), text: output };
    },
    async command(name, extra) {
      const result = await capture("npm", ["run", name], { cwd: project, env: { ...env, ...extra }, timeout: 300_000 });
      return { exitCode: result.code, text: result.output };
    },
  };
}
