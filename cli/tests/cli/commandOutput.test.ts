import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COMMAND_NAMES } from "../../src/cli/command";
import { buildCli, BuiltCli } from "../helpers/builtCli";
import { ptyAvailable, startPty } from "../helpers/pty";
import { renderScreen, stableOutput } from "../helpers/screen";

/*
 * Spec 11.4: snapshots of what every command prints when it succeeds and when
 * it fails, without a terminal (stdout and stderr, as CI and agents see them)
 * and at one (a real pseudo-terminal, played onto a screen). create has its
 * own, fuller snapshots in createOutput.test.ts; the builder's screens are in
 * tests/workflow/builderScreens.test.ts. Paths, the Praxis version and
 * timings are masked so the snapshots hold on any machine.
 */

let cli: BuiltCli;
let workspace: string;
let project: string;
let outside: string;
let version: string;

beforeAll(() => {
  cli = buildCli();
  version = (JSON.parse(readFileSync(path.join(cli.root, "package.json"), "utf8")) as { version: string }).version;
  workspace = realpathSync(mkdtempSync(path.join(os.tmpdir(), "praxis-command-output-")));
  outside = path.join(workspace, "outside");
  spawnSync("mkdir", ["-p", outside]);
  // A fresh Express backend, written by the built CLI itself.
  const created = spawnSync(process.execPath, [cli.entry, "api", "--type", "backend", "--stack", "express", "--auth", "none", "--capabilities", "none", "--no-install", "--no-git"], {
    cwd: workspace,
    encoding: "utf8",
    env: { ...process.env, CI: "", NO_COLOR: "1" },
  });
  if (created.status !== 0) throw new Error(`could not create the fixture project:\n${created.stderr}`);
  project = path.join(workspace, "api");
}, 180_000);

afterAll(() => {
  cli?.cleanup();
  if (workspace) rmSync(workspace, { recursive: true, force: true });
});

function stable(text: string): string {
  return stableOutput(text, { version })
    .split(workspace).join("<workspace>")
    .split(realpathSync(os.tmpdir())).join("<tmp>")
    .replace(/\b\d+ ms\b/g, "<n> ms")
    .replace(/\b(npm|pnpm|yarn|bun) \d+\.\d+\.\d+ \(pinned/g, "$1 <version> (pinned")
    .replace(/\n{3,}/g, "\n\n");
}

function plain(args: string[], cwd: string): { code: number | null; text: string } {
  const result = spawnSync(process.execPath, [cli.entry, ...args], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, CI: "", NO_COLOR: "1" },
  });
  return { code: result.status, text: stable(`${result.stdout}${result.stderr ? `[stderr]\n${result.stderr}` : ""}`) };
}

async function tty(args: string[], cwd: string): Promise<{ code: number | null; text: string }> {
  const session = startPty([process.execPath, cli.entry, ...args], { cwd, env: { NO_COLOR: "1" }, cols: 100, rows: 60 });
  let timer: NodeJS.Timeout | undefined;
  try {
    const code = await Promise.race([
      session.exited,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          session.kill();
          reject(new Error(`no exit within 60s:\n${session.output().slice(-2000)}`));
        }, 60_000);
      }),
    ]);
    return { code, text: stable(renderScreen(session.raw())) };
  } finally {
    clearTimeout(timer);
  }
}

type Where = "project" | "outside" | "workspace";

interface Case {
  command: string;
  outcome: "success" | "failure";
  args: string[];
  where: Where;
  code: number;
  /** Only part of a long output is snapshotted: its first lines. */
  head?: number;
}

