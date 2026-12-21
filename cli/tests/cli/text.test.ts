import path from "node:path";
import { describe, expect, it } from "vitest";
import { columns, displayPath, formatDuration, shellArgument, truncate, wrapWords } from "../../src/cli/text";

describe("terminal text helpers", () => {
  it("formats durations for step timings", () => {
    expect(formatDuration(0)).toBe("0.0s");
    expect(formatDuration(420)).toBe("0.4s");
    expect(formatDuration(18_240)).toBe("18.2s");
    expect(formatDuration(65_000)).toBe("1m 05s");
    expect(formatDuration(-5)).toBe("0.0s");
  });

  it("cuts long lines with an ellipsis and keeps short ones", () => {
    expect(truncate("added 552 packages", 40)).toBe("added 552 packages");
    expect(truncate("added 552 packages", 10)).toBe("added 552…");
    expect(truncate("abc", 1)).toBe("…");
    expect(truncate("abc", 0)).toBe("");
  });

  it("shows a path the way a person types it from the current folder", () => {
    const cwd = path.resolve("/work/projects");
    expect(displayPath(path.join(cwd, "my-app"), cwd)).toBe("my-app");
    expect(displayPath(cwd, cwd)).toBe(".");
    expect(displayPath(path.resolve("/work/other"), cwd)).toBe(path.join("..", "other"));
  });

  it("quotes shell arguments only when needed", () => {
    expect(shellArgument("my-app")).toBe("my-app");
    expect(shellArgument("redis-cache,sentry")).toBe("redis-cache,sentry");
    expect(shellArgument("a booking site")).toBe("'a booking site'");
    expect(shellArgument("it's")).toBe("'it'\\''s'");
  });

  it("wraps words and aligns two columns, wrapping values under their column", () => {
    expect(wrapWords("one two three four", 9)).toEqual(["one two", "three", "four"]);
    expect(columns([["Project", "Full-stack"], ["Packages", "npm"]])).toEqual([
      "Project   Full-stack",
      "Packages  npm",
    ]);
    const wrapped = columns([["Capabilities", "redis-cache, background-jobs, sentry, prometheus"]], 2, 40);
    expect(wrapped).toEqual([
      "Capabilities  redis-cache,",
      "              background-jobs, sentry,",
      "              prometheus",
    ]);
    for (const line of wrapped) expect(line.length).toBeLessThanOrEqual(40);
  });
});
