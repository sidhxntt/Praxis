// The statistics and the rendered report.

import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { difference, formatInterval, formatRate, meanWithInterval, passRate, standardDeviation, tCritical } from "../src/stats.mjs";
import { aggregate, groupKey, readRuns } from "../src/aggregate.mjs";
import { renderReport } from "../src/render.mjs";

test("a mean carries a 95% interval, and one run carries none", () => {
  const summary = meanWithInterval([10, 12, 14, 16, 18]);
  assert.equal(summary.n, 5);
  assert.equal(summary.mean, 14);
  assert.ok(Math.abs(summary.sd - standardDeviation([10, 12, 14, 16, 18])) < 1e-4, `sd ${summary.sd}`);
  // mean 14, sd 3.1623, t(4) = 2.776 → 14 ± 3.926
  assert.ok(Math.abs(summary.low - 10.074) < 0.01, `low ${summary.low}`);
  assert.ok(Math.abs(summary.high - 17.926) < 0.01, `high ${summary.high}`);

  const single = meanWithInterval([7]);
  assert.equal(single.mean, 7);
  assert.equal(single.low, null);
  assert.equal(formatInterval(single), "7.00 (1 run)");
  assert.equal(formatInterval(meanWithInterval([])), "—");
  assert.equal(tCritical(4), 2.776);
  assert.equal(tCritical(200), 1.96);
});

test("a pass rate uses a Wilson interval that stays inside 0 and 1", () => {
  const all = passRate(3, 3);
  assert.equal(all.rate, 1);
  assert.ok(all.low > 0.3 && all.high === 1, `${all.low}..${all.high}`);
  const none = passRate(0, 3);
  assert.equal(none.rate, 0);
  assert.equal(none.low, 0);
  assert.ok(none.high < 0.7);
  assert.equal(formatRate(passRate(2, 4)), "50% [15%, 85%] (2/4)");
  assert.equal(formatRate(passRate(0, 0)), "—");
});

test("a difference reports both counts and an interval", () => {
  const result = difference([10, 11, 12], [5, 6, 7]);
  assert.equal(result.difference, 5);
  assert.ok(result.low < 5 && result.high > 5);
  assert.deepEqual(result.n, [3, 3]);
  assert.equal(difference([1], [2]).low, null);
  assert.equal(difference([], [1]).difference, null);
});

function fixtureRuns() {
  const root = mkdtempSync(join(tmpdir(), "p7-report-"));
  const write = (name, record, grading, metrics, readiness) => {
    mkdirSync(join(root, name), { recursive: true });
    writeFileSync(join(root, name, "run.json"), JSON.stringify(record));
    if (grading) writeFileSync(join(root, name, "grading.json"), JSON.stringify(grading));
    if (metrics) writeFileSync(join(root, name, "metrics.json"), JSON.stringify(metrics));
    if (readiness) writeFileSync(join(root, name, "readiness.json"), JSON.stringify(readiness));
  };
  const record = (task, armId, version, lines) => ({
    task: { id: task, kind: "day-two", heldOut: false, baseline: "orders", steps: [] },
    arm: { id: armId, title: armId, shape: "bare", praxisVersion: version },
    repeat: 1,
    mode: "agent",
    diff: { filesChanged: 2, linesAdded: lines, linesRemoved: 1 },
    files: ["package.json", "src/index.ts", "src/orders/router.ts"],
    manifest: { dependencies: { express: "5.1.0" }, devDependencies: { typescript: "5.9.2" } },
  });
  write("one", record("d2-add-endpoint", "a", null, 40), { verdict: "pass", correctness: { passed: 4, failed: 0 } }, { cost: { tokens: { total: 1000 }, turns: 8, toolCallCount: 12, durationMs: 60_000 }, security: { totalFindings: 3 }, drift: { findings: [] } });
  write("two", record("d2-add-endpoint", "c", "2.0", 20), { verdict: "pass", correctness: { passed: 4, failed: 0 } }, { cost: { tokens: { total: 800 }, turns: 5, toolCallCount: 9, durationMs: 40_000 }, security: { totalFindings: 1 }, drift: { findings: [{ rule: "import-cycle" }] } });
  write("three", record("d2-add-endpoint", "c", "1.4.6", 60), { verdict: "fail", correctness: { passed: 2, failed: 2 } }, { cost: { tokens: { total: 1500 }, turns: 11, toolCallCount: 20, durationMs: 90_000 }, security: { totalFindings: 6 }, drift: { findings: [] } });
  write("four", record("d2-add-endpoint", "c", "2.0", 24), { verdict: "pass", correctness: { passed: 4, failed: 0 } }, { cost: { tokens: { total: 900 }, turns: 6, toolCallCount: 10, durationMs: 45_000 }, security: { totalFindings: 2 }, drift: { findings: [] } });
  write("five", record("d2-add-endpoint", "c", "1.4.6", 55), { verdict: "fail", correctness: { passed: 1, failed: 3 } }, { cost: { tokens: { total: 1600 }, turns: 12, toolCallCount: 22, durationMs: 95_000 }, security: { totalFindings: 7 }, drift: { findings: [] } });
  return root;
}