/** Every command's success and failure. */
const CASES: Case[] = [
  { command: "help", outcome: "success", args: ["--help"], where: "outside", code: 0, head: 40 },
  { command: "help", outcome: "failure", args: ["help", "extra"], where: "outside", code: 2 },
  { command: "version", outcome: "success", args: ["--version"], where: "outside", code: 0 },
  { command: "options", outcome: "success", args: ["options"], where: "outside", code: 0, head: 30 },
  { command: "options", outcome: "failure", args: ["options", "extra"], where: "outside", code: 2 },
  { command: "propose", outcome: "success", args: ["propose", "a Supabase backend for a todo app"], where: "outside", code: 0, head: 30 },
  { command: "propose", outcome: "failure", args: ["propose"], where: "outside", code: 2 },
  { command: "schema", outcome: "success", args: ["schema", "--output", "upgrade"], where: "outside", code: 0, head: 12 },
  { command: "schema", outcome: "failure", args: ["schema", "--output", "upgrad"], where: "outside", code: 2 },
  { command: "mcp", outcome: "success", args: ["mcp", "--help"], where: "outside", code: 0 },
  { command: "mcp", outcome: "failure", args: ["mcp", "extra"], where: "outside", code: 2 },
  { command: "completion", outcome: "success", args: ["completion", "fish"], where: "outside", code: 0, head: 8 },
  { command: "completion", outcome: "failure", args: ["completion", "tcsh"], where: "outside", code: 2 },
  { command: "create", outcome: "success", args: ["create", "site", "--type", "frontend", "--framework", "astro", "--dry-run"], where: "workspace", code: 0, head: 30 },
  { command: "create", outcome: "failure", args: ["create", "site", "--framwork", "astro"], where: "workspace", code: 2 },
  { command: "add", outcome: "success", args: ["add", "sentry", "--dry-run", "--no-install"], where: "project", code: 0 },
  { command: "add", outcome: "failure", args: ["add", "no.such-module"], where: "project", code: 2 },
  { command: "doctor", outcome: "success", args: ["doctor"], where: "project", code: 0 },
  { command: "doctor", outcome: "failure", args: ["doctor"], where: "outside", code: 1 },
  { command: "diff", outcome: "success", args: ["diff"], where: "project", code: 0 },
  { command: "diff", outcome: "failure", args: ["diff", "--stats"], where: "project", code: 2 },
  { command: "upgrade", outcome: "success", args: ["upgrade", "--dry-run"], where: "project", code: 0 },
  { command: "upgrade", outcome: "failure", args: ["upgrade"], where: "outside", code: 2 },
  { command: "client", outcome: "success", args: ["client", "openapi/openapi.yaml", "--out", path.join("..", "client-out")], where: "project", code: 0 },
  { command: "client", outcome: "failure", args: ["client", "openapi/openapi.yaml"], where: "project", code: 2 },
  { command: "verify", outcome: "success", args: ["verify", "--help"], where: "project", code: 0, head: 12 },
  { command: "verify", outcome: "failure", args: ["verify", "--fast"], where: "outside", code: 2 },
  { command: "sync", outcome: "success", args: ["sync", "--dry-run"], where: "project", code: 0 },
  { command: "sync", outcome: "failure", args: ["sync"], where: "outside", code: 2 },
  { command: "explain", outcome: "success", args: ["explain", "src/http/router.ts"], where: "project", code: 0 },
  { command: "explain", outcome: "failure", args: ["explain", "../elsewhere.ts"], where: "project", code: 2 },
  { command: "status", outcome: "success", args: ["status"], where: "project", code: 0 },
  { command: "status", outcome: "failure", args: ["status"], where: "outside", code: 2 },
  // view serves until Ctrl-C, so its success case is its help.
  { command: "view", outcome: "success", args: ["view", "--help"], where: "project", code: 0 },
  { command: "view", outcome: "failure", args: ["view", "--no-open"], where: "outside", code: 2 },
  // templates waits for a person, so its success case is its help.
  { command: "templates", outcome: "success", args: ["templates", "--help"], where: "outside", code: 0 },
  { command: "templates", outcome: "failure", args: ["templates", "--framework", "svelte"], where: "outside", code: 2 },
  { command: "feature", outcome: "success", args: ["feature", "--help"], where: "outside", code: 0 },
  { command: "feature", outcome: "failure", args: ["feature", "seo"], where: "outside", code: 2 },
  { command: "adopt", outcome: "success", args: ["adopt", "--help"], where: "outside", code: 0 },
  { command: "adopt", outcome: "failure", args: ["adopt", "--check"], where: "outside", code: 1 },
];

const folder = (where: Where) => (where === "project" ? project : where === "outside" ? outside : workspace);
const head = (text: string, lines?: number) => (lines ? `${text.split("\n").slice(0, lines).join("\n")}\n…` : text);

describe("every command has a success and a failure case", () => {
  it("covers each command the CLI accepts", () => {
    const covered = new Set(CASES.map((item) => item.command));
    for (const command of COMMAND_NAMES) {
      expect(covered.has(command), command).toBe(true);
      expect(CASES.some((item) => item.command === command && item.outcome === "success"), `${command} success`).toBe(true);
      // --version prints one line and cannot fail; every other command has a failure case.
      if (command !== "version") expect(CASES.some((item) => item.command === command && item.outcome === "failure"), `${command} failure`).toBe(true);
    }
  });
});

describe("command output without a terminal", () => {
  it.each(CASES)("$command $outcome: praxiflow $args", ({ args, where, code, head: lines }) => {
    const run = plain(args, folder(where));
    expect(run.code, run.text).toBe(code);
    expect(head(run.text, lines)).toMatchSnapshot();
  }, 60_000);
});

const runTty = ptyAvailable() ? it : it.skip;

describe("command output at a terminal", () => {
  runTty.each(CASES)("$command $outcome: praxiflow $args", async ({ args, where, code, head: lines }) => {
    const run = await tty(args, folder(where));
    expect(run.code, run.text).toBe(code);
    expect(head(run.text, lines)).toMatchSnapshot();
  }, 90_000);
});
