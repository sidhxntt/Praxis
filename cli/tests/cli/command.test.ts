import { describe, expect, it } from "vitest";
import { parseCommand } from "../../src/cli/command";

const defaults = {
  kind: "create",
  projectName: undefined,
  mode: "custom",
  configPath: undefined,
  installDependencies: true,
  initializeGit: true,
  outDir: undefined,
} as const;

describe("parseCommand", () => {
  it("starts the custom create workflow when no command is supplied", () => {
    expect(parseCommand([])).toEqual(defaults);
  });

  it.each([["help"], ["--help"], ["-h"]])(
    "parses %s as help",
    (...args) => {
      expect(parseCommand(args)).toEqual({ kind: "help" });
    },
  );

  it.each([["create", "help"], ["create", "--help"], ["create", "-h"]])(
    "parses %s %s as help",
    (...args) => {
      expect(parseCommand(args)).toEqual({ kind: "help", topic: "create" });
    },
  );

  it.each([
    ["my-app", "--help"],
    ["my-app", "--quick", "-h"],
    ["create", "my-app", "--help"],
    ["--config", "team.json", "--help"],
    ["--unknown", "--help"],
  ])("prints help when --help follows other arguments: %s %s", (...args) => {
    expect(parseCommand(args)).toEqual(args[0] === "create" ? { kind: "help", topic: "create" } : { kind: "help" });
  });

  it.each(["options", "propose", "schema", "mcp"])("parses %s --help as that command's help", (command) => {
    expect(parseCommand([command, "--help"])).toEqual({ kind: "help", topic: command });
  });

  it.each([["--version"], ["-v"], ["my-app", "--version"], ["create", "--version"]])(
    "parses %s as version",
    (...args) => {
      expect(parseCommand(args)).toEqual({ kind: "version" });
    },
  );

  it("keeps create --custom as a compatibility alias", () => {
    expect(parseCommand(["create", "acme", "--custom"])).toEqual({
      ...defaults,
      projectName: "acme",
    });
  });

  it("parses custom mode without the create alias", () => {
    expect(parseCommand(["--custom"])).toEqual(defaults);
  });

  it("parses a positional project name without the create alias", () => {
    expect(parseCommand(["my-app"])).toEqual({ ...defaults, projectName: "my-app" });
  });

  it("parses quick mode without the create alias", () => {
    expect(parseCommand(["--quick"])).toEqual({ ...defaults, mode: "quick" });
  });

  it("parses config mode without the create alias", () => {
    expect(parseCommand(["--config", "team.praxis.json"])).toEqual({
      ...defaults,
      mode: "config",
      configPath: "team.praxis.json",
    });
  });

  it("accepts --config=<file> and --out=<dir>", () => {
    expect(parseCommand(["--config=team.praxis.json", "--out=../acme-2"])).toEqual({
      ...defaults,
      mode: "config",
      configPath: "team.praxis.json",
      outDir: "../acme-2",
    });
  });

  it("parses --out <dir> and --no-git", () => {
    expect(parseCommand(["acme", "--quick", "--out", "apps/acme", "--no-git"])).toEqual({
      ...defaults,
      projectName: "acme",
      mode: "quick",
      outDir: "apps/acme",
      initializeGit: false,
    });
  });

  it("parses a quick create command", () => {
    expect(parseCommand(["create", "acme", "--quick"])).toEqual({
      ...defaults,
      projectName: "acme",
      mode: "quick",
    });
  });

  it("parses config and no-install options", () => {
    expect(
      parseCommand([
        "create",
        "--config",
        "team.praxis.json",
        "--no-install",
      ]),
    ).toEqual({
      ...defaults,
      mode: "config",
      configPath: "team.praxis.json",
      installDependencies: false,
    });
  });

  it.each([
    [["--config"], "--config requires a file path"],
    [["--config="], "--config requires a file path"],
    [["--config", "--quick"], "--config requires a file path"],
    [["--out"], "--out requires a folder path"],
    [["--quick=yes"], "--quick does not take a value"],
    [["one", "two"], 'Unexpected argument "two"'],
  ])("rejects malformed arguments %j", (args, message) => {
    expect(() => parseCommand(args)).toThrow(message);
  });

  it("rejects unsupported commands", () => {
    expect(() => parseCommand(["destroy"])).toThrow(
      'Unknown command "destroy". Run "praxiflow help" for usage.',
    );
  });

  it("rejects the removed legacy command with a help pointer", () => {
    expect(() => parseCommand(["legacy"])).toThrow(
      'Unknown command "legacy". Run "praxiflow help" for usage.',
    );
  });

  it.each([
    ["--quick", "--custom"],
    ["--custom", "--quick"],
    ["--quick", "--config", "team.praxis.json"],
    ["--config", "team.praxis.json", "--quick"],
    ["--custom", "--config", "team.praxis.json"],
    ["--config", "team.praxis.json", "--custom"],
  ])("rejects conflicting create modes: %s", (...args) => {
    expect(() => parseCommand(args)).toThrow(
      'Choose only one of "--custom", "--quick", or "--config".',
    );
  });

  it("rejects an unknown single-dash flag", () => {
    expect(() => parseCommand(["-x"])).toThrow(
      'Unknown option "-x". Run "praxiflow help" for usage.',
    );
  });
});