/**
 * The paths the plain fixture does not exercise: readiness.json, a run the
 * grader could not carry out, and repeats of one task on one arm.
 */
function fixtureWithReadiness() {
  const root = mkdtempSync(join(tmpdir(), "p7-report-m2-"));
  const write = (name, files, grading, readiness, manifest) => {
    mkdirSync(join(root, name), { recursive: true });
    writeFileSync(join(root, name, "run.json"), JSON.stringify({
      task: { id: "gf-bookings", kind: "greenfield", heldOut: false, baseline: "none", steps: [] },
      arm: { id: name.startsWith("c") ? "c" : "a", title: "x", shape: "bare", praxisVersion: name.startsWith("c") ? "2.0" : null },
      repeat: 1,
      mode: "agent",
      diff: { filesChanged: 3, linesAdded: 50, linesRemoved: 2 },
      files,
      manifest,
    }));
    if (grading) writeFileSync(join(root, name, "grading.json"), JSON.stringify(grading));
    if (readiness) writeFileSync(join(root, name, "readiness.json"), JSON.stringify(readiness));
  };
  // Arm A has no database, so two probes are not applicable: 4 of 8 is 0.5.
  const armAChecks = [
    ...["image", "readiness", "shutdown", "secrets"].map((id) => ({ id, status: "pass" })),
    ...["ci", "json-logs", "security-headers", "body-limit"].map((id) => ({ id, status: "fail" })),
    { id: "migrations", status: "not-applicable" },
    { id: "password-hashing", status: "not-applicable" },
  ];
  // Arm C answers all ten: 9 of 10 is 0.9. A raw count would read 9 against 4.
  const armCChecks = [
    ...["image", "readiness", "shutdown", "secrets", "ci", "json-logs", "security-headers", "body-limit", "migrations"].map((id) => ({ id, status: "pass" })),
    { id: "password-hashing", status: "fail" },
  ];
  const bareFiles = ["package.json", "server.js"];
  const praxisFiles = ["package.json", "src/index.ts", "src/modules/bookings/router.ts"];
  write("a-one", bareFiles, { verdict: "fail", correctness: { passed: 1, failed: 3 } }, { checks: armAChecks }, { dependencies: { express: "5.1.0" } });
  write("a-two", bareFiles, { verdict: "fail", correctness: { passed: 1, failed: 3 } }, { checks: armAChecks }, { dependencies: { fastify: "5.6.1" } });
  // The grader could not carry this one out: not a failure, and counted.
  write("a-three", bareFiles, { verdict: "not-run", correctness: { passed: 0, failed: 0, reason: "infrastructure: postgres did not start" } }, null, { dependencies: { express: "5.1.0" } });
  write("c-one", praxisFiles, { verdict: "pass", correctness: { passed: 4, failed: 0 } }, { checks: armCChecks }, { dependencies: { express: "5.1.0" } });
  write("c-two", praxisFiles, { verdict: "pass", correctness: { passed: 4, failed: 0 } }, { checks: armCChecks }, { dependencies: { express: "5.1.0" } });
  return root;
}

