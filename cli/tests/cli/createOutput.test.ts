import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildCli, BuiltCli } from "../helpers/builtCli";
import { ptyAvailable, startPty } from "../helpers/pty";
import { renderScreen, stableOutput } from "../helpers/screen";

/*
 * Snapshots of what `praxiflow` prints when it creates a project (spec
 * 11.4): the plan (--dry-run), a successful run with its steps and next
 * steps, and a failure, each at a terminal (a real pseudo-terminal, played
 * onto a screen so spinner frames collapse to what a person sees) and
 * without one. Durations, file counts, the Praxis version and the installed
 * npm version are replaced, so the snapshots hold on any machine.
 */

let cli: BuiltCli;
let workspace: string;
let version: string;

beforeAll(() => {
  cli = buildCli();
  workspace = mkdtempSync(path.join(os.tmpdir(), "praxis-create-output-"));
  version = (JSON.parse(readFileSync(path.join(cli.root, "package.json"), "utf8")) as { version: string }).version;
}, 120_000);

afterAll(() => {
  cli?.cleanup();
  if (workspace) rmSync(workspace, { recursive: true, force: true });
});

function fresh(): string {
  return mkdtempSync(path.join(workspace, "run-"));
}

function stable(text: string): string {
  return stableOutput(text, { version })
    .replace(/\b(npm|pnpm|yarn|bun) \d+\.\d+\.\d+ \(pinned/g, "$1 <version> (pinned")
    .replace(/\n{3,}/g, "\n\n");
}

/** Without a terminal: stdout and stderr, as a pipe or CI sees them. */
function plain(args: string[], cwd: string): { code: number | null; text: string } {
  const result = spawnSync(process.execPath, [cli.entry, ...args], {
    cwd,
    encoding: "utf8",
    env: { ...process.env, CI: "", NO_COLOR: "1" },
  });
  return { code: result.status, text: stable(`${result.stdout}${result.stderr ? `[stderr]\n${result.stderr}` : ""}`) };
}

/** At a terminal: the screen a person sees when the command ends. */
async function tty(args: string[], cwd: string): Promise<{ code: number | null; text: string }> {
  const session = startPty([process.execPath, cli.entry, ...args], { cwd, env: { NO_COLOR: "1" }, cols: 100 });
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

const runTty = ptyAvailable() ? it : it.skip;

describe("create output without a terminal", () => {
  it("--dry-run prints the plan", () => {
    const run = plain(["shop", "--quick", "--dry-run"], fresh());
    expect(run.code).toBe(0);
    expect(run.text).toMatchSnapshot();
  });

  it("a successful run: each step with its time, then the next steps", () => {
    const run = plain(["site", "--type", "frontend", "--framework", "vue", "--no-install", "--no-git"], fresh());
    expect(run.code).toBe(0);
    expect(run.text).toMatchSnapshot();
  });

  it("a destination that exists: exit 4 and the fix", () => {
    const cwd = fresh();
    mkdirSync(path.join(cwd, "shop"));
    const run = plain(["shop", "--quick", "--no-install", "--no-git"], cwd);
    expect(run.code).toBe(4);
    expect(run.text).toMatchSnapshot();
  });

  it("an --out folder that exists: exit 4 and the fix", () => {
    const cwd = fresh();
    mkdirSync(path.join(cwd, "taken"));
    const run = plain(["shop", "--quick", "--out", "taken"], cwd);
    expect(run.code).toBe(4);
    expect(run.text).toMatchSnapshot();
  });

  it("a mistyped flag: exit 2 and the nearest valid one", () => {
    const run = plain(["shop", "--framwork", "vue"], fresh());
    expect(run.code).toBe(2);
    expect(run.text).toMatchSnapshot();
  });

  it("the builder needs a terminal: exit 2 and how to run without one", () => {
    const run = plain([], fresh());
    expect(run.code).toBe(2);
    expect(run.text).toMatchSnapshot();
  });
});

describe("create output at a terminal", () => {
  runTty("--dry-run prints the plan", async () => {
    const run = await tty(["shop", "--quick", "--dry-run"], fresh());
    expect(run.code).toBe(0);
    expect(run.text).toMatchSnapshot();
  }, 90_000);

  runTty("a successful run: each step with its time, then the next steps outside the frame", async () => {
    const run = await tty(["shop", "--quick", "--no-install", "--no-git"], fresh());
    expect(run.code).toBe(0);
    expect(run.text).toMatchSnapshot();
  }, 90_000);

  // At a terminal a taken project name is asked again; an --out folder that exists is not.
  runTty("an --out folder that exists: exit 4 and the fix", async () => {
    const cwd = fresh();
    mkdirSync(path.join(cwd, "taken"));
    const run = await tty(["shop", "--quick", "--out", "taken"], cwd);
    expect(run.code).toBe(4);
    expect(run.text).toMatchSnapshot();
  }, 90_000);

  runTty("a mistyped flag: exit 2 and the nearest valid one", async () => {
    const run = await tty(["shop", "--framwork", "vue"], fresh());
    expect(run.code).toBe(2);
    expect(run.text).toMatchSnapshot();
  }, 90_000);
});
