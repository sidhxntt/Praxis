import { spawn, spawnSync } from "node:child_process";
import type { BackgroundRunner, CommandResult, CommandRunner, CommandSpec, HttpGet, HttpRequest } from "./types";

/** Output kept per command; findings come from the end of it, where tools print summaries. */
const MAX_OUTPUT = 2 * 1024 * 1024;

/** Ten minutes: a cold Docker build or a large test suite stays under it. */
export const DEFAULT_TIMEOUT_MS = 10 * 60 * 1000;

/** Removes colour and cursor codes a tool may print even into a pipe. */
export function stripAnsi(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "").replace(/\u001b\][^\u0007]*\u0007/g, "");
}

/**
 * Runs a command with its output captured (stdout and stderr together). It
 * never rejects: a command that cannot start reports `error`, one that runs
 * too long is killed and reports `timedOut`.
 */
export const runCommand: CommandRunner = (spec: CommandSpec, options = {}) =>
  new Promise<CommandResult>((resolve) => {
    let output = "";
    let settled = false;
    const append = (chunk: Buffer) => {
      output += chunk.toString("utf8");
      if (output.length > MAX_OUTPUT) output = output.slice(output.length - MAX_OUTPUT);
    };
    const finish = (result: CommandResult) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve({ ...result, output: stripAnsi(output) });
    };
    const child = spawn(spec.command, spec.args, {
      cwd: spec.cwd,
      shell: spec.shell === true,
      stdio: ["ignore", "pipe", "pipe"],
      // Tools print plain text into the pipe; CI=true also stops watch modes and prompts.
      env: { ...process.env, CI: process.env.CI ?? "true", FORCE_COLOR: "0", NO_COLOR: "1", ...spec.env },
    });
    const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
    const timer = setTimeout(() => {
      child.kill("SIGTERM");
      finish({ code: null, output: "", timedOut: true });
    }, timeoutMs);
    timer.unref?.();
    child.stdout?.on("data", append);
    child.stderr?.on("data", append);
    child.on("error", (error) => finish({ code: null, output: "", error: error.message }));
    child.on("close", (code) => finish({ code, output: "" }));
  });

/** GET with a timeout, for the runtime health checks. Never throws: a failed request has status 0. */
export const httpGet: HttpGet = async (url, timeoutMs) => {
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return { status: response.status, body: await response.text() };
  } catch (error) {
    return { status: 0, body: (error as Error).message };
  }
};

/** Any HTTP request with a timeout, for the capability probes. Never throws: a failed request has status 0. */
export const httpRequest: HttpRequest = async (url, options) => {
  try {
    const headers: Record<string, string> = { ...options.headers };
    // A probe may send a JSON body with another declared type (to check that it is refused).
    if (options.json !== undefined && !Object.keys(headers).some((name) => name.toLowerCase() === "content-type")) {
      headers["content-type"] = "application/json";
    }
    const response = await fetch(url, {
      method: options.method,
      headers,
      body: options.json === undefined ? undefined : JSON.stringify(options.json),
      redirect: options.followRedirects ? "follow" : "manual",
      signal: AbortSignal.timeout(options.timeoutMs),
    });
    const responseHeaders: Record<string, string> = {};
    response.headers.forEach((value, name) => {
      responseHeaders[name.toLowerCase()] = value;
    });
    return { status: response.status, body: await response.text(), headers: responseHeaders };
  } catch (error) {
    return { status: 0, body: (error as Error).message };
  }
};

/**
 * Whether `<tool> <args>` succeeds (`docker info`: the daemon answers), with
 * the first line of its output to explain a failure.
 */
export function toolReady(tool: string, args: readonly string[]): { ok: boolean; detail: string } {
  const result = spawnSync(tool, args, { encoding: "utf8", timeout: 30_000, stdio: ["ignore", "pipe", "pipe"] });
  if (result.error) return { ok: false, detail: result.error.message };
  const output = `${result.stderr ?? ""}\n${result.stdout ?? ""}`.trim();
  const first = output.split(/\r?\n/).find((line) => line.trim() !== "")?.trim();
  return { ok: result.status === 0, detail: first ?? `exit code ${result.status}` };
}

/** Starts a command in the background with its output kept; stop() sends SIGTERM. */
export const runBackground: BackgroundRunner = (spec: CommandSpec) => {
  let output = "";
  let done = false;
  const child = spawn(spec.command, spec.args, {
    cwd: spec.cwd,
    shell: spec.shell === true,
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, CI: process.env.CI ?? "true", FORCE_COLOR: "0", NO_COLOR: "1", ...spec.env },
  });
  const append = (chunk: Buffer) => {
    output += chunk.toString("utf8");
    if (output.length > MAX_OUTPUT) output = output.slice(output.length - MAX_OUTPUT);
  };
  child.stdout?.on("data", append);
  child.stderr?.on("data", append);
  child.on("error", (error) => {
    output += `\n${error.message}`;
    done = true;
  });
  child.on("close", () => {
    done = true;
  });
  return {
    stop() {
      if (!done) child.kill("SIGTERM");
    },
    exited: () => done,
    output: () => stripAnsi(output),
  };
};