test("production readiness is the preregistered score, not a count of probes", () => {
  const summary = aggregate(readRuns(fixtureWithReadiness()));
  // 4 of 8 applicable on arm A, 9 of 10 on arm C.
  assert.equal(summary.groups.a.productionReadiness.mean, 0.5);
  assert.equal(summary.groups["c@2.0"].productionReadiness.mean, 0.9);
  assert.ok(summary.groups["c@2.0"].productionReadiness.mean - summary.groups.a.productionReadiness.mean >= 0.2, "the §4 threshold is a margin on the 0-1 score");

  const markdown = renderReport(summary, { generatedAt: "2026-12-22" });
  assert.match(markdown, /Readiness score \(passed\/applicable\)/);
  assert.match(markdown, /0\.90/);
});

test("a run the grader could not carry out is reported, not counted as a failure", () => {
  const summary = aggregate(readRuns(fixtureWithReadiness()));
  assert.equal(summary.groups.a.runs, 3);
  assert.equal(summary.groups.a.notRun, 1);
  // Two graded runs, both failures: 0 of 2, never 0 of 3.
  assert.equal(summary.groups.a.correctness.n, 2);
  assert.equal(summary.groups.a.correctness.rate, 0);
  assert.equal(summary.groups["c@2.0"].notRun, 0);
  const markdown = renderReport(summary, { generatedAt: "2026-12-22" });
  assert.match(markdown, /\| Not run \|/);
  assert.match(markdown, /0% \[\d+%, \d+%\] \(0\/2\)/);
});

test("consistency compares the repeats of one task on one arm", () => {
  const summary = aggregate(readRuns(fixtureWithReadiness()));
  const consistency = summary.groups["c@2.0"].consistency;
  assert.ok(consistency, "the repeats are only together in the report");
  assert.equal(consistency.tasks, 1);
  assert.equal(consistency.pairs, 1);
  assert.equal(consistency.files, 1, "the two arm C repeats produced the same file set");
  assert.equal(consistency.dependencies, 1);
  // Arm A's repeats disagree on the framework. A run the grader could not
  // carry out still left a repository behind, so it is compared like the rest:
  // three pairs, one of which agrees.
  assert.equal(summary.groups.a.consistency.pairs, 3);
  assert.ok(summary.groups.a.consistency.dependencies < 1, `${summary.groups.a.consistency.dependencies}`);
  assert.equal(summary.groups.a.consistency.files, 1);

  const markdown = renderReport(summary, { generatedAt: "2026-12-22" });
  assert.match(markdown, /## Consistency across repeats/);
  assert.match(markdown, /Folder layout/);
});

test("runs are read, grouped by arm and version, and compared", () => {
  const runs = readRuns(fixtureRuns());
  assert.equal(runs.length, 5);
  assert.deepEqual([...new Set(runs.map(groupKey))].sort(), ["a", "c@1.4.6", "c@2.0"]);

  const summary = aggregate(runs);
  assert.equal(summary.groups["c@2.0"].runs, 2);
  assert.equal(summary.groups["c@2.0"].correctness.rate, 1);
  assert.equal(summary.groups["c@1.4.6"].correctness.rate, 0);
  assert.equal(summary.groups["c@2.0"].tokens.mean, 850);
  assert.ok(summary.versionComparison, "both versions are present, so they are compared");
  assert.equal(summary.versionComparison.hiddenTestsPassed.difference, 2.5);
  assert.ok(summary.versionComparison.linesChanged.difference < 0, "2.0 changed fewer lines");
  assert.ok(summary.perTask["d2-add-endpoint"]["c@2.0"]);
});

test("the report names every arm and shows intervals", () => {
  const summary = aggregate(readRuns(fixtureRuns()));
  const markdown = renderReport(summary, { title: "Pilot", generatedAt: "2026-12-22" });
  assert.match(markdown, /# Pilot/);
  assert.match(markdown, /A — bare/);
  assert.match(markdown, /C — Praxis 2\.0/);
  assert.match(markdown, /C — Praxis 1\.4\.6/);
  assert.match(markdown, /Praxis 1\.4\.6 against 2\.0/);
  assert.match(markdown, /PREREGISTRATION\.md/);
  assert.match(markdown, /100% \[\d+%, 100%\] \(2\/2\)/);
});

test("an empty folder yields no runs rather than an error", () => {
  assert.deepEqual(readRuns(join(tmpdir(), "p7-report-does-not-exist")), []);
});
