// The metrics that are pure functions: cost from a transcript, reviewability
// from a diff, consistency between runs, and the neutral drift rule set.

import { test } from "node:test";
import assert from "node:assert/strict";
import { costOf, parseTranscript } from "../src/metrics/cost.mjs";
import { parseNumstat, reviewabilityOf } from "../src/metrics/reviewability.mjs";
import { consistencyOf, dependenciesOf, layoutOf, similarity } from "../src/metrics/consistency.mjs";
import { RULES, driftOf, featureOf, importsOf, resolveSpecifier } from "../src/metrics/drift.mjs";
import { parseTap } from "../src/task/correctness.mjs";
import { fillValues } from "../src/task/launch.mjs";

const transcript = [
  JSON.stringify({ type: "system", subtype: "init" }),
  JSON.stringify({ type: "assistant", message: { usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 5 }, content: [{ type: "tool_use", name: "Read" }] } }),
  JSON.stringify({ type: "user", message: { content: [{ type: "tool_result", is_error: true }] } }),
  JSON.stringify({ type: "assistant", message: { usage: { input_tokens: 150, output_tokens: 40 }, content: [{ type: "tool_use", name: "Edit" }, { type: "tool_use", name: "Edit" }] } }),
  "{ not json",
  JSON.stringify({ type: "result", subtype: "success", num_turns: 7, duration_ms: 42_000, total_cost_usd: 0.12 }),
].join("\n");

test("the transcript parser keeps the good lines and counts the bad", () => {
  const { events, malformed } = parseTranscript(transcript);
  assert.equal(events.length, 5);
  assert.equal(malformed, 1);
});

test("cost totals tokens, turns, tool calls and errors", () => {
  const cost = costOf(transcript);
  assert.equal(cost.tokens.input, 250);
  assert.equal(cost.tokens.output, 60);
  assert.equal(cost.tokens.cacheRead, 5);
  assert.equal(cost.tokens.total, 315);
  assert.equal(cost.turns, 7, "the harness's own count wins over counting messages");
  assert.deepEqual(cost.toolCalls, { Read: 1, Edit: 2 });
  assert.equal(cost.toolCallCount, 3);
  assert.equal(cost.toolErrors, 1);
  assert.equal(cost.reportedCostUsd, 0.12);
  assert.equal(cost.durationMs, 42_000);
  assert.equal(cost.malformedLines, 1);
});

test("cost of an empty transcript is zero, not an error", () => {
  const cost = costOf("");
  assert.equal(cost.tokens.total, 0);
  assert.equal(cost.turns, 0);
  assert.equal(cost.reportedCostUsd, null);
});

test("reviewability reads a numstat, including binary files", () => {
  const files = parseNumstat(["10\t2\tsrc/app.ts", "-\t-\tdocs/logo.png", "4\t0\ttest/app.test.ts"].join("\n"));
  assert.deepEqual(files.map((file) => file.path), ["src/app.ts", "docs/logo.png", "test/app.test.ts"]);
  const summary = reviewabilityOf({ files });
  assert.equal(summary.filesChanged, 3);
  assert.equal(summary.linesChanged, 16);
  assert.equal(summary.largestFileLines, 12);
  assert.equal(summary.testFilesChanged, 1);
  assert.equal(summary.testShare, 0.25);
  assert.equal(summary.binaryFiles, 1);
});

test("consistency compares layouts, file sets and dependencies", () => {
  assert.equal(similarity(["a", "b"], ["a", "b"]), 1);
  assert.equal(similarity(["a"], ["b"]), 0);
  assert.equal(similarity([], []), 1);
  assert.deepEqual(layoutOf(["src/modules/orders/index.ts", "test/app.test.ts", "README.md"]), ["src", "src/modules", "test"]);
  assert.deepEqual(dependenciesOf({ dependencies: { express: "5" }, devDependencies: { vitest: "3" } }), ["express", "vitest"]);

  const runs = [
    { files: ["src/app.ts", "src/routes.ts"], manifest: { dependencies: { express: "5" } } },
    { files: ["src/app.ts", "src/router.ts"], manifest: { dependencies: { express: "5", zod: "4" } } },
  ];
  const summary = consistencyOf(runs);
  assert.equal(summary.runs, 2);
  assert.equal(summary.pairs, 1);
  assert.equal(summary.files, 0.3333);
  assert.equal(summary.dependencies, 0.5);
  assert.equal(consistencyOf([runs[0]]).layout, null, "one run cannot be compared with itself");
});

test("the drift rule set finds cross-feature imports, cycles, env reads and deep paths", () => {
  const files = [
    { file: "src/server.ts", text: "const port = process.env.PORT;\nimport './modules/orders/index.ts';" },
    { file: "src/config/index.ts", text: "export const url = process.env.DATABASE_URL;" },
    { file: "src/modules/orders/index.ts", text: "import './service.js';" },
    { file: "src/modules/orders/service.ts", text: "import '../billing/repository.js';\nimport './index.js';" },
    { file: "src/modules/billing/repository.ts", text: "const key = process.env.STRIPE_KEY;\nimport '../../../vendor/legacy.js';" },
  ];
  const { findings, byRule, filesChecked } = driftOf(files);
  assert.equal(filesChecked, 5);
  assert.equal(byRule["cross-feature-internals"], 1, "orders reaches into billing's repository");
  assert.ok(byRule["import-cycle"] >= 1, "service and index import each other");
  assert.equal(byRule["environment-outside-config"], 1, "only billing's repository is outside config and the entry point");
  assert.equal(byRule["deep-relative-import"], 1);
  for (const finding of findings) {
    assert.ok(RULES.includes(finding.rule));
    assert.ok(finding.line >= 1);
  }
});

test("the drift helpers resolve paths and features", () => {
  assert.equal(resolveSpecifier("src/modules/orders/service.ts", "../billing/repository.js"), "src/modules/billing/repository");
  assert.equal(resolveSpecifier("src/app.ts", "express"), null);
  assert.equal(featureOf("src/modules/orders/service.ts"), "modules/orders");
  assert.equal(featureOf("src/http/router.ts"), null);
  assert.deepEqual(importsOf("import a from './a.js';\nconst b = require('./b.js');").map((entry) => entry.specifier), ["./a.js", "./b.js"]);
});

test("the TAP reader counts top-level tests only", () => {
  const tap = [
    "TAP version 13",
    "# Subtest: a test",
    "    ok 1 - a subtest",
    "ok 1 - a test",
    "not ok 2 - another test",
    "ok 3 - a skipped test # SKIP",
    "1..3",
  ].join("\n");
  const { tests, failures } = parseTap(tap);
  assert.deepEqual(tests.map((test) => test.name), ["a test", "another test", "a skipped test"], "an indented subtest is not a top-level result");
  assert.equal(failures, 1);
  assert.equal(tests.at(-1).skipped, true);
});

test("launch placeholders are filled everywhere, including nested values", () => {
  const filled = fillValues({ env: { PORT: "{{port}}", URL: "postgres://{{databaseUrl}}" }, command: ["node", "--port", "{{port}}"], keep: "{{unknown}}" }, { port: 4100, databaseUrl: "x" });
  assert.deepEqual(filled, { env: { PORT: "4100", URL: "postgres://x" }, command: ["node", "--port", "4100"], keep: "{{unknown}}" });
});
