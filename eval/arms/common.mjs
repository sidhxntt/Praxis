// Shared by the arm setups: running commands, git, and the launch descriptors
// the grader starts an application with.

import { mkdirSync, writeFileSync } from "node:fs";
import { spawn } from "node:child_process";

/** Runs a command and resolves with its result; never throws on a non-zero exit. */
export function run(command, args, { cwd, env, timeoutMs = 15 * 60_000 } = {}) {
  return new Promise((resolve) => {
    const child = spawn(command, args, { cwd, env: env ? { ...process.env, ...env } : process.env, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.on("error", (error) => { clearTimeout(timer); resolve({ code: 127, stdout, stderr: `${stderr}${error.message}` }); });
    child.on("close", (code) => { clearTimeout(timer); resolve({ code: code ?? 1, stdout, stderr }); });
  });
}

export async function mustRun(command, args, options = {}) {
  const result = await run(command, args, options);
  if (result.code !== 0) throw new Error(`${command} ${args.join(" ")} failed (${result.code}):\n${result.stderr.slice(-2000) || result.stdout.slice(-2000)}`);
  return result;
}

/** A git repository with one commit, so a diff against the starting state is possible. */
export async function initRepository(repo, message) {
  mkdirSync(repo, { recursive: true });
  await mustRun("git", ["init", "--quiet", "--initial-branch=main"], { cwd: repo });
  await mustRun("git", ["config", "user.email", "evaluation@praxis.invalid"], { cwd: repo });
  await mustRun("git", ["config", "user.name", "Praxis evaluation"], { cwd: repo });
  await mustRun("git", ["add", "--all"], { cwd: repo });
  const committed = await run("git", ["commit", "--quiet", "--allow-empty", "--message", message], { cwd: repo });
  if (committed.code !== 0) throw new Error(`git commit failed: ${committed.stderr}`);
  const head = await mustRun("git", ["rev-parse", "HEAD"], { cwd: repo });
  return head.stdout.trim();
}

/**
 * How the grader starts an application that has no database: install if the
 * project declares dependencies, build if it has a build script, then `npm
 * start`. Every arm obeys the same contract, which the task prompt states.
 */
export function nodeLaunch({ packageManager = "npm", healthPath = "/api/v1/health/live" } = {}) {
  const pm = packageManager;
  return {
    steps: [
      // --include=dev / --prod=false: the run sets NODE_ENV=production, which would
      // otherwise leave out the type definitions the build needs.
      { name: "install", command: pm === "pnpm" ? ["pnpm", "install", "--frozen-lockfile", "--prod=false"] : [pm, "install", "--include=dev", "--no-audit", "--no-fund"], optional: true, timeoutSeconds: 600 },
      { name: "build", command: [pm, "run", "build", "--if-present"], optional: true, timeoutSeconds: 900 },
    ],
    start: { command: [pm, "start"] },
    env: { NODE_ENV: "production", PORT: "{{port}}" },
    healthPath,
    readyTimeoutSeconds: 120,
    database: null,
  };
}

/** The same, for a project that needs PostgreSQL and applies migrations first. */
export function postgresLaunch({ migrate = ["npm", "run", "migrate"], healthPath = "/api/v1/health/live", env = {} } = {}) {
  return {
    steps: [
      { name: "install", command: ["npm", "install", "--include=dev", "--no-audit", "--no-fund"], optional: true, timeoutSeconds: 900 },
      { name: "build", command: ["npm", "run", "build"], optional: false, timeoutSeconds: 900 },
      { name: "migrate", command: migrate, optional: false, timeoutSeconds: 600 },
    ],
    start: { command: ["npm", "start"] },
    env: {
      NODE_ENV: "production",
      PORT: "{{port}}",
      DATABASE_URL: "{{databaseUrl}}",
      ...env,
    },
    healthPath,
    readyTimeoutSeconds: 180,
    database: { kind: "postgres" },
  };
}

/** Writes a file the agent will see (a note about the task's environment). */
export function writeNote(repo, name, text) {
  writeFileSync(`${repo}/${name}`, text);
}
