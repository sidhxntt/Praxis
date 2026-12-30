import { ChildProcess, spawn, spawnSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { readlinkSync } from "node:fs";
import { copyFile, lstat, mkdir, mkdtemp, rm, symlink } from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { EnvironmentError, EXIT_CODES } from "../cli/exitCodes";
import { stripAnsi } from "../verify/exec";
import { git, isEnvironmentFile } from "./repository";

/*
 * Where adopt runs a project's code: a copy of what is committed, in a
 * temporary folder, without any .env file, with an environment of its own and
 * a PostgreSQL that adopt starts and removes. So a run changes nothing in the
 * project, whether it ends or is interrupted, and the code cannot learn the
 * address of a real database from a file or from the caller's shell.
 * withWorkspace is the folder and the clean-up alone, for a stack whose
 * database is not a PostgreSQL container; withSandbox adds that.
 */

export interface RunResult {
  /** The exit code; null when it was stopped or could not start. */
  code: number | null;
  output: string;
  problem?: string;
}

export interface RunSpec {
  /** An executable with its arguments, or a command line for the shell when args is left out. */
  command: string;
  args?: string[];
  cwd: string;
  env: Record<string, string>;
  timeoutMs?: number;
}

const MAX_OUTPUT = 1024 * 1024;

/** What a child process gets from the caller's environment: nothing that could name a database or hold a secret. */
const INHERITED = /^(?:PATH|HOME|USER|LOGNAME|SHELL|LANG|LC_\w+|TZ|TMPDIR|TEMP|TMP|SYSTEMROOT|COMSPEC|PATHEXT|APPDATA|LOCALAPPDATA|USERPROFILE|SSL_CERT_\w+|NODE_EXTRA_CA_CERTS|HTTPS?_PROXY|NO_PROXY|COREPACK_HOME|XDG_\w+_HOME)$/i;

export function cleanEnvironment(env: NodeJS.ProcessEnv = process.env): Record<string, string> {
  const clean: Record<string, string> = { CI: "true", NO_COLOR: "1", FORCE_COLOR: "0", HUSKY: "0", COREPACK_ENABLE_DOWNLOAD_PROMPT: "0", PRISMA_HIDE_UPDATE_MESSAGE: "1" };
  for (const [name, value] of Object.entries(env)) if (value !== undefined && INHERITED.test(name)) clean[name] = value;
  return clean;
}

/** Where cloud tools and psql keep sign-ins of their own: pointed at nothing, so the code cannot fetch a real address with them. */
const NO_CREDENTIALS: Readonly<Record<string, string>> = {
  AWS_SHARED_CREDENTIALS_FILE: os.devNull,
  AWS_CONFIG_FILE: os.devNull,
  AWS_EC2_METADATA_DISABLED: "true",
  GOOGLE_APPLICATION_CREDENTIALS: os.devNull,
  CLOUDSDK_CONFIG: os.devNull,
  AZURE_CONFIG_DIR: os.devNull,
  PGPASSFILE: os.devNull,
  PGSERVICEFILE: os.devNull,
};

function start({ command, args, cwd, env }: RunSpec): ChildProcess {
  return spawn(command, args ?? [], {
    cwd,
    env,
    shell: args === undefined,
    stdio: ["ignore", "pipe", "pipe"],
    // A group of its own, so what npm starts is stopped with it.
    detached: process.platform !== "win32",
  });
}

function stop(child: ChildProcess, signal: NodeJS.Signals = "SIGTERM"): void {
  if (child.pid === undefined) return;
  try {
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(child.pid), "/t", "/f"], { stdio: "ignore" });
    else process.kill(-child.pid, signal);
  } catch {
    // It has ended.
  }
}

function collect(child: ChildProcess): () => string {
  let output = "";
  const append = (chunk: Buffer) => {
    output = (output + chunk.toString("utf8")).slice(-MAX_OUTPUT);
  };
  child.stdout?.on("data", append);
  child.stderr?.on("data", append);
  return () => stripAnsi(output);
}

