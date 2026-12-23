#!/usr/bin/env node
// Usage:
//   node bin/grade.mjs --project <dir> --adapter <adapter.json> [--out <results.json>]
//                      [--port <host port>] [--skip-ci] [--keep-images] [--keep-work]
//   node bin/grade.mjs --table <results.json>...     Markdown table of several results
//
// Exit code: 0 when the grader ran (whatever the verdicts), 1 when it could not run.

import { writeFileSync, readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { loadAdapter } from "../src/adapter.mjs";
import { grade } from "../src/run.mjs";
import { renderTable } from "../src/report.mjs";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    project: { type: "string" },
    adapter: { type: "string" },
    out: { type: "string" },
    port: { type: "string" },
    "skip-ci": { type: "boolean", default: false },
    "keep-images": { type: "boolean", default: false },
    "keep-work": { type: "boolean", default: false },
    table: { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
});

if (values.help) {
  process.stdout.write(readFileSync(new URL(import.meta.url), "utf8").split("\n").slice(1, 8).map((line) => line.replace(/^\/\/ ?/, "")).join("\n") + "\n");
  process.exit(0);
}

if (values.table) {
  const results = positionals.map((file) => JSON.parse(readFileSync(file, "utf8")));
  process.stdout.write(renderTable(results));
  process.exit(0);
}

if (!values.project || !values.adapter) {
  process.stderr.write("--project and --adapter are required (see --help)\n");
  process.exit(1);
}

try {
  const adapter = loadAdapter(values.adapter);
  const result = await grade({
    project: values.project,
    adapter,
    appPort: values.port ? Number(values.port) : undefined,
    skipCi: values["skip-ci"],
    keepImages: values["keep-images"],
    keepWork: values["keep-work"],
    log: (message) => process.stderr.write(`[${adapter.name}] ${message}\n`),
  });
  const json = `${JSON.stringify(result, null, 2)}\n`;
  if (values.out) writeFileSync(values.out, json);
  else process.stdout.write(json);
  for (const check of result.checks) process.stderr.write(`${String(check.n).padStart(2)}. ${check.status.padEnd(14)} ${check.title}: ${check.summary}\n`);
} catch (error) {
  process.stderr.write(`grader failed: ${error?.stack ?? error}\n`);
  process.exit(1);
}
