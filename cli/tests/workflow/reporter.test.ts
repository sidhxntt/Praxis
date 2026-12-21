import { afterEach, describe, expect, it, vi } from "vitest";
import { plainReporter, terminalSpinner } from "../../src/workflow/reporter";

// eslint-disable-next-line no-control-regex
const plain = (text: string) => text.replace(/\u001b\[[0-9;?]*[A-Za-z]/g, "");

function fakeTerminal(columns = 60) {
  const chunks: string[] = [];
  const output = { columns, write: (chunk: string) => { chunks.push(chunk); return true; } } as unknown as NodeJS.WriteStream;
  // The last frame drawn: what is on the line after the last carriage return.
  const line = () => plain(chunks.join("")).split("\r").at(-1) ?? "";
  return { output, chunks, line, text: () => plain(chunks.join("")) };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("terminalSpinner", () => {
  it("shows the time spent after a second and the latest tool line, cut to the terminal width", () => {
    vi.useFakeTimers();
    let now = 0;
    const terminal = fakeTerminal(60);
    const spinner = terminalSpinner(terminal.output, () => now);
    spinner.start("Installing dependencies (npm install)");
    expect(terminal.line()).toMatch(/^◒ {2}Installing dependencies \(npm install\)$/);

    now = 12_400;
    spinner.update("added 552 packages, and audited 555 packages in 18s");
    vi.advanceTimersByTime(80);
    const frame = terminal.line();
    expect(frame).toContain("Installing dependencies (npm install)  12s  added");
    expect(frame.length).toBeLessThanOrEqual(59);
    expect(frame.endsWith("…")).toBe(true);

    spinner.stop("Installed dependencies (npm install)", "12.4s");
    expect(terminal.text()).toMatch(/◇ {2}Installed dependencies \(npm install\) {2}12\.4s\n$/);
    // The cursor is hidden while spinning and shown again.
    expect(terminal.chunks.join("")).toContain("\u001b[?25l");
    expect(terminal.chunks.at(-1)).toBe("\u001b[?25h");
  });

  it("marks a failed step", () => {
    vi.useFakeTimers();
    const terminal = fakeTerminal();
    const spinner = terminalSpinner(terminal.output, () => 0);
    spinner.start("Installing dependencies (pnpm install)");
    spinner.fail("pnpm install failed", "after 3.1s");
    expect(terminal.text()).toMatch(/■ {2}pnpm install failed {2}after 3\.1s\n$/);
  });
});

describe("plainReporter", () => {
  it("writes steps as plain lines, with the time in parentheses and failures on stderr", () => {
    const out: string[] = [];
    const err: string[] = [];
    const reporter = plainReporter((line) => out.push(line), (line) => err.push(line));
    reporter.start("Generating acme");
    reporter.update?.("ignored: the tool's own output is already in the log");
    reporter.stop("Generated 28 files in acme", "0.3s");
    reporter.fail?.("npm install failed", "after 3.1s");
    reporter.message?.(["Last lines from npm install:", "npm error notarget"]);
    reporter.print?.("Next steps:\n  cd acme");
    expect(out).toEqual([
      "Generating acme...",
      "Generated 28 files in acme (0.3s)",
      "  Last lines from npm install:\n  npm error notarget",
      "Next steps:\n  cd acme",
    ]);
    expect(err).toEqual(["npm install failed (after 3.1s)"]);
    for (const line of [...out, ...err]) expect(line).not.toMatch(/\u001b\[/);
  });
});
