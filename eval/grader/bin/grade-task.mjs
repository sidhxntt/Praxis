#!/usr/bin/env node
// Grades one run's correctness: start the application the way the launch
// descriptor says, run the task's hidden tests against it over HTTP, stop
// everything.
//
// Usage:
//   node bin/grade-task.mjs --repo <dir> --launch <launch.json> --test <file> [--test <file>...]
//                           [--port <n>] [--prefix <name>] [--work <dir>] [--env KEY=VALUE]
//                           [--transcript <file>] [--numstat <file>] [--security]
//                           [--metrics <metrics.json>] [--out <results.json>]
//
// With --transcript, --numstat or --security it also writes the metrics of
// spec 12.3 that need no running application: cost from the transcript,
// reviewability from the diff, layering findings from the source under a
// neutral rule set, and the scanners' findings.
//
// Exit code: 0 when the grading ran (whatever the verdict), 1 when it could not.

import { mkdtempSync, readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { runHiddenTests } from "../src/task/correctness.mjs";
import { startApplication, tidy } from "../src/task/launch.mjs";
import { sourceFiles } from "../src/lib/files.mjs";
import { costOf } from "../src/metrics/cost.mjs";
import { driftOf } from "../src/metrics/drift.mjs";
import { reviewabilityOf } from "../src/metrics/reviewability.mjs";
import { securityOf } from "../src/metrics/security.mjs";

const { values } = parseArgs({
  options: {
    repo: { type: "string" },
    launch: { type: "string" },
    test: { type: "string", multiple: true, default: [] },
    "tests-cwd": { type: "string" },
    port: { type: "string" },
    prefix: { type: "string" },
    work: { type: "string" },
    env: { type: "string", multiple: true, default: [] },
    out: { type: "string" },
    transcript: { type: "string" },
    numstat: { type: "string" },
    security: { type: "boolean", default: false },
    metrics: { type: "string" },
    help: { type: "boolean", short: "h", default: false },
  },
});

if (values.help || !values.repo || !values.launch) {
  process.stdout.write(readFileSync(new URL(import.meta.url), "utf8").split("\n").slice(1, 13).map((line) => line.replace(/^\/\/ ?/, "")).join("\n") + "\n");
  process.exit(values.help ? 0 : 1);
}

const repo = resolve(values.repo);
const launch = JSON.parse(readFileSync(resolve(values.launch), "utf8"));
const port = Number(values.port ?? 41790);
const prefix = (values.prefix ?? "p7eval").toLowerCase().replace(/[^a-z0-9_.-]/g, "-");
const work = values.work ? resolve(values.work) : mkdtempSync(join(tmpdir(), `${prefix}-`));
const env = Object.fromEntries(values.env.map((pair) => {
  const index = pair.indexOf("=");
  return [pair.slice(0, index), pair.slice(index + 1)];
}));

const files = values.test.flatMap((entry) => {
  const path = resolve(entry);
  if (statSync(path).isDirectory()) return readdirSync(path).filter((name) => name.endsWith(".test.mjs")).sort().map((name) => join(path, name));
  return [path];
});

const log = (message) => process.stderr.write(`[grade-task] ${message}\n`);

await tidy(prefix);
const started = await startApplication({ repo, launch, port, prefix, workDir: work, env, log });
let correctness = { ok: false, reason: started.reason ?? "the application did not start", tests: [], passed: 0, failed: 0 };
if (started.ok) {
  log(`running ${files.length} hidden test file(s) against ${started.baseUrl}`);
  correctness = await runHiddenTests({ files, baseUrl: started.baseUrl, cwd: repo, env });
}
await started.stop();

const result = {
  startedAt: new Date().toISOString(),
  repo,
  port,
  launch: { steps: started.steps, ok: started.ok, reason: started.reason ?? null, logTail: started.logFile ? readFileSync(started.logFile, "utf8").split("\n").slice(-40).join("\n") : "" },
  correctness,
  // An application that never ran because the grader's own services did not
  // start is "not run": the preregistration says such runs are reported with
  // their reason, not counted as failures.
  verdict: correctness.ok ? "pass" : started.reason?.startsWith("infrastructure:") ? "not-run" : "fail",
};

const metrics = {
  measuredAt: new Date().toISOString(),
  cost: values.transcript ? costOf(readFileSync(resolve(values.transcript), "utf8")) : null,
  reviewability: values.numstat ? reviewabilityOf({ numstat: readFileSync(resolve(values.numstat), "utf8") }) : null,
  drift: driftOf(await sourceFiles(repo)),
  security: values.security ? await securityOf(repo, { log }) : null,
};
if (values.metrics) writeFileSync(resolve(values.metrics), `${JSON.stringify(metrics, null, 2)}\n`);

const json = `${JSON.stringify({ ...result, metrics: { drift: { byRule: metrics.drift.byRule, findings: metrics.drift.findings.length } } }, null, 2)}\n`;
if (values.out) writeFileSync(resolve(values.out), json);
else process.stdout.write(json);
log(`${result.verdict}: ${correctness.passed} passed, ${correctness.failed} failed${correctness.reason ? ` (${correctness.reason})` : ""}`);
