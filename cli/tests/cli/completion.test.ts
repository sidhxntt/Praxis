import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
import { QUESTIONS } from "../../src/cli/catalog";
import {
  COMMAND_NAMES,
  COMPLETION_SHELLS,
  OPTIONS,
  parseCommand,
  SCHEMA_OUTPUTS,
  SUBCOMMAND_FLAGS,
} from "../../src/cli/command";
import { bashScript, completionModel, fishScript, zshScript } from "../../src/cli/completion";
import { runCli } from "../../src/cli/run";
import { UsageError } from "../../src/cli/terminal";
import { LIFECYCLE_COMMANDS, SPECS } from "../../src/lifecycle/cli";
import { VERIFY_FLAGS } from "../../src/verify/cliSpec";

const scratch = mkdtempSync(path.join(os.tmpdir(), "praxis-completion-"));
afterAll(() => rmSync(scratch, { recursive: true, force: true }));

const hasShell = (shell: string) => spawnSync("sh", ["-c", `command -v ${shell}`], { stdio: "ignore" }).status === 0;

describe("the completion model", () => {
  const model = completionModel();
  const command = (name: string) => model.commands.find((item) => item.name === name)!;
  const flagNames = (name: string) => command(name).flags.flatMap((flag) => flag.names);

  it("has every command the CLI accepts", () => {
    expect(model.commands.map((item) => item.name)).toEqual([...COMMAND_NAMES]);
    for (const item of model.commands) expect(item.description.length).toBeGreaterThan(0);
  });

  it("derives the create flags and their values from the parser's options and the builder's questions", () => {
    expect(model.createFlags.flatMap((flag) => flag.names)).toEqual(OPTIONS.flatMap((option) => option.names));
    for (const question of QUESTIONS) {
      const flag = model.createFlags.find((item) => item.names.includes(question.flag));
      expect(flag?.value?.values, question.flag).toEqual(question.values.map((value) => value.value));
    }
    expect(model.createFlags.find((flag) => flag.names.includes("--config"))?.value?.kind).toBe("file");
    expect(model.createFlags.find((flag) => flag.names.includes("--out"))?.value?.kind).toBe("dir");
  });

  it("derives each project command's flags from its definition", () => {
    for (const name of LIFECYCLE_COMMANDS) {
      expect(flagNames(name)).toEqual([...Object.keys(SPECS[name].flags), "-h", "--help"]);
    }
    expect(flagNames("verify")).toEqual([...Object.keys(VERIFY_FLAGS), "-h", "--help"]);
    expect(command("add").flags.find((flag) => flag.names.includes("--cloud"))?.value?.values).toEqual(["aws", "azure", "gcp"]);
    expect(command("doctor").positional).toEqual({ kind: "dir" });
    expect(command("client").positional).toEqual({ kind: "file" });
    expect(command("completion").positional?.values).toEqual([...COMPLETION_SHELLS]);
    expect(command("schema").flags.find((flag) => flag.names.includes("--output"))?.value?.values).toEqual([...SCHEMA_OUTPUTS]);
  });

  it("lists for each subcommand exactly the options its parser accepts", () => {
    const sample: Record<string, string[]> = { "--output": ["--output", "verify"], "--name": ["--name", "acme"], "--json": ["--json"] };
    const required: Record<string, string[]> = { propose: ["a booking site"] };
    for (const [subcommand, flags] of Object.entries(SUBCOMMAND_FLAGS)) {
      for (const flag of flags) {
        expect(() => parseCommand([subcommand, ...(required[subcommand] ?? []), ...sample[flag]]), `${subcommand} ${flag}`).not.toThrow();
      }
      for (const other of ["--quick", "--dry-run", "--type", "--name", "--json", "--output"].filter((flag) => !flags.includes(flag))) {
        const args = other === "--type" ? [other, "frontend"] : sample[other] ?? [other];
        expect(() => parseCommand([subcommand, ...(required[subcommand] ?? []), ...args]), `${subcommand} ${other}`).toThrow(UsageError);
      }
    }
  });

  it("uses only words a shell can take unquoted as values", () => {
    const values = [
      ...model.createFlags.flatMap((flag) => flag.value?.values ?? []),
      ...model.commands.flatMap((item) => [...item.flags.flatMap((flag) => flag.value?.values ?? []), ...(item.positional?.values ?? [])]),
    ];
    for (const value of values) expect(value).toMatch(/^[A-Za-z0-9._+-]+$/);
  });
});

/** The words bash would offer for a command line; the last word is the one being completed. */
function bashComplete(words: string[]): string[] {
  const file = path.join(scratch, "praxiflow.bash");
  writeFileSync(file, bashScript());
  const quoted = words.map((word) => `'${word}'`).join(" ");
  const script = `source '${file}'; COMP_WORDS=(${quoted}); COMP_CWORD=${words.length - 1}; _praxiflow_completion; printf '%s\\n' "\${COMPREPLY[@]}"`;
  const result = spawnSync("bash", ["--norc", "--noprofile", "-c", script], { encoding: "utf8", cwd: scratch });
  expect(result.status, result.stderr).toBe(0);
  return result.stdout.split("\n").filter(Boolean);
}

