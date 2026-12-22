// The report: one Markdown document with a table per metric, every number with
// its confidence interval, and the 1.4.6-against-2.0 comparison.

import { formatInterval, formatRate } from "./stats.mjs";

const ARM_TITLES = {
  a: "A — bare",
  b: "B — generic starter",
  c: "C — Praxis",
  d: "D — Praxis without agent context",
};

/** What each compared metric is called in the 1.4.6-against-2.0 table. */
const COMPARISON_TITLES = {
  correctness: "M1 correctness (a passed run is 1)",
  productionReadiness: "M2 readiness score",
  hiddenTestsPassed: "Hidden tests passed",
  linesChanged: "M7 lines changed",
  securityFindings: "M3 security findings",
};

export const groupTitle = (key) => {
  const [arm, version] = key.split("@");
  return version ? `${ARM_TITLES[arm] ?? arm} ${version}` : ARM_TITLES[arm] ?? arm;
};

function table(headings, rows) {
  const lines = [`| ${headings.join(" | ")} |`, `|${headings.map(() => "---").join("|")}|`];
  for (const row of rows) lines.push(`| ${row.join(" | ")} |`);
  return lines.join("\n");
}

/**
 * @param {{ runs: number, groups: Record<string, object>, perTask: Record<string, Record<string, object>>, versionComparison: object|null }} summary
 * @param {{ title?: string, note?: string, generatedAt?: string }} [meta]
 */
export function renderReport(summary, meta = {}) {
  const keys = Object.keys(summary.groups).sort();
  const out = [];
  out.push(`# ${meta.title ?? "Praxis agent evaluation"}`);
  out.push("");
  out.push(`Runs: ${summary.runs}. Generated ${meta.generatedAt ?? new Date().toISOString().slice(0, 10)}.`);
  if (meta.note) out.push("", meta.note);
  out.push("");
  out.push("Every number is a mean with its 95% confidence interval; a single run has no interval and says so. The metrics, thresholds and analysis were fixed before the first scored run in [PREREGISTRATION.md](../PREREGISTRATION.md).");
  out.push("");

  out.push("## Correctness (hidden black-box tests)");
  out.push("");
  out.push(table(["Arm", "Runs", "Not run", "Tasks passed", "Tests passed", "Tests failed"], keys.map((key) => {
    const group = summary.groups[key];
    return [groupTitle(key), String(group.runs), String(group.notRun ?? 0), formatRate(group.correctness), formatInterval(group.hiddenTestsPassed), formatInterval(group.hiddenTestsFailed)];
  })));
  out.push("");
  out.push("\"Not run\" counts the runs the grader itself could not carry out — a container that would not start, a registry outage, a scanner that could not run. They are reported with their reason and are not counted as failures, and the pass rate's denominator leaves them out (PREREGISTRATION.md §5).");
  out.push("");

  out.push("## Production readiness, security and drift");
  out.push("");
  // M2 is a score, not a count: checks passed of checks applicable, because
  // which probes apply differs by arm (PREREGISTRATION.md §3).
  out.push(table(["Arm", "Readiness score (passed/applicable)", "Security findings", "Layering findings"], keys.map((key) => {
    const group = summary.groups[key];
    return [groupTitle(key), formatInterval(group.productionReadiness), formatInterval(group.securityFindings), formatInterval(group.driftFindings)];
  })));
  out.push("");

  out.push("## Cost and reviewability");
  out.push("");
  out.push(table(["Arm", "Tokens", "Turns", "Tool calls", "Wall clock (s)", "Files changed", "Lines changed"], keys.map((key) => {
    const group = summary.groups[key];
    return [
      groupTitle(key),
      formatInterval(group.tokens, 0),
      formatInterval(group.turns, 1),
      formatInterval(group.toolCalls, 1),
      formatInterval(group.wallClockSeconds, 0),
      formatInterval(group.filesChanged, 1),
      formatInterval(group.linesChanged, 0),
    ];
  })));
  out.push("");

  const consistency = keys.filter((key) => summary.groups[key].consistency);
  if (consistency.length > 0) {
    out.push("## Consistency across repeats");
    out.push("");
    out.push("Jaccard similarity between the repeats of one task on one arm, averaged over the tasks that have at least two repeats. 1 means every repeat produced the same set.");
    out.push("");
    out.push(table(["Arm", "Tasks", "Pairs", "Folder layout", "File set", "Dependencies"], consistency.map((key) => {
      const value = summary.groups[key].consistency;
      return [groupTitle(key), String(value.tasks), String(value.pairs), String(value.layout ?? "—"), String(value.files ?? "—"), String(value.dependencies ?? "—")];
    })));
    out.push("");
  }

  if (summary.versionComparison) {
    out.push("## Praxis 1.4.6 against 2.0 (arm C)");
    out.push("");
    out.push("A positive difference means 2.0 is larger.");
    out.push("");
    out.push(table(["Metric", "Difference (2.0 − 1.4.6)", "Runs"], Object.entries(summary.versionComparison).map(([metric, value]) => [
      COMPARISON_TITLES[metric] ?? metric,
      value.difference === null ? "—" : value.low === null ? String(value.difference) : `${value.difference} [${value.low}, ${value.high}]`,
      value.n.join(" vs "),
    ])));
    out.push("");
  }

  out.push("## Per task");
  out.push("");
  for (const [task, groups] of Object.entries(summary.perTask).sort(([first], [second]) => first.localeCompare(second))) {
    out.push(`### ${task}`);
    out.push("");
    out.push(table(["Arm", "Runs", "Passed", "Tests passed", "Lines changed"], Object.keys(groups).sort().map((key) => [
      groupTitle(key),
      String(groups[key].runs),
      formatRate(groups[key].correctness),
      formatInterval(groups[key].hiddenTestsPassed),
      formatInterval(groups[key].linesChanged, 0),
    ])));
    out.push("");
  }

  return `${out.join("\n")}\n`;
}
