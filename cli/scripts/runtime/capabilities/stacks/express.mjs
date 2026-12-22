// Express's side of the capability specs. Express follows the shared
// conventions (spec 5.5), so most of its specs are HTTP probes. Where HTTP
// cannot reach a behaviour (a job the worker runs, a schedule the scheduler
// registered), a program probe is a TypeScript file in EXPRESS_PROGRAMS: the
// harness writes it to praxisprobe/<name>.ts inside the generated project and
// runs it with the project's tsx, so it imports the project's own src/ code.
// It loads the project's .env (variables the harness sets win) and prints
// `PRAXIS_PROBE <json>`. A name with no program here falls back to the
// project's own `praxis:probe` npm script.

import { existsSync } from "node:fs";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { capture, run } from "../../lib.mjs";
import { probeOutput } from "../protocol.mjs";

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
};

/** The project's tsx: in the backend's node_modules, or the workspace root's in a full-stack project. */
function tsxOf(project) {
  for (const directory of [project, path.dirname(project)]) {
    const candidate = path.join(directory, "node_modules", ".bin", "tsx");
    if (existsSync(candidate)) return candidate;
  }
  return path.join(project, "node_modules", ".bin", "tsx");
}

export function expressAdapter({ project, env }) {
  return {
    stack: "express",
    programs: Object.keys(EXPRESS_PROGRAMS),
    commands: ["seed"],
    async prepare(programs = []) {
      const known = programs.filter((name) => name in EXPRESS_PROGRAMS);
      if (!known.length) return;
      await mkdir(path.join(project, "praxisprobe"), { recursive: true });
      for (const name of known) await writeFile(path.join(project, "praxisprobe", `${name}.ts`), EXPRESS_PROGRAMS[name]);
    },
    async program(name, extra) {
      const output = name in EXPRESS_PROGRAMS
        ? await run(tsxOf(project), [path.join("praxisprobe", `${name}.ts`)], { cwd: project, env: { ...env, ...extra }, quiet: true, timeout: 180_000 })
        : await run("npm", ["run", "--silent", "praxis:probe", "--", name], { cwd: project, env: { ...env, ...extra }, quiet: true, timeout: 180_000 });
      return { json: probeOutput(output), text: output };
    },
    async command(name, extra) {
      const result = await capture("npm", ["run", name], { cwd: project, env: { ...env, ...extra }, timeout: 300_000 });
      return { exitCode: result.code, text: result.output };
    },
  };
}