describe.runIf(hasShell("bash"))("the bash script", () => {
  it("parses", () => {
    const file = path.join(scratch, "syntax.bash");
    writeFileSync(file, bashScript());
    const result = spawnSync("bash", ["-n", file], { encoding: "utf8" });
    expect(result.status, result.stderr).toBe(0);
  });

  it("completes commands, flags, values and arguments", () => {
    expect(bashComplete(["praxiflow", "ver"])).toEqual(["verify"]);
    expect(bashComplete(["praxiflow", "c"])).toEqual(["create", "client", "completion"]);
    expect(bashComplete(["praxiflow", "verify", "--f"])).toEqual(["--fast"]);
    expect(bashComplete(["praxiflow", "--type", ""])).toEqual(QUESTIONS.find((question) => question.flag === "--type")!.values.map((value) => value.value));
    expect(bashComplete(["praxiflow", "my-app", "--package-man"])).toEqual(["--package-manager"]);
    expect(bashComplete(["praxiflow", "completion", ""])).toEqual(["bash", "zsh", "fish"]);
    expect(bashComplete(["praxiflow", "schema", "--output", ""])).toEqual([...SCHEMA_OUTPUTS]);
    expect(bashComplete(["praxiflow", "up"])).toEqual(["upgrade"]);
    expect(bashComplete(["praxiflow", "upgrade", "--"])).toEqual(["--project", "--dry-run", "--out", "--json", "--help"]);
    expect(bashComplete(["praxiflow", "schema", "--output", "add-r"])).toEqual(["add-resource", "add-rpc"]);
    expect(bashComplete(["praxiflow", "sy"])).toEqual(["sync"]);
    expect(bashComplete(["praxiflow", "sync", "--"])).toEqual(["--project", "--dry-run", "--force", "--json", "--help"]);
    expect(bashComplete(["praxiflow", "explain", "--j"])).toEqual(["--json"]);
    expect(bashComplete(["praxiflow", "add", "--cloud", "a"])).toEqual(["aws", "azure"]);
    // An option's value is not mistaken for the command.
    expect(bashComplete(["praxiflow", "--config", "doctor", "--fi"])).toEqual([]);
    expect(bashComplete(["praxiflow", "doctor", "--fi"])).toEqual(["--fix"]);
  });
});

describe.runIf(hasShell("zsh"))("the zsh script", () => {
  it("parses and registers the completion function with compinit", () => {
    const file = path.join(scratch, "_praxiflow");
    writeFileSync(file, zshScript());
    const syntax = spawnSync("zsh", ["-n", file], { encoding: "utf8" });
    expect(syntax.status, syntax.stderr).toBe(0);
    const loaded = spawnSync(
      "zsh",
      ["-f", "-c", `autoload -U compinit && compinit -u -d '${path.join(scratch, "zcompdump")}' && source '${file}' && print -r -- \${_comps[praxiflow]}`],
      { encoding: "utf8" },
    );
    expect(loaded.status, loaded.stderr).toBe(0);
    expect(loaded.stdout.trim()).toBe("_praxiflow");
  });
});

describe("the fish script", () => {
  it("completes every command, and each command's flags only after it", () => {
    const script = fishScript();
    for (const name of COMMAND_NAMES) expect(script).toContain(` -a ${name} -d '`);
    expect(script).toContain("complete -c praxiflow -n '__fish_seen_subcommand_from verify' -l fast -d ");
    expect(script).toContain("complete -c praxiflow -n '__fish_seen_subcommand_from completion' -a 'bash zsh fish'");
    expect(script).toMatch(/-l type -x -a 'fullstack backend frontend pro'/);
  });

  it.runIf(hasShell("fish"))("parses", () => {
    const file = path.join(scratch, "praxiflow.fish");
    writeFileSync(file, fishScript());
    const result = spawnSync("fish", ["--no-execute", file], { encoding: "utf8" });
    expect(result.status, result.stderr).toBe(0);
  });
});

describe("praxiflow completion", () => {
  it("prints the script for the shell", async () => {
    const write = vi.fn();
    await runCli(["completion", "zsh"], { create: vi.fn(), write });
    expect(`${write.mock.calls[0][0]}\n`).toBe(zshScript());
    await runCli(["completion", "--help"], { create: vi.fn(), write });
    expect(write.mock.calls[1][0]).toContain("praxiflow completion <bash|zsh|fish>");
  });

  it("is a usage error without a shell, with an unknown one, or with options", () => {
    expect(() => parseCommand(["completion"])).toThrow(/needs one shell/);
    expect(() => parseCommand(["completion", "zhs"])).toThrow(/Did you mean "zsh"\?/);
    expect(() => parseCommand(["completion", "bash", "--json"])).toThrow(/Unknown option "--json"/);
    expect(parseCommand(["completion", "fish"])).toEqual({ kind: "completion", shell: "fish", help: false });
  });
});
