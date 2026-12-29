import { describe, expect, it, vi } from "vitest";
import { commandSuggestion, parseCommand } from "../../src/cli/command";
import { formatHelp } from "../../src/cli/help";
import { runCli } from "../../src/cli/run";
import { UsageError } from "../../src/cli/terminal";
import { formatVerifyHelp } from "../../src/verify/cliSpec";

describe("parsing praxiflow verify", () => {
  it("reads --fast, --json and --project", () => {
    expect(parseCommand(["verify"])).toEqual({ kind: "verify", fast: false, json: false, help: false });
    expect(parseCommand(["verify", "--fast", "--json", "--project", "api"])).toEqual({
      kind: "verify", fast: true, json: true, project: "api", help: false,
    });
    expect(parseCommand(["verify", "--project=api"])).toMatchObject({ project: "api" });
    expect(parseCommand(["verify", "--help"])).toMatchObject({ kind: "verify", help: true });
  });

  it("rejects what verify does not take, suggesting the nearest option", () => {
    expect(() => parseCommand(["verify", "--fsat"])).toThrow(/Unknown option "--fsat" for praxiflow verify\. Did you mean "--fast"\?/);
    expect(() => parseCommand(["verify", "api"])).toThrow(/--project api/);
    expect(() => parseCommand(["verify", "--project"])).toThrow(UsageError);
    expect(() => parseCommand(["verify", "--fast=yes"])).toThrow(/does not take a value/);
  });

  it("is a known command name for typo suggestions", () => {
    expect(commandSuggestion("verfy")).toBe("verify");
    expect(commandSuggestion("completoin")).toBe("completion");
  });

  it("prints its help with examples, through runCli", async () => {
    const write = vi.fn();
    await runCli(["verify", "--help"], { create: vi.fn(), write });
    expect(write).toHaveBeenCalledWith(formatVerifyHelp());
    const help = formatVerifyHelp();
    expect(help.indexOf("Examples:")).toBeLessThan(help.indexOf("Options:"));
    for (const line of help.split("\n")) expect(line.length, line).toBeLessThanOrEqual(80);
  });

  it("reports a missing project as one JSON document with --json (exit code 2)", async () => {
    const write = vi.fn();
    const original = process.cwd();
    process.chdir("/");
    try {
      await expect(runCli(["verify", "--json"], { create: vi.fn(), write })).rejects.toMatchObject({ reported: true, exitCode: 2 });
    } finally {
      process.chdir(original);
    }
    expect(JSON.parse(write.mock.calls[0][0])).toMatchObject({ ok: false, error: { code: "project_not_found", message: expect.stringContaining("is not a Praxis project") } });
  });
});

describe("parsing praxiflow schema --output", () => {
  it("chooses the schema to print", () => {
    expect(parseCommand(["schema"])).toEqual({ kind: "schema" });
    expect(parseCommand(["schema", "--output", "config"])).toEqual({ kind: "schema" });
    expect(parseCommand(["schema", "--output", "verify", "--json"])).toEqual({ kind: "schema", output: "verify" });
    expect(() => parseCommand(["schema", "--output", "verfy"])).toThrow(/no output "verfy"\. Did you mean "verify"\?/);
    expect(() => parseCommand(["schema", "--output", "verify", "--output", "config"])).toThrow(/once/);
    expect(() => parseCommand(["schema", "--output"])).toThrow(UsageError);
  });
});

describe("help", () => {
  it("lists verify, completion, schema --output and the exit codes", () => {
    const help = formatHelp();
    expect(help).toContain("praxiflow verify [--fast] [--json]");
    expect(help).toContain("praxiflow completion <bash|zsh|fish>");
    expect(help).toContain("praxiflow schema --output verify");
    expect(help).toMatch(/Exit codes:\n {2}0 +Success\n {2}1 +Ran and found problems/);
    expect(help).toMatch(/ {2}130 +Interrupted \(Ctrl-C\); staging was removed/);
  });
});
