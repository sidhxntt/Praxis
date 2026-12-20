import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildCli, BuiltCli } from "../helpers/builtCli";
import { KEYS, PtySession, ptyAvailable, startPty } from "../helpers/pty";

/**
 * The interactive builder under a real pseudo-terminal: keystrokes go in as a
 * person would type them, and the assertions are on the exit code, the screen
 * and the folder left behind.
 */

const run = ptyAvailable() ? describe : describe.skip;

// Driving a real terminal is timing-sensitive on loaded machines (a key can
// land between a prompt's redraw and its key listener), so each test gets two
// retries; a product bug fails all three attempts.
run("interactive prompts in a real terminal", { retry: 2 }, () => {
  let cli: BuiltCli;
  let workspace: string;

  beforeAll(() => {
    cli = buildCli();
    workspace = mkdtempSync(path.join(os.tmpdir(), "praxis-pty-work-"));
  }, 120_000);

  afterAll(() => {
    cli?.cleanup();
    if (workspace) rmSync(workspace, { recursive: true, force: true });
  });

  function freshDirectory(): string {
    return mkdtempSync(path.join(workspace, "run-"));
  }

  function praxis(args: string[], cwd: string, env: Record<string, string> = {}): PtySession {
    return startPty([process.execPath, cli.entry, ...args], { cwd, env });
  }

  // Waits for the program to exit; on a hang, fails with the screen so far
  // instead of the bare test timeout.
  async function exitOf(session: PtySession, timeoutMs = 20_000): Promise<number | null> {
    let timer: NodeJS.Timeout | undefined;
    try {
      return await Promise.race([
        session.exited,
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => {
            const screen = session.output().slice(-2500);
            session.kill();
            reject(new Error(`No exit within ${timeoutMs / 1000}s. Screen:\n${screen}`));
          }, timeoutMs);
        }),
      ]);
    } finally {
      clearTimeout(timer);
    }
  }

  // Types one key at a time, like a person: a burst of keys can reach the
  // prompt before it has redrawn, and slower terminals then apply them to the
  // wrong row.
  async function answer(session: PtySession, prompt: RegExp, keys: string): Promise<void> {
    await session.waitFor(prompt);
    session.mark();
    // The prompt is drawn a moment before it listens for keys; a key sent in
    // between is dropped on Linux terminals.
    await new Promise((resolve) => setTimeout(resolve, 150));
    const strokes = keys.match(/\x1b\[[A-D]|[\s\S]/g) ?? [];
    for (const [index, stroke] of strokes.entries()) {
      if (index > 0) await new Promise((resolve) => setTimeout(resolve, 60));
      session.write(stroke);
    }
  }

  const ACTIVE = (message: string) => new RegExp(`◆\\s+${message}`);

  it("cancelling at a question exits 130 with one message and leaves nothing behind", async () => {
    const cwd = freshDirectory();
    const session = praxis([], cwd);
    await answer(session, ACTIVE("Project name"), `cancel-app${KEYS.enter}`);
    await answer(session, ACTIVE("Project type"), KEYS.ctrlC);
    const code = await exitOf(session);
    const output = session.output();
    expect(code).toBe(130);
    expect(output.match(/Operation cancelled/g)).toHaveLength(1);
    expect(output).not.toMatch(/Error:/);
    expect(readdirSync(cwd)).toEqual([]);
  }, 60_000);

  it("Ctrl-C while the project is being composed removes the staging folder and exits 130", async () => {
    const cwd = freshDirectory();
    // Holds the composer's final rename for a few seconds so the keystroke
    // lands while the staging folder exists.
    const preload = path.join(workspace, "slow-rename.cjs");
    writeFileSync(
      preload,
      `const fsp = require("node:fs/promises");
const rename = fsp.rename;
fsp.rename = async (from, to) => {
  if (String(from).includes(".praxis-")) await new Promise((r) => setTimeout(r, 4000));
  return rename(from, to);
};
`,
    );
    const session = praxis(["spin-app", "--quick", "--no-install", "--no-git"], cwd, {
      NODE_OPTIONS: `--require ${preload}`,
    });
    await session.waitFor(/Generating spin-app/);
    // Give the composer time to create the staging folder.
    await new Promise((resolve) => setTimeout(resolve, 800));
    const staged = readdirSync(cwd);
    expect(staged.some((entry) => entry.startsWith(".spin-app.praxis-"))).toBe(true);
    session.write(KEYS.ctrlC);
    const code = await exitOf(session);
    expect(code).toBe(130);
    expect(readdirSync(cwd)).toEqual([]);
  }, 60_000);

  it("the Angular reselect loop ends, and an empty deployment multiselect is accepted", async () => {
    const cwd = freshDirectory();
    const session = praxis(["--no-install", "--no-git"], cwd);
    await answer(session, ACTIVE("Project name"), `ng-app${KEYS.enter}`);
    await answer(session, ACTIVE("Project type"), `${KEYS.down}${KEYS.enter}`); // Frontend
    await answer(session, ACTIVE("Language"), `${KEYS.down}${KEYS.enter}`); // JavaScript
    await answer(session, ACTIVE("Frontend framework"), `${KEYS.down.repeat(4)}${KEYS.enter}`); // Angular
    await answer(session, ACTIVE("Angular requires TypeScript"), `${KEYS.down}${KEYS.enter}`); // reselect
    await answer(session, ACTIVE("Frontend framework"), `${KEYS.down.repeat(4)}${KEYS.enter}`); // Angular again
    await answer(session, ACTIVE("Angular requires TypeScript"), KEYS.enter); // continue with TypeScript
    await answer(session, ACTIVE("Deployment targets"), KEYS.enter); // nothing selected
    await answer(session, ACTIVE("Package manager"), KEYS.enter);
    expect(await exitOf(session)).toBe(0);
    const config = JSON.parse(readFileSync(path.join(cwd, "ng-app", "praxis.config.json"), "utf8"));
    expect(config).toMatchObject({
      projectType: "frontend",
      language: "typescript",
      frontend: { framework: "angular", ui: { mode: "starter" } },
      deployment: [],
    });
  }, 60_000);

  it("choosing another framework after the Angular warning keeps JavaScript", async () => {
    const cwd = freshDirectory();
    const session = praxis(["vue-app", "--no-install", "--no-git"], cwd);
    await answer(session, ACTIVE("Project type"), `${KEYS.down}${KEYS.enter}`);
    await answer(session, ACTIVE("Language"), `${KEYS.down}${KEYS.enter}`);
    await answer(session, ACTIVE("Frontend framework"), `${KEYS.down.repeat(4)}${KEYS.enter}`);
    await answer(session, ACTIVE("Angular requires TypeScript"), `${KEYS.down}${KEYS.enter}`);
    await answer(session, ACTIVE("Frontend framework"), `${KEYS.down.repeat(2)}${KEYS.enter}`); // Vue
    await answer(session, ACTIVE("Deployment targets"), `${KEYS.space}${KEYS.enter}`); // Vercel
    await answer(session, ACTIVE("Package manager"), KEYS.enter);
    expect(await exitOf(session)).toBe(0);
    const config = JSON.parse(readFileSync(path.join(cwd, "vue-app", "praxis.config.json"), "utf8"));
    expect(config).toMatchObject({ language: "javascript", frontend: { framework: "vue" }, deployment: ["vercel"] });
  }, 60_000);

  it("a Pro project with every capability unticked is created with none", async () => {
    const cwd = freshDirectory();
    const session = praxis(["bare-api", "--no-install", "--no-git"], cwd);
    await answer(session, ACTIVE("Project type"), `${KEYS.down.repeat(3)}${KEYS.enter}`);
    await answer(session, ACTIVE("Backend stack"), KEYS.enter);
    await answer(session, ACTIVE("Authentication and access"), KEYS.enter);
    // Pre-ticked: redis-cache, background-jobs.
    await answer(session, ACTIVE("Application services"), `${KEYS.space}${KEYS.down}${KEYS.space}${KEYS.enter}`);
    // Pre-ticked: sentry, prometheus, opentelemetry.
    await answer(
      session,
      ACTIVE("Observability and operations"),
      `${KEYS.space}${KEYS.down}${KEYS.space}${KEYS.down}${KEYS.space}${KEYS.enter}`,
    );
    // Pre-ticked: nginx.
    await answer(session, ACTIVE("Deployment and reliability"), `${KEYS.space}${KEYS.enter}`);
    const code = await exitOf(session);
    expect(code).toBe(0);
    const config = JSON.parse(readFileSync(path.join(cwd, "bare-api", "praxis.config.json"), "utf8"));
    expect(config.pro).toEqual({ stack: "python-django", requestedCapabilities: [], resolvedCapabilities: [] });
    expect(existsSync(path.join(cwd, "bare-api", "manage.py"))).toBe(true);
  }, 60_000);
});