/** Runs a command to its end. */
const run = (spec: RunSpec): Promise<RunResult> =>
  new Promise((resolve) => {
    const child = start(spec);
    const output = collect(child);
    let problem: string | undefined;
    const forget = running.add(() => stop(child, "SIGKILL"));
    const timer = setTimeout(() => {
      problem = "it did not finish in time";
      stop(child, "SIGKILL");
    }, spec.timeoutMs ?? 10 * 60_000);
    const finish = (code: number | null) => {
      clearTimeout(timer);
      forget();
      resolve({ code, output: output(), ...(problem ? { problem } : {}) });
    };
    child.on("error", (error) => {
      problem = error.message;
      finish(null);
    });
    child.on("close", finish);
  });

/** What must be undone when the run is interrupted. */
const running = {
  undo: new Set<() => void>(),
  add(undo: () => void): () => void {
    this.undo.add(undo);
    return () => this.undo.delete(undo);
  },
};

export interface Sandbox {
  /** The copy of the committed project. */
  copy: string;
  /** Where the commands run: the copy, or SandboxOptions.folder of it. */
  directory: string;
  /** The environment for the project's own commands, with every database variable set to `database`. */
  env(database: string, extra?: Record<string, string>): Record<string, string>;
  /** Addresses of empty databases: one for the project's tests, two for runs of the behaviour tests. */
  databases: { tests: string; behaviour: string; again: string };
  run(command: string | string[], env: Record<string, string>, timeoutMs?: number): Promise<RunResult>;
}

export interface SandboxOptions {
  image: string;
  /** Names of the variables that hold a database address. */
  databaseVariables: readonly string[];
  /** Test values for the project's other variables. */
  environment: Readonly<Record<string, string>>;
  /** The backend's folder in the project, when it is not the project itself. */
  folder?: string;
  /** The end of every database address, for a driver that needs one: "?sslmode=disable". */
  query?: string;
}

export interface Workspace {
  /** A temporary folder, removed at the end. */
  parent: string;
  /** Runs a tool of adopt's own, such as docker. It is not the project's code, so it keeps the caller's environment (DOCKER_HOST, contexts). */
  tool(command: string, args: string[], timeoutMs?: number): Promise<RunResult>;
  /** Runs a command of the project, in the copy. */
  run(command: string | string[], cwd: string, env: Record<string, string>, timeoutMs?: number): Promise<RunResult>;
  /** What must be undone, without waiting, when the run is interrupted. */
  onInterrupt(undo: () => void): void;
  /** Copies the committed project into the folder and returns where it is. */
  copy(root: string): Promise<string>;
}

/** Makes a temporary folder, calls `use`, then removes it, whatever happened. */
export async function withWorkspace<T>(use: (workspace: Workspace) => Promise<T>): Promise<T> {
  const parent = await mkdtemp(path.join(os.tmpdir(), "praxis-adopt-run-"));
  const undos: Array<() => void> = [];
  const signals: NodeJS.Signals[] = ["SIGINT", "SIGTERM", "SIGHUP"];
  const interrupted = () => {
    for (const undo of [...running.undo, ...undos]) undo();
    spawnSync(process.execPath, ["-e", "require('node:fs').rmSync(process.argv[1], { recursive: true, force: true })", parent], { stdio: "ignore" });
    process.exit(EXIT_CODES.interrupted);
  };
  for (const signal of signals) process.once(signal, interrupted);
  try {
    return await use({
      parent,
      tool: (command, args, timeoutMs) => run({ command, args, cwd: parent, env: process.env as Record<string, string>, timeoutMs }),
      run: (command, cwd, env, timeoutMs) => run({ ...(typeof command === "string" ? { command } : { command: command[0], args: command.slice(1) }), cwd, env, timeoutMs }),
      onInterrupt: (undo) => { undos.push(undo); },
      async copy(root) {
        const directory = path.join(parent, path.basename(root));
        await copyCommitted(root, directory);
        return directory;
      },
    });
  } finally {
    await rm(parent, { recursive: true, force: true, maxRetries: 3 });
    for (const signal of signals) process.off(signal, interrupted);
  }
}

/** The environment of the project's own commands, without a database: nothing of the caller's that could name one or hold a secret. */
export const projectEnvironment = (values: Readonly<Record<string, string>>): Record<string, string> => ({ ...cleanEnvironment(), ...NO_CREDENTIALS, ...values });

