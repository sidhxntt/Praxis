import { chmodSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
    await answer(session, ACTIVE("What are you building\\?"), KEYS.ctrlC);
    const code = await exitOf(session);
    const output = session.output();
    expect(code).toBe(130);
    expect(output.match(/Operation cancelled/g)).toHaveLength(1);
    expect(output).not.toMatch(/Error:/);
    expect(readdirSync(cwd)).toEqual([]);
  }, 60_000);

  // Enter on the empty name, then another key, once crashed the builder with a
  // TypeError (@clack/core's valueWithCursor on an undefined value); the crash
  // depends on timing, so this guards the path and the step rail around it.
  it("Enter on an empty project name is refused, and the next answer is taken", async () => {
    const cwd = freshDirectory();
    const session = praxis([], cwd);
    await answer(session, ACTIVE("Project name"), KEYS.enter);
    await new Promise((resolve) => setTimeout(resolve, 1000));
    session.write(KEYS.enter);
    await new Promise((resolve) => setTimeout(resolve, 1000));
    session.write(`shop${KEYS.enter}`);
    await answer(session, ACTIVE("What are you building\\?"), KEYS.ctrlC);
    const code = await exitOf(session);
    const output = session.output();
    expect(code).toBe(130);
    expect(output).not.toMatch(/TypeError/);
    expect(output).toMatch(/Step 2 of \d+ · What you are building/);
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

  it("Enter through every question creates the recommended project, which generates", async () => {
    const cwd = freshDirectory();
    const session = praxis(["--no-install", "--no-git"], cwd);
    await answer(session, ACTIVE("Project name"), `shop${KEYS.enter}`);
    for (const question of [
      "What are you building\\?",
      "Architecture",
      "Language and framework",
      "Authentication",
      "Authentication options",
      "Capabilities",
      "Infrastructure",
      "Backend deploy targets",
      "Frontend framework",
      "Frontend language",
      "Design",
      "Frontend deploy targets",
      "Package manager",
    ]) {
      await answer(session, ACTIVE(question), KEYS.enter);
    }
    // The plan is a dry composition: it takes a moment before the last question.
    await session.waitFor(/◇\s+Plan[\s\S]*Project tree[\s\S]*Commands that will run/, 30_000);
    await answer(session, ACTIVE("Create this project\\?"), KEYS.enter);
    expect(await exitOf(session, 60_000)).toBe(0);
    const output = session.output();
    expect(output).toMatch(/◇\s+Database\n│\s+PostgreSQL \(the only server database\)/);
    expect(output).toMatch(/capability\.redis-cache\s+Redis caching/);
    const config = JSON.parse(readFileSync(path.join(cwd, "shop", "praxis.config.json"), "utf8"));
    // Spec 4.1: server, Express, PostgreSQL, JWT, the recommended capabilities Express has today, Compose, Docker, npm.
    expect(config).toMatchObject({
      schemaVersion: 4,
      shape: "fullstack",
      backend: {
        architecture: "server",
        stack: "express",
        database: "postgres",
        auth: { provider: "jwt", social: false, fineGrained: false },
        capabilities: { requested: ["redis-cache", "background-jobs", "sentry", "prometheus", "opentelemetry", "nginx"], resolved: ["jwt-auth", "redis-cache", "background-jobs", "sentry", "prometheus", "opentelemetry", "nginx"] },
        infrastructure: { kubernetes: false, terraform: null },
        deployment: ["docker"],
      },
      frontend: { framework: "next", language: "typescript", ui: { mode: "starter" }, deployment: ["docker"] },
      packageManager: "npm",
    });
    for (const file of ["backend/src/server.ts", "backend/src/jobs/worker.ts", "backend/Dockerfile", "docker-compose.yml", "ops/nginx.conf", "frontend/package.json", "praxis.architecture.json"]) {
      expect(existsSync(path.join(cwd, "shop", file)), file).toBe(true);
    }
  }, 120_000);

  it("back navigation from the plan: a changed stack keeps valid answers and asks again what it invalidates", async () => {
    const cwd = freshDirectory();
    const session = praxis(["back-api", "--no-install", "--no-git"], cwd);
    await answer(session, ACTIVE("What are you building\\?"), `${KEYS.down}${KEYS.enter}`); // Backend only
    for (const question of [
      "Architecture",
      "Language and framework",
      "Authentication",
      "Authentication options",
      "Capabilities",
      "Infrastructure",
    ]) {
      await answer(session, ACTIVE(question), KEYS.enter);
    }
    // Docker (pre-ticked) and Railway.
    await answer(session, ACTIVE("Backend deploy targets"), `${KEYS.down}${KEYS.space}${KEYS.enter}`);
    await answer(session, ACTIVE("Package manager"), KEYS.enter);
    // Create, then Change: project name, what you are building, architecture, language and framework.
    await answer(session, ACTIVE("Create this project\\?"), `${KEYS.down.repeat(4)}${KEYS.enter}`);
    await answer(session, ACTIVE("Language and framework"), `${KEYS.down.repeat(2)}${KEYS.enter}`); // Go + Gin
    // Railway's project file needs Node, which a Gin backend on its own does not have: asked again, with the reason.
    await session.waitFor(/Backend deploy targets: asked again because Railway is no longer available\./);
    await answer(session, ACTIVE("Backend deploy targets"), KEYS.enter);
    await answer(session, ACTIVE("Create this project\\?"), KEYS.enter);
    expect(await exitOf(session, 60_000)).toBe(0);
    const config = JSON.parse(readFileSync(path.join(cwd, "back-api", "praxis.config.json"), "utf8"));
    expect(config).toMatchObject({
      shape: "backend",
      backend: {
        architecture: "server",
        stack: "gin",
        auth: { provider: "jwt" },
        // Kept from before the change: still valid on Gin.
        capabilities: { requested: ["redis-cache", "background-jobs", "sentry", "prometheus", "opentelemetry", "nginx"] },
        deployment: ["docker"],
      },
    });
    // A Gin backend on its own has no Node parts.
    expect(config.packageManager).toBeUndefined();
    expect(existsSync(path.join(cwd, "back-api", "cmd", "api", "main.go"))).toBe(true);
  }, 120_000);

  it("the serverless path, with back navigation from the plan to another platform", async () => {
    const cwd = freshDirectory();
    const session = praxis(["--no-install", "--no-git"], cwd);
    await answer(session, ACTIVE("Project name"), `notes${KEYS.enter}`);
    await answer(session, ACTIVE("What are you building\\?"), KEYS.enter); // Full-stack
    await answer(session, ACTIVE("Architecture"), `${KEYS.down}${KEYS.enter}`); // Serverless
    for (const question of [
      "Serverless platform", // Convex, recommended
      "Authentication", // platform auth, recommended
      "Authentication options",
      "Capabilities", // only the ones that apply to the platform; none pre-ticked
      "Environments", // dev and prod, locked
      "Frontend framework",
      "Frontend language",
      "Design",
      "Frontend deploy targets",
      "Package manager",
    ]) {
      await answer(session, ACTIVE(question), KEYS.enter);
    }
    await session.waitFor(/◇\s+Plan[\s\S]*serverless\.convex/, 30_000);
    const convexScreen = session.output();
    // The serverless questions were asked, the server ones were not.
    expect(convexScreen).not.toMatch(/◇\s+Language and framework/);
    expect(convexScreen).not.toMatch(/◇\s+Infrastructure/);
    expect(convexScreen).toMatch(/◇\s+Environments/);
    // Create, then Change: project name, what you are building, architecture, platform.
    await answer(session, ACTIVE("Create this project\\?"), `${KEYS.down.repeat(4)}${KEYS.enter}`);
    await answer(session, ACTIVE("Serverless platform"), `${KEYS.down}${KEYS.enter}`); // Supabase
    await session.waitFor(/◇\s+Plan[\s\S]*serverless\.supabase/, 30_000);
    await answer(session, ACTIVE("Create this project\\?"), KEYS.enter);
    expect(await exitOf(session, 60_000)).toBe(0);
    const config = JSON.parse(readFileSync(path.join(cwd, "notes", "praxis.config.json"), "utf8"));
    expect(config).toMatchObject({
      schemaVersion: 4,
      shape: "fullstack",
      // The answers made before the change are kept: platform auth, no capabilities, dev and prod.
      backend: { architecture: "serverless", platform: "supabase", auth: { provider: "platform" }, capabilities: { requested: [] }, environments: ["dev", "prod"] },
      frontend: { framework: "next", language: "typescript" },
      packageManager: "npm",
    });
    expect(config.backend.stack).toBeUndefined();
    expect(existsSync(path.join(cwd, "notes", "supabase", "config.toml"))).toBe(true);
    expect(existsSync(path.join(cwd, "notes", "convex"))).toBe(false);
  }, 150_000);

  it("Clerk on Supabase: what the validator refuses is shown disabled, with the reason", async () => {
    const cwd = freshDirectory();
    const session = praxis(["clerk-notes", "--no-install", "--no-git", "--dry-run"], cwd);
    await answer(session, ACTIVE("What are you building\\?"), KEYS.enter); // Full-stack
    await answer(session, ACTIVE("Architecture"), `${KEYS.down}${KEYS.enter}`); // Serverless
    await answer(session, ACTIVE("Serverless platform"), `${KEYS.down}${KEYS.enter}`); // Supabase
    await answer(session, ACTIVE("Authentication"), `${KEYS.down}${KEYS.enter}`); // Clerk
    await session.waitFor(/Clerk includes social sign-in/);
    await answer(session, ACTIVE("Authentication options"), KEYS.enter);
    await session.waitFor(/Search keys its documents/);
    await answer(session, ACTIVE("Capabilities"), KEYS.enter);
    await answer(session, ACTIVE("Environments"), KEYS.enter);
    await session.waitFor(/Clerk on Supabase needs a frontend/);
    for (const question of ["Frontend framework", "Frontend language", "Design", "Frontend deploy targets", "Package manager"]) {
      await answer(session, ACTIVE(question), KEYS.enter);
    }
    await session.waitFor(/◇\s+Plan[\s\S]*auth\.clerk/, 30_000);
    await answer(session, ACTIVE("Finish the dry run\\?"), KEYS.enter);
    expect(await exitOf(session, 60_000)).toBe(0);
    // A dry run writes nothing.
    expect(readdirSync(cwd)).toEqual([]);
  }, 120_000);

  it("shows the plan before writing; stopping there writes nothing and exits 130", async () => {
    const cwd = freshDirectory();
    const session = praxis(["plan-app", "--no-install", "--no-git"], cwd);
    await answer(session, ACTIVE("What are you building\\?"), `${KEYS.down.repeat(2)}${KEYS.enter}`); // Frontend only
    await answer(session, ACTIVE("Frontend framework"), `${KEYS.down.repeat(2)}${KEYS.enter}`); // Vue
    await answer(session, ACTIVE("Frontend language"), KEYS.enter);
    await answer(session, ACTIVE("Design"), KEYS.enter); // Starter page (a hero ships for Vue too)
    await answer(session, ACTIVE("Frontend deploy targets"), KEYS.enter);
    await answer(session, ACTIVE("Package manager"), KEYS.enter);
    await session.waitFor(/◇\s+Plan/, 30_000);
    // Up from the first option wraps to the last one: "No, stop here".
    await answer(session, ACTIVE("Create this project\\?"), `${KEYS.up}${KEYS.enter}`);
    expect(await exitOf(session)).toBe(130);
    const output = session.output();
    expect(output).toMatch(/frontend\.vue\s+Vue app/);
    expect(output).toContain("Nothing was written.");
    expect(readdirSync(cwd)).toEqual([]);
  }, 60_000);

  it("a quick run reports each step with its time and ends with copyable next steps", async () => {
    const cwd = freshDirectory();
    const session = praxis(["fast-app", "--quick", "--no-install", "--no-git"], cwd, { NO_COLOR: "1" });
    expect(await exitOf(session)).toBe(0);
    const output = session.output();
    expect(output).toMatch(/Creating[\s\S]*Project\s+Full-stack, TypeScript/);
    expect(output).toMatch(/◇ {2}Generated \d+ files in fast-app {2}\d+\.\ds/);
    expect(output).toMatch(/fast-app is ready \(\d+\.\ds\)/);
    // The finish card comes after the frame, one command per line with no border.
    expect(output).toMatch(/\n {2}Start it\n {4}cd fast-app\n/);
    expect(output).toMatch(/\n {4}npm run dev\n/);
    expect(output).toMatch(/\n {2}Next 3 commands\n {4}praxiflow /);
    expect(existsSync(path.join(cwd, "fast-app", "praxis.config.json"))).toBe(true);
  }, 60_000);

  /** A folder with a fake npm (and node) first on PATH. */
  function fakeNpm(script: string): Record<string, string> {
    const bin = mkdtempSync(path.join(workspace, "bin-"));
    const npm = path.join(bin, "npm");
    writeFileSync(npm, `#!/bin/sh\nif [ "$1" = "--version" ]; then echo 10.9.2; exit 0; fi\n${script}\n`);
    chmodSync(npm, 0o755);
    return { PATH: `${bin}${path.delimiter}${process.env.PATH ?? ""}` };
  }

  it("a failed install shows the tool's last lines and the command that finishes the setup", async () => {
    const cwd = freshDirectory();
    const env = fakeNpm(
      'i=1; while [ $i -le 30 ]; do echo "fetch package-$i"; i=$((i+1)); done\n' +
        'echo "npm error notarget No matching version found for left-pad@99.0.0." >&2\nexit 1',
    );
    const session = praxis(["broken-app", "--quick", "--no-git"], cwd, env);
    // Exit code 5: a step after generation failed; the project is kept (spec 11.5).
    expect(await exitOf(session)).toBe(5);
    const output = session.output();
    expect(output).toMatch(/npm install failed {2}after \d+\.\ds/);
    expect(output).toContain("Last lines from npm install:");
    expect(output).toContain("npm error notarget No matching version found for left-pad@99.0.0.");
    expect(output).toContain("fetch package-30");
    expect(output).toContain("The project was generated and kept in broken-app. To finish setting it up, run:");
    expect(output).toContain("cd broken-app && npm install");
    expect(existsSync(path.join(cwd, "broken-app", "praxis.config.json"))).toBe(true);
  }, 60_000);

  it("Ctrl-C during the install keeps the project and says how to finish", async () => {
    const cwd = freshDirectory();
    const env = fakeNpm('echo "resolving"; sleep 20');
    const session = praxis(["slow-app", "--quick", "--no-git"], cwd, env);
    await session.waitFor(/Installing dependencies \(npm install\)/);
    await new Promise((resolve) => setTimeout(resolve, 500));
    session.write(KEYS.ctrlC);
    expect(await exitOf(session)).toBe(130);
    const output = session.output();
    expect(output).toContain("Stopped while running npm install");
    expect(output).toContain("The project is kept in slow-app. To finish setting it up, run:");
    expect(output).toContain("cd slow-app && npm install");
    expect(existsSync(path.join(cwd, "slow-app", "praxis.config.json"))).toBe(true);
  }, 60_000);
});
