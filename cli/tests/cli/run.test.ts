import { describe, expect, it, vi } from "vitest";
import { runCli } from "../../src/cli/run";
import { isInteractiveTerminal, UsageError } from "../../src/cli/terminal";
import packageJson from "../../package.json";

const createDefaults = {
  kind: "create",
  projectName: undefined,
  mode: "custom",
  configPath: undefined,
  installDependencies: true,
  initializeGit: true,
  outDir: undefined,
};

describe("runCli", () => {
  it("delegates no-argument invocation to the custom composable workflow", async () => {
    const create = vi.fn(async () => undefined);
    await runCli([], { create, interactive: true });
    expect(create).toHaveBeenCalledWith(createDefaults, { interactive: true });
  });

  it("delegates create invocation to the composable workflow", async () => {
    const create = vi.fn(async () => undefined);
    await runCli(["create", "acme", "--quick", "--no-install"], {
      create,
      interactive: true,
    });
    expect(create).toHaveBeenCalledWith(
      { ...createDefaults, projectName: "acme", mode: "quick", installDependencies: false },
      { interactive: true },
    );
  });

  it("writes help without starting the create workflow", async () => {
    const create = vi.fn(async () => undefined);
    const write = vi.fn();
    await runCli(["help"], { create, write });
    expect(create).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledOnce();
    expect(write.mock.calls[0][0]).toContain("praxiflow --help");
  });

  it("prints the package version for --version", async () => {
    const create = vi.fn(async () => undefined);
    const write = vi.fn();
    await runCli(["--version"], { create, write });
    expect(create).not.toHaveBeenCalled();
    expect(write).toHaveBeenCalledWith(packageJson.version);
  });

  it("prints non-interactive usage instead of starting prompts without a terminal", async () => {
    const create = vi.fn(async () => undefined);
    const run = runCli([], { create, interactive: false });
    await expect(run).rejects.toBeInstanceOf(UsageError);
    await expect(runCli(["my-app"], { create, interactive: false }))
      .rejects.toThrow("praxiflow <project-name> --quick");
    expect(create).not.toHaveBeenCalled();
  });

  it("requires a name for --quick without a terminal", async () => {
    const create = vi.fn(async () => undefined);
    await expect(runCli(["--quick"], { create, interactive: false }))
      .rejects.toThrow("--quick needs a project name");
    expect(create).not.toHaveBeenCalled();
  });

  it("runs --quick with a name and --config without a terminal", async () => {
    const create = vi.fn(async () => undefined);
    await runCli(["acme", "--quick"], { create, interactive: false });
    await runCli(["--config", "team.json"], { create, interactive: false });
    expect(create).toHaveBeenCalledTimes(2);
    expect(create.mock.calls[0][1]).toEqual({ interactive: false });
  });
});

describe("isInteractiveTerminal", () => {
  const tty = { stdinIsTTY: true, stdoutIsTTY: true, env: {} };
  it("needs a terminal on both stdin and stdout", () => {
    expect(isInteractiveTerminal(tty)).toBe(true);
    expect(isInteractiveTerminal({ ...tty, stdinIsTTY: false })).toBe(false);
    expect(isInteractiveTerminal({ ...tty, stdoutIsTTY: false })).toBe(false);
  });

  it("treats CI and dumb terminals as non-interactive", () => {
    expect(isInteractiveTerminal({ ...tty, env: { CI: "true" } })).toBe(false);
    expect(isInteractiveTerminal({ ...tty, env: { CI: "0" } })).toBe(true);
    expect(isInteractiveTerminal({ ...tty, env: { TERM: "dumb" } })).toBe(false);
  });
});