/** Copies the project, starts PostgreSQL, calls `use`, then removes both, whatever happened. */
export async function withSandbox<T>(root: string, options: SandboxOptions, use: (sandbox: Sandbox) => Promise<T>): Promise<T> {
  return withWorkspace(async (workspace) => {
    const container = `praxis-adopt-${process.pid}-${randomBytes(4).toString("hex")}`;
    const docker = (args: string[], timeoutMs?: number) => workspace.tool("docker", args, timeoutMs);
    workspace.onInterrupt(() => spawnSync("docker", ["rm", "--force", "--volumes", container], { stdio: "ignore" }));
    try {
      const password = randomBytes(16).toString("hex");
      const started = await docker(["run", "--detach", "--rm", "--name", container, "--publish", "127.0.0.1::5432", "--env", "POSTGRES_USER=app", "--env", `POSTGRES_PASSWORD=${password}`, "--env", "POSTGRES_DB=behaviour", options.image]);
      if (started.code !== 0) {
        throw new EnvironmentError(`required tools are missing: adopt runs the application against a PostgreSQL of its own in Docker, and docker run failed: ${(started.problem ?? started.output.trim().split("\n").pop()) || "no output"}\nStart Docker and run the command again. Nothing was changed.`);
      }
      for (let attempt = 0; ; attempt += 1) {
        // Over TCP: the image's set-up server answers on its socket only, then restarts.
        if ((await docker(["exec", container, "pg_isready", "--host", "127.0.0.1", "--username", "app"])).code === 0) break;
        if (attempt === 60) throw new EnvironmentError(`PostgreSQL (${options.image}) did not start within a minute: ${(await docker(["logs", "--tail", "5", container])).output}`);
        await pause(1000);
      }
      for (const name of ["tests", "again"]) await docker(["exec", container, "createdb", "--host", "127.0.0.1", "--username", "app", name]);
      const published = await docker(["port", container, "5432"]);
      const port = /:(\d+)\s*$/m.exec(published.output)?.[1];
      if (!port) throw new EnvironmentError(`Docker published no port for PostgreSQL: ${published.output.trim()}`);
      const address = (name: string) => `postgresql://app:${password}@127.0.0.1:${port}/${name}${options.query ?? ""}`;

      const copy = await workspace.copy(root);
      const directory = path.join(copy, options.folder ?? "");
      return await use({
        copy,
        directory,
        databases: { tests: address("tests"), behaviour: address("behaviour"), again: address("again") },
        env: (database, extra) => ({ ...projectEnvironment(options.environment), ...databaseEnvironment(database, options.databaseVariables), ...extra }),
        run: (command, env, timeoutMs) => workspace.run(command, directory, env, timeoutMs),
      });
    } finally {
      await docker(["rm", "--force", "--volumes", container]);
    }
  });
}

/** Every way PostgreSQL clients are told where to connect, set to the one database. */
function databaseEnvironment(address: string, variables: readonly string[]): Record<string, string> {
  const url = new URL(address);
  const parts: Record<string, string> = { HOST: url.hostname, PORT: url.port, USER: url.username, USERNAME: url.username, PASSWORD: url.password, PASS: url.password, NAME: url.pathname.slice(1), DATABASE: url.pathname.slice(1), DB: url.pathname.slice(1) };
  const env: Record<string, string> = Object.fromEntries(variables.map((name) => [name, address]));
  for (const [part, value] of Object.entries(parts)) {
    env[`PG${part}`] = value;
    for (const prefix of ["DB", "DATABASE", "POSTGRES"]) env[`${prefix}_${part}`] = value;
  }
  return env;
}

/** Copies the committed files. A .env file is left out even when it is committed. */
async function copyCommitted(root: string, target: string): Promise<void> {
  await mkdir(target, { recursive: true });
  for (const file of git(root, "ls-files", "-z").output.split("\0").filter(Boolean)) {
    if (isEnvironmentFile(file)) continue;
    const from = path.join(root, file);
    const to = path.join(target, file);
    const stats = await lstat(from).catch(() => undefined);
    if (!stats || stats.isDirectory()) continue;
    await mkdir(path.dirname(to), { recursive: true });
    if (!stats.isSymbolicLink()) await copyFile(from, to);
    // A link out of the project would reach the real files, a .env among them.
    else if (inside(root, path.resolve(path.dirname(from), readlinkSync(from)))) await symlink(readlinkSync(from), to);
  }
}

