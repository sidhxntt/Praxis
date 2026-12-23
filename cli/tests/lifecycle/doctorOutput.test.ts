import { describe, expect, it } from "vitest";
import { formatDoctorReport, DoctorReport } from "../../src/lifecycle/doctor";
import { stripAnsi } from "../helpers/pty";

describe("doctor's human output", () => {
  const report: DoctorReport = {
    root: "/work/shop",
    ok: false,
    runningVersion: "2.0.0",
    writtenBy: "2.0.0",
    modules: ["foundation.flow", "server.express"],
    fingerprints: "valid",
    summary: { errors: 2, warnings: 1, infos: 1 },
    findings: [
      { severity: "error", code: "architecture", rule: "env-outside-config", file: "src/features/users/service.ts", line: 12, message: "process.env is read outside src/config.", fix: "Read it through src/config/env.ts." },
      { severity: "error", code: "file-missing", module: "cache.redis", file: "src/platform/cache.ts", message: "src/platform/cache.ts is missing.", fix: "Restore it, or pass --ignore src/platform/cache.ts." },
      { severity: "warning", code: "agent-files-stale", message: "AGENTS.md no longer matches praxis.architecture.json.", fix: "praxiflow sync" },
      { severity: "info", code: "file-edited", file: "README.md", message: "README.md was edited by hand." },
    ],
    fixes: [{ id: "template", file: "src/platform/cache.ts", action: "create", status: "planned", detail: "writes the file as Praxis 2.0.0 does" }],
    fixed: false,
  };

  it("plain: severity words, rule, file:line and a fix line (snapshot)", () => {
    const text = formatDoctorReport(report);
    expect(text).toMatchSnapshot();
    expect(text).not.toMatch(/\x1b\[/);
  });

  it("in colour: the same words, with colour per severity", () => {
    const coloured = formatDoctorReport(report, { color: true });
    expect(coloured).toMatch(/\x1b\[31mERROR/);
    expect(stripAnsi(coloured)).toBe(formatDoctorReport(report));
  });
});
