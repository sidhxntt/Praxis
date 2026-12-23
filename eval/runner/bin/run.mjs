#!/usr/bin/env node
// One evaluation run.
//
// Usage:
//   node runner/bin/run.mjs --task <id> --arm a|b|c|d [options]
//
// Options:
//   --repeat <n>              which repeat this is (default 1)
//   --praxis-version <v>      2.0 (the repository's build) or 1.4.6 (from npm), arms C and D
//   --praxis-cli <path>       the 2.0 CLI to generate with (default cli/dist/index.js)
//   --model <id>              the pinned model id; required for an agent run
//   --dry-run                 replay the stored solution instead of running an agent
//   --solution reference|broken   which stored solution --dry-run replays (default reference)
//   --sandbox docker|host     where the agent runs (host is allowed for --dry-run only)
//   --port <n>                host port for the graded application (default 41790)
//   --out <dir>               where the run folder is written (default eval/runs)
//   --skip-grade              collect the repository but do not grade it
//   --security                also run the security scanners (slow: large images)
//   --readiness               also run the ten production-readiness probes (builds an image)
//
// Nothing here calls a model API unless --model and credentials are both given
// and --dry-run is absent.

import { parseArgs } from "node:util";
import { readFileSync } from "node:fs";
import { runOnce } from "../src/run.mjs";

const { values } = parseArgs({
  options: {
    task: { type: "string" },
    arm: { type: "string" },
    repeat: { type: "string", default: "1" },
    "praxis-version": { type: "string", default: "2.0" },
    "praxis-cli": { type: "string" },
    model: { type: "string" },
    "dry-run": { type: "boolean", default: false },
    solution: { type: "string", default: "reference" },
    sandbox: { type: "string" },
    port: { type: "string" },
    out: { type: "string" },
    "skip-grade": { type: "boolean", default: false },
    security: { type: "boolean", default: false },
    readiness: { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
});

if (values.help || !values.task || !values.arm) {
  process.stdout.write(readFileSync(new URL(import.meta.url), "utf8").split("\n").slice(1, 23).map((line) => line.replace(/^\/\/ ?/, "")).join("\n") + "\n");
  process.exit(values.help ? 0 : 2);
}

try {
  const { runDir, record } = await runOnce({
    taskId: values.task,
    armId: values.arm,
    repeat: Number(values.repeat),
    praxisVersion: values["praxis-version"],
    praxisCli: values["praxis-cli"],
    model: values.model,
    dryRun: values["dry-run"],
    solution: values.solution,
    sandbox: values.sandbox,
    port: values.port ? Number(values.port) : undefined,
    outDir: values.out,
    grade: !values["skip-grade"],
    security: values.security,
    readiness: values.readiness,
    log: (message) => process.stderr.write(`[${values.task}/${values.arm}] ${message}\n`),
  });
  process.stdout.write(`${JSON.stringify({ runDir, mode: record.mode, verdict: record.verdict ?? null, diff: record.diff }, null, 2)}\n`);
} catch (error) {
  process.stderr.write(`run failed: ${error?.stack ?? error}\n`);
  process.exit(1);
}
