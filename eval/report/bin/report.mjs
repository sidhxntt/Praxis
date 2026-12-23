#!/usr/bin/env node
// Aggregates a folder of runs into report.md and results.json.
//
// Usage:
//   node report/bin/report.mjs --runs <dir> [--out <dir>] [--title "<title>"] [--note "<line>"]
//
// The runs folder is what the runner wrote: one folder per run, each with
// run.json and, when it was graded, grading.json and metrics.json.

import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";
import { aggregate, readRuns } from "../src/aggregate.mjs";
import { renderReport } from "../src/render.mjs";

const { values } = parseArgs({
  options: {
    runs: { type: "string" },
    out: { type: "string" },
    title: { type: "string" },
    note: { type: "string" },
    help: { type: "boolean", short: "h", default: false },
  },
});

if (values.help || !values.runs) {
  process.stdout.write("node report/bin/report.mjs --runs <dir> [--out <dir>] [--title \"<title>\"] [--note \"<line>\"]\n");
  process.exit(values.help ? 0 : 2);
}

const runs = readRuns(resolve(values.runs));
if (runs.length === 0) {
  process.stderr.write(`no runs in ${resolve(values.runs)}\n`);
  process.exit(1);
}

const summary = aggregate(runs);
const markdown = renderReport(summary, { title: values.title, note: values.note });
const out = resolve(values.out ?? values.runs);
mkdirSync(out, { recursive: true });
writeFileSync(join(out, "report.md"), markdown);
writeFileSync(join(out, "results.json"), `${JSON.stringify({ generatedAt: new Date().toISOString(), ...summary, runs: runs.map((run) => ({ folder: run.folder, record: run.record, verdict: run.grading?.verdict ?? null })) }, null, 2)}\n`);
process.stdout.write(`${join(out, "report.md")}\n${join(out, "results.json")}\n`);
