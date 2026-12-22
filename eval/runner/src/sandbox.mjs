// Where the agent runs: one clean container per run (the default), or the host.
//
// The container is the fair setting: the same image, the same tools and the
// same network for every arm. The host is allowed for --dry-run only, where no
// agent runs at all and the replay is deterministic.

import { existsSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { spawn } from "node:child_process";
import { CLAUDE_CODE_VERSION } from "./agent.mjs";
import { EVAL_ROOT } from "./paths.mjs";

export const SANDBOXES = ["docker", "host"];
export const IMAGE_TAG = `praxis-eval-runner:claude-${CLAUDE_CODE_VERSION}`;
export const DOCKERFILE = join(EVAL_ROOT, "runner", "docker", "Dockerfile");

function spawnAndCollect(command, args, { cwd, env, timeoutMs, onLine }) {
  return new Promise((resolve) => {
    const started = Date.now();
    const child = spawn(command, args, { cwd, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"] });
    let stdout = "";
    let stderr = "";
    let rest = "";
    child.stdout.on("data", (chunk) => {
      stdout += chunk;
      if (!onLine) return;
      rest += chunk;
      const lines = rest.split("\n");
      rest = lines.pop() ?? "";
      for (const line of lines) if (line.trim() !== "") onLine(line);
    });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    const timer = setTimeout(() => child.kill("SIGKILL"), timeoutMs);
    child.on("error", (error) => { clearTimeout(timer); resolve({ code: 127, stdout, stderr: `${stderr}${error.message}`, durationMs: Date.now() - started }); });
    child.on("close", (code) => { clearTimeout(timer); resolve({ code: code ?? 1, stdout, stderr, durationMs: Date.now() - started }); });
  });
}

/** Builds the runner image (cached by tag; the base image is pinned by digest). */
export async function buildImage({ log = () => {} } = {}) {
  if (!existsSync(DOCKERFILE)) throw new Error(`${DOCKERFILE} does not exist`);
  log(`building ${IMAGE_TAG}`);
  const built = await spawnAndCollect("docker", [
    "build",
    "--tag", IMAGE_TAG,
    "--build-arg", `CLAUDE_CODE_VERSION=${CLAUDE_CODE_VERSION}`,
    "--file", DOCKERFILE,
    join(EVAL_ROOT, "runner", "docker"),
  ], { timeoutMs: 30 * 60_000 });
  if (built.code !== 0) throw new Error(`building the runner image failed:\n${built.stderr.slice(-2000)}`);
  return IMAGE_TAG;
}

/**
 * Runs one command in the chosen sandbox.
 *
 * @param {{ sandbox: "docker"|"host", command: string[], repo: string, env?: Record<string,string>, timeoutSeconds: number, name: string, memory?: string, onLine?: (line: string) => void, log?: (message: string) => void }} options
 */
export async function runInSandbox(options) {
  const log = options.log ?? (() => {});
  const timeoutMs = options.timeoutSeconds * 1000;
  if (options.sandbox === "host") {
    log(`host: ${options.command.join(" ").slice(0, 160)}`);
    return spawnAndCollect(options.command[0], options.command.slice(1), {
      cwd: options.repo,
      env: options.env,
      timeoutMs,
      onLine: options.onLine,
    });
  }

  const name = options.name.toLowerCase().replace(/[^a-z0-9_.-]/g, "-");
  const args = [
    "run", "--rm",
    "--name", name,
    "--volume", `${options.repo}:/workspace`,
    "--workdir", "/workspace",
    "--memory", options.memory ?? "4g",
    "--cpus", "2",
  ];
  for (const key of Object.keys(options.env ?? {})) args.push("--env", key);
  args.push(IMAGE_TAG, ...options.command);
  log(`container ${name}: ${options.command.join(" ").slice(0, 160)}`);
  return spawnAndCollect("docker", args, { env: options.env, timeoutMs, onLine: options.onLine });
}

/** Writes an MCP configuration into the run folder for the container to read. */
export function writeMcpConfig(runDir, config) {
  const path = join(runDir, "mcp.json");
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`);
  return path;
}
