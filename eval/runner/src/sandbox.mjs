// Where the agent runs: one clean container per run (the default), or the host.
//
// The container is the fair setting: the same image, the same tools and the
// same network for every arm. The host is allowed for --dry-run only, where no
// agent runs at all and the replay is deterministic.

import { existsSync, writeFileSync } from "node:fs";
import { basename, dirname, join } from "node:path";
import { spawn } from "node:child_process";
import { CLAUDE_CODE_VERSION } from "./agent.mjs";
import { EVAL_ROOT, REPOSITORY_ROOT } from "./paths.mjs";

export const SANDBOXES = ["docker", "host"];
export const IMAGE_TAG = `praxis-eval-runner:claude-${CLAUDE_CODE_VERSION}`;
export const DOCKERFILE = join(EVAL_ROOT, "runner", "docker", "Dockerfile");

/** Where the run's MCP configuration is mounted inside the container. */
export const MCP_CONFIG_PATH = "/run/mcp.json";
/** Where the 2.0 build's praxiflow package is mounted inside the container. */
export const PRAXIS_CLI_ROOT = "/opt/praxis";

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

/** The container name a run uses: lowercase, and prefixed with the slice id. */
export const containerName = (name) => name.toLowerCase().replace(/[^a-z0-9_.-]/g, "-");

/**
 * The exact `docker run` argument list for one session. Exported so the wiring
 * — the repository, the MCP configuration and the Praxis package — can be
 * asserted without starting anything.
 *
 * @param {{ command: string[], repo: string, env?: Record<string,string>, name: string, memory?: string, mounts?: {source: string, target: string, readOnly?: boolean}[] }} options
 */
export function dockerRunArgs(options) {
  const args = [
    "run", "--rm",
    "--name", containerName(options.name),
    "--volume", `${options.repo}:/workspace`,
    "--workdir", "/workspace",
    "--memory", options.memory ?? "4g",
    "--cpus", "2",
  ];
  for (const mount of options.mounts ?? []) {
    args.push("--volume", `${mount.source}:${mount.target}${mount.readOnly === false ? "" : ":ro"}`);
  }
  for (const key of Object.keys(options.env ?? {})) args.push("--env", key);
  args.push(IMAGE_TAG, ...options.command);
  return args;
}

/**
 * Runs one command in the chosen sandbox.
 *
 * @param {{ sandbox: "docker"|"host", command: string[], repo: string, env?: Record<string,string>, timeoutSeconds: number, name: string, memory?: string, mounts?: {source: string, target: string, readOnly?: boolean}[], onLine?: (line: string) => void, log?: (message: string) => void }} options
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

  const args = dockerRunArgs(options);
  log(`container ${containerName(options.name)}: ${options.command.join(" ").slice(0, 160)}`);
  return spawnAndCollect("docker", args, { env: options.env, timeoutMs, onLine: options.onLine });
}

/**
 * How the Praxis MCP server is started **inside the container**, and the
 * read-only mounts that make it reachable there.
 *
 * 1.4.6 is on npm, so the container installs it the way any user would. The 2.0
 * build is not published, so its package is mounted at a fixed path — only the
 * files `cli/package.json` ships (`dist`, `templates`, `schema`,
 * `module-changelog.json`) plus the two `node_modules` folders that resolve its
 * five dependencies, in the same order Node resolves them on the host. The
 * agent therefore sees exactly the surface `npx praxiflow` would give it, and
 * none of the repository's source, tests or specs.
 *
 * @param {{ praxisVersion: string, cliEntry?: string }} options
 */
export function praxisMcpServer({ praxisVersion, cliEntry }) {
  if (praxisVersion !== "2.0") return { command: ["npx", "--yes", `praxiflow@${praxisVersion}`], mounts: [] };
  const entry = cliEntry ?? join(REPOSITORY_ROOT, "cli", "dist", "index.js");
  if (!existsSync(entry)) throw new Error(`${entry} does not exist: run npm run build:cli, or pass --praxis-cli`);
  const packageRoot = dirname(dirname(entry));
  const mounts = [];
  const mount = (source, target, { required = false } = {}) => {
    if (existsSync(source)) mounts.push({ source, target, readOnly: true });
    else if (required) throw new Error(`${source} does not exist: the 2.0 build cannot be mounted into the container`);
  };
  mount(dirname(entry), `${PRAXIS_CLI_ROOT}/dist`, { required: true });
  mount(join(packageRoot, "package.json"), `${PRAXIS_CLI_ROOT}/package.json`, { required: true });
  mount(join(packageRoot, "templates"), `${PRAXIS_CLI_ROOT}/templates`, { required: true });
  mount(join(packageRoot, "schema"), `${PRAXIS_CLI_ROOT}/schema`);
  mount(join(packageRoot, "module-changelog.json"), `${PRAXIS_CLI_ROOT}/module-changelog.json`);
  // Node walks up from /opt/praxis/dist, so these two resolve the dependencies
  // in the same order as cli/node_modules then the workspace root's.
  mount(join(packageRoot, "node_modules"), `${PRAXIS_CLI_ROOT}/node_modules`);
  mount(join(REPOSITORY_ROOT, "node_modules"), `/opt/node_modules`, { required: true });
  return { command: ["node", `${PRAXIS_CLI_ROOT}/dist/${basename(entry)}`], mounts };
}

/**
 * Writes an MCP configuration into the run folder and says where the container
 * reads it. Only `runDir/repo` is mounted at /workspace, so the file itself is
 * mounted read-only at a fixed path of its own.
 */
export function writeMcpConfig(runDir, config) {
  const path = join(runDir, "mcp.json");
  writeFileSync(path, `${JSON.stringify(config, null, 2)}\n`);
  return { path, containerPath: MCP_CONFIG_PATH, mount: { source: path, target: MCP_CONFIG_PATH, readOnly: true } };
}
