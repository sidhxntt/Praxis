// Renders several result files as one Markdown table: one row per check, one
// column per arm.

const MARK = { pass: "pass", fail: "**fail**", "not-applicable": "n/a" };

const cell = (text) => String(text).replace(/\|/g, "\\|").replace(/\n/g, " ");

export function renderTable(results) {
  if (results.length === 0) return "";
  const header = `| # | Check | ${results.map((result) => cell(result.arm.adapter)).join(" | ")} |`;
  const rule = `|---|---|${results.map(() => "---").join("|")}|`;
  const rows = results[0].checks.map((check) => {
    const cells = results.map((result) => {
      const found = result.checks.find((item) => item.id === check.id);
      return found ? `${MARK[found.status] ?? found.status}: ${cell(found.summary)}` : "—";
    });
    return `| ${check.n} | ${cell(check.title)} | ${cells.join(" | ")} |`;
  });
  const totals = results.map((result) => {
    const count = (status) => result.checks.filter((check) => check.status === status).length;
    return `${count("pass")} pass, ${count("fail")} fail, ${count("not-applicable")} n/a`;
  });
  return `${[header, rule, ...rows, `| | Total | ${totals.join(" | ")} |`].join("\n")}\n`;
}