function inside(root: string, target: string): boolean {
  const relative = path.relative(root, target);
  return relative !== ".." && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
}

export const pause = (milliseconds: number) => new Promise<void>((resolve) => { setTimeout(resolve, milliseconds); });

/* ---------------------------------------------------------- the application */

export async function freePort(): Promise<number> {
  const server = net.createServer();
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const { port } = server.address() as net.AddressInfo;
  await new Promise((resolve) => server.close(resolve));
  return port;
}

export function answers(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: "localhost" });
    const finish = (value: boolean) => {
      socket.destroy();
      resolve(value);
    };
    socket.once("connect", () => finish(true));
    socket.once("error", () => finish(false));
    socket.setTimeout(1000, () => finish(false));
  });
}

/** Starts the application and calls `use` once its port answers. `problem` says why it did not. */
export async function withApplication<T>(spec: RunSpec, port: number, use: () => Promise<T>): Promise<{ value?: T; problem?: string; output: string }> {
  const child = start(spec);
  const output = collect(child);
  let ended: string | undefined;
  child.on("error", (error) => { ended = error.message; });
  const closed = new Promise<void>((resolve) => {
    child.on("close", (code) => {
      ended ??= `it exited with code ${code}`;
      resolve();
    });
  });
  const forget = running.add(() => stop(child, "SIGKILL"));
  try {
    const deadline = Date.now() + (spec.timeoutMs ?? 60_000);
    while (!(await answers(port))) {
      if (ended) return { problem: ended, output: output() };
      if (Date.now() > deadline) return { problem: `nothing listened on port ${port} within a minute`, output: output() };
      await pause(200);
    }
    return { value: await use(), output: output() };
  } finally {
    stop(child);
    const killer = setTimeout(() => stop(child, "SIGKILL"), 5000);
    if (child.pid !== undefined) await closed;
    clearTimeout(killer);
    forget();
  }
}

export interface SeenRequest {
  method: string;
  path: string;
  status: number;
  headers: http.IncomingHttpHeaders;
  /** The whole body, once it has arrived; undefined when it was cut off or is larger than 8 MB. */
  body?: Buffer;
}

/** A local address that passes each request to the application and notes it, so what the tests cover is seen, not claimed. */
export async function withRecorder<T>(port: number, use: (address: string, seen: SeenRequest[]) => Promise<T>): Promise<T> {
  const seen: SeenRequest[] = [];
  return withServer((request, response) => {
    // The lenient parser takes what browsers and proxies take: on Python 3.14, gunicorn ends the headers of its own error page with a bare line break.
    const forward = http.request({ host: "localhost", port, method: request.method, path: request.url, headers: request.headers, insecureHTTPParser: true }, (answer) => {
      const entry: SeenRequest = { method: request.method ?? "GET", path: new URL(request.url ?? "/", "http://localhost").pathname, status: answer.statusCode ?? 0, headers: answer.headers };
      seen.push(entry);
      const chunks: Buffer[] = [];
      let size = 0;
      answer.on("data", (chunk: Buffer) => { if ((size += chunk.length) <= 8 * 1024 * 1024) chunks.push(chunk); });
      answer.on("end", () => { if (size <= 8 * 1024 * 1024) entry.body = Buffer.concat(chunks); });
      response.writeHead(answer.statusCode ?? 502, answer.rawHeaders);
      answer.pipe(response);
    });
    forward.on("error", () => {
      if (!response.headersSent) response.writeHead(502);
      response.end();
    });
    request.pipe(forward);
  }, (address) => use(address, seen));
}

/** A local address that gives every request the same wrong answer. */
export function withWrongAnswers<T>(use: (address: string) => Promise<T>): Promise<T> {
  return withServer((request, response) => {
    request.resume();
    response.writeHead(418);
    response.end();
  }, use);
}

async function withServer<T>(handler: http.RequestListener, use: (address: string) => Promise<T>): Promise<T> {
  const server = http.createServer(handler);
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    return await use(`http://127.0.0.1:${(server.address() as net.AddressInfo).port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}
