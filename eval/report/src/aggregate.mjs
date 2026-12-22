// Reading a folder of runs and grouping them: one group per arm (and, for the
// Praxis arms, per Praxis version), with every metric the grader recorded.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
// The consistency metric compares the repeats of one task on one arm, and the
// repeats are only together here. The module it comes from imports nothing, so
// reading it does not touch the grader's no-Praxis-code rule.
import { consistencyOf } from "../../grader/src/metrics/consistency.mjs";
import { difference, meanWithInterval, passRate } from "./stats.mjs";

/** Reads every run folder under `root` (a folder holding run.json). */
export function readRuns(root) {
  if (!existsSync(root)) return [];
  const runs = [];
  for (const entry of readdirSync(root, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    const folder = join(root, entry.name);
    const file = join(folder, "run.json");
    if (!existsSync(file) || !statSync(file).isFile()) continue;
    const record = JSON.parse(readFileSync(file, "utf8"));
    const grading = existsSync(join(folder, "grading.json")) ? JSON.parse(readFileSync(join(folder, "grading.json"), "utf8")) : null;
    let metrics = existsSync(join(folder, "metrics.json")) ? JSON.parse(readFileSync(join(folder, "metrics.json"), "utf8")) : null;
    if (existsSync(join(folder, "readiness.json"))) {
      const readiness = JSON.parse(readFileSync(join(folder, "readiness.json"), "utf8"));
      const applicable = readiness.checks.filter((check) => check.status !== "not-applicable");
      metrics = {
        ...(metrics ?? {}),
        readiness: {
          passed: applicable.filter((check) => check.status === "pass").length,
          applicable: applicable.length,
          checks: Object.fromEntries(readiness.checks.map((check) => [check.id, check.status])),
        },
      };
    }
    runs.push({ folder: entry.name, record, grading, metrics });
  }
  return runs;
}

/** The label a run is grouped under: the arm, and the Praxis version when it has one. */
export const groupKey = (run) => `${run.record.arm.id}${run.record.arm.praxisVersion ? `@${run.record.arm.praxisVersion}` : ""}`;

const numbers = (runs, read) => runs.map(read).filter((value) => typeof value === "number" && Number.isFinite(value));

/**
 * Consistency (M4): how alike the repeats of one task on one arm are. It is
 * only computable here, where the repeats sit together. Tasks are compared
 * with themselves and never with each other — two tasks have different files
 * by design — so a group covering several tasks reports the mean over the
 * tasks that have at least two repeats.
 */
function consistencyFor(runs) {
  const byTask = new Map();
  for (const run of runs) {
    const id = run.record.task.id;
    if (!byTask.has(id)) byTask.set(id, []);
    byTask.get(id).push({ files: run.record.files ?? [], manifest: run.record.manifest ?? null });
  }
  const perTask = [...byTask.values()].map((group) => consistencyOf(group)).filter((value) => value.layout !== null);
  if (perTask.length === 0) return null;
  const mean = (read) => Number((perTask.reduce((sum, value) => sum + read(value), 0) / perTask.length).toFixed(4));
  return {
    tasks: perTask.length,
    pairs: perTask.reduce((sum, value) => sum + value.pairs, 0),
    layout: mean((value) => value.layout),
    files: mean((value) => value.files),
    dependencies: mean((value) => value.dependencies),
  };
}

/** One group's metrics, each with its interval. */
export function summariseGroup(runs) {
  // A run the grader itself could not carry out is "not run", not a failure:
  // the preregistration (§5) fixes that, and fixes that the count is published.
  const graded = runs.filter((run) => run.grading && run.grading.verdict !== "not-run");
  const passed = graded.filter((run) => run.grading.verdict === "pass").length;
  return {
    runs: runs.length,
    notRun: runs.filter((run) => run.grading?.verdict === "not-run").length,
    tasks: [...new Set(runs.map((run) => run.record.task.id))].sort(),
    correctness: passRate(passed, graded.length),
    hiddenTestsPassed: meanWithInterval(numbers(graded, (run) => run.grading.correctness?.passed)),
    hiddenTestsFailed: meanWithInterval(numbers(graded, (run) => run.grading.correctness?.failed)),
    filesChanged: meanWithInterval(numbers(runs, (run) => run.record.diff?.filesChanged)),
    linesChanged: meanWithInterval(numbers(runs, (run) => (run.record.diff?.linesAdded ?? 0) + (run.record.diff?.linesRemoved ?? 0))),
    tokens: meanWithInterval(numbers(runs, (run) => run.metrics?.cost?.tokens?.total)),
    turns: meanWithInterval(numbers(runs, (run) => run.metrics?.cost?.turns)),
    toolCalls: meanWithInterval(numbers(runs, (run) => run.metrics?.cost?.toolCallCount)),
    wallClockSeconds: meanWithInterval(numbers(runs, (run) => (run.metrics?.cost?.durationMs ?? run.record.agent?.durationMs ?? null) / 1000)),
    securityFindings: meanWithInterval(numbers(runs, (run) => run.metrics?.security?.totalFindings)),
    driftFindings: meanWithInterval(numbers(runs, (run) => run.metrics?.drift?.findings?.length)),
    // M2 is "checks passed of checks applicable" (PREREGISTRATION.md §3), and
    // the threshold in §4 is 0.20 on that ratio. Arms differ in which probes
    // apply — arm A has no database, so migrations and password hashing do not
    // — so a raw count would both break the threshold and punish the arm with
    // more applicable checks.
    productionReadiness: meanWithInterval(numbers(runs, (run) => (run.metrics?.readiness?.applicable ? run.metrics.readiness.passed / run.metrics.readiness.applicable : null))),
    consistency: consistencyFor(runs),
  };
}

/** Every group, plus the 1.4.6-against-2.0 comparison when both are present. */
export function aggregate(runs) {
  const groups = {};
  for (const run of runs) (groups[groupKey(run)] ??= []).push(run);

  const summaries = Object.fromEntries(Object.entries(groups).map(([key, group]) => [key, summariseGroup(group)]));

  const byTask = {};
  for (const run of runs) {
    const task = run.record.task.id;
    (byTask[task] ??= {});
    (byTask[task][groupKey(run)] ??= []).push(run);
  }
  const perTask = Object.fromEntries(
    Object.entries(byTask).map(([task, byGroup]) => [task, Object.fromEntries(Object.entries(byGroup).map(([key, group]) => [key, summariseGroup(group)]))]),
  );

  const versions = { "c@2.0": groups["c@2.0"] ?? [], "c@1.4.6": groups["c@1.4.6"] ?? [] };
  // C2 is decided on M1 or M2 (PREREGISTRATION.md §4), so both are compared,
  // M1 as the pass rate each graded run contributes.
  const scored = (group) => group.filter((run) => run.grading && run.grading.verdict !== "not-run");
  const comparison = versions["c@2.0"].length > 0 && versions["c@1.4.6"].length > 0
    ? {
      correctness: difference(
        numbers(scored(versions["c@2.0"]), (run) => (run.grading.verdict === "pass" ? 1 : 0)),
        numbers(scored(versions["c@1.4.6"]), (run) => (run.grading.verdict === "pass" ? 1 : 0)),
      ),
      productionReadiness: difference(
        numbers(versions["c@2.0"], (run) => (run.metrics?.readiness?.applicable ? run.metrics.readiness.passed / run.metrics.readiness.applicable : null)),
        numbers(versions["c@1.4.6"], (run) => (run.metrics?.readiness?.applicable ? run.metrics.readiness.passed / run.metrics.readiness.applicable : null)),
      ),
      hiddenTestsPassed: difference(
        numbers(scored(versions["c@2.0"]), (run) => run.grading.correctness?.passed),
        numbers(scored(versions["c@1.4.6"]), (run) => run.grading.correctness?.passed),
      ),
      linesChanged: difference(
        numbers(versions["c@2.0"], (run) => (run.record.diff?.linesAdded ?? 0) + (run.record.diff?.linesRemoved ?? 0)),
        numbers(versions["c@1.4.6"], (run) => (run.record.diff?.linesAdded ?? 0) + (run.record.diff?.linesRemoved ?? 0)),
      ),
      securityFindings: difference(
        numbers(versions["c@2.0"], (run) => run.metrics?.security?.totalFindings),
        numbers(versions["c@1.4.6"], (run) => run.metrics?.security?.totalFindings),
      ),
    }
    : null;

  return { runs: runs.length, groups: summaries, perTask, versionComparison: comparison };
}
