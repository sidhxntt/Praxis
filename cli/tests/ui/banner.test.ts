import { PassThrough } from "node:stream";
import { describe, expect, it, vi } from "vitest";
import { runCli } from "../../src/cli/run";
import { formatHelp } from "../../src/cli/help";
import { bannerLines, revealBanner, terminalBanner, WORDMARK } from "../../src/ui/banner";
import { colorLevel, decorationsAllowed, gradientLines } from "../../src/ui/theme";
import { stripAnsi } from "../helpers/pty";

const tty = { isTTY: true, columns: 100 };

describe("when decoration is allowed", () => {
  it("only for a terminal that has not asked for plain output", () => {
    expect(decorationsAllowed(tty, {})).toBe(true);
    expect(decorationsAllowed({ isTTY: false }, {})).toBe(false);
    expect(decorationsAllowed(tty, { CI: "true" })).toBe(false);
    expect(decorationsAllowed(tty, { CI: "1" })).toBe(false);
    expect(decorationsAllowed(tty, { NO_COLOR: "1" })).toBe(false);
    expect(decorationsAllowed(tty, { TERM: "dumb" })).toBe(false);
    expect(decorationsAllowed(tty, { FORCE_COLOR: "0" })).toBe(false);
    // CI=false is a local run.
    expect(decorationsAllowed(tty, { CI: "false" })).toBe(true);
  });

  it("detects truecolor, 256 and 16 colours, and none where decoration is off", () => {
    expect(colorLevel(tty, { COLORTERM: "truecolor" })).toBe(3);
    expect(colorLevel(tty, { TERM_PROGRAM: "iTerm.app" })).toBe(3);
    expect(colorLevel(tty, { TERM: "xterm-256color" })).toBe(2);
    expect(colorLevel(tty, { TERM: "xterm" })).toBe(1);
    expect(colorLevel(tty, { COLORTERM: "truecolor", NO_COLOR: "1" })).toBe(0);
    expect(colorLevel({ isTTY: false }, { COLORTERM: "truecolor" })).toBe(0);
  });
});

describe("the gradient", () => {
  it("is the identity without colour, and only adds escape codes with it", () => {
    expect(gradientLines(WORDMARK, 0)).toEqual(WORDMARK);
    for (const level of [1, 2, 3] as const) {
      expect(gradientLines(WORDMARK, level).map(stripAnsi)).toEqual(WORDMARK);
    }
    expect(gradientLines(["ab"], 3)[0]).toBe("\x1b[38;2;99;102;241ma\x1b[38;2;236;72;153mb\x1b[39m");
    expect(gradientLines(["ab"], 2)[0]).toMatch(/^\x1b\[38;5;\d+ma/);
  });
});

describe("the banner", () => {
  it("is hidden for a pipe, CI, NO_COLOR and TERM=dumb", () => {
    expect(terminalBanner("2.0.0", undefined, { isTTY: false }, {})).toBeUndefined();
    expect(terminalBanner("2.0.0", undefined, tty, { CI: "true" })).toBeUndefined();
    expect(terminalBanner("2.0.0", undefined, tty, { NO_COLOR: "1" })).toBeUndefined();
    expect(terminalBanner("2.0.0", undefined, tty, { TERM: "dumb" })).toBeUndefined();
    expect(terminalBanner("2.0.0", undefined, tty, { COLORTERM: "truecolor" })?.join("\n")).toContain("\x1b[38;2;");
  });

  it("has the wordmark, the version, the tagline and the tip (plain text)", () => {
    const lines = bannerLines({ version: "2.0.0", tip: "praxiflow --help lists every command.", level: 0, columns: 80 });
    expect(lines).toEqual([
      "",
      ...WORDMARK.map((line) => `  ${line}`),
      "",
      "  Praxis 2.0.0  the architecture foundation for agentic development",
      "  Tip: praxiflow --help lists every command.",
      "",
    ]);
    expect(WORDMARK[0]).toBe("██████╗ ██████╗  █████╗ ██╗  ██╗██╗███████╗");
  });

  it("falls back to one line in a narrow terminal or without Unicode", () => {
    const narrow = bannerLines({ version: "2.0.0", level: 0, columns: 40 });
    expect(narrow).toEqual(["", "  PRAXIS 2.0.0", "  the architecture foundation for agentic development", ""]);
    expect(bannerLines({ version: "2.0.0", level: 0, columns: 100, unicode: false })).toEqual(narrow);
  });

  it("prints at once when stdin is not a terminal", async () => {
    const output = new PassThrough();
    let text = "";
    output.on("data", (chunk) => (text += chunk));
    await revealBanner(["a", "b"], { output: output as unknown as NodeJS.WriteStream, input: { isTTY: false } as NodeJS.ReadStream });
    expect(text).toBe("a\nb\n");
  });

  it("the reveal stops waiting at the first key and hands the key back", async () => {
    const input = new PassThrough() as unknown as NodeJS.ReadStream & PassThrough;
    const setRawMode = vi.fn();
    Object.assign(input, { isTTY: true, isRaw: false, setRawMode });
    const unshift = vi.spyOn(input, "unshift");
    const output = new PassThrough();
    let text = "";
    output.on("data", (chunk) => (text += chunk));
    const started = Date.now();
    const done = revealBanner(["1", "2", "3", "4", "5", "6"], { output: output as unknown as NodeJS.WriteStream, input }, 1000);
    input.write("x");
    await done;
    expect(Date.now() - started).toBeLessThan(900);
    expect(text).toBe("1\n2\n3\n4\n5\n6\n");
    expect(unshift).toHaveBeenCalled();
    expect(setRawMode).toHaveBeenLastCalledWith(false);
  });
});

describe("praxiflow --help", () => {
  it("is the plain listing without a banner (pipes, tests, --json)", async () => {
    const lines: string[] = [];
    await runCli(["--help"], { create: vi.fn(), write: (text) => lines.push(text) });
    expect(lines).toEqual([formatHelp()]);
  });

  it("puts the banner above the listing when one is given (a terminal)", async () => {
    const lines: string[] = [];
    await runCli(["--help"], { create: vi.fn(), write: (text) => lines.push(text), banner: () => "BANNER" });
    expect(lines).toEqual([`BANNER\n${formatHelp()}`]);
    // A command's own help and the JSON outputs never get it.
    const banner = vi.fn(() => "BANNER");
    const other: string[] = [];
    await runCli(["options", "--json"], { create: vi.fn(), write: (text) => other.push(text), banner });
    await runCli(["create", "--help"], { create: vi.fn(), write: (text) => other.push(text), banner });
    expect(banner).not.toHaveBeenCalled();
    expect(other.join("\n")).not.toContain("BANNER");
  });
});
