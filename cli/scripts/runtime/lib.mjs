// Process, HTTP and file helpers shared by the runtime verification scripts.

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createWriteStream } from "node:fs";
import { readdir, readFile, stat } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const cliRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

const isWindows = process.platform === "win32";

export function log(message) {
  process.stdout.write(`${message}\n`);
}

/** Runs a command to completion, streaming its output. Rejects on a non-zero exit. */
export function run(executable, args, { cwd, env, timeout = 20 * 60_000, quiet = false } = {}) {
  return new Promise((resolve, reject) => {
    if (!quiet) log(`$ ${[executable, ...args].join(" ")}${cwd ? `   (in ${cwd})` : ""}`);
    const child = spawn(executable, args, {
      cwd,
      env: { ...process.env, ...env },
      stdio: quiet ? ["ignore", "pipe", "pipe"] : "inherit",
      shell: isWindows,
    });
    let output = "";
    child.stdout?.on("data", (chunk) => { output += chunk; });
    child.stderr?.on("data", (chunk) => { output += chunk; });
    const timer = setTimeout(() => child.kill("SIGKILL"), timeout);
    child.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once("close", (code, signal) => {
      clearTimeout(timer);
      if (code === 0) resolve(output);
      else reject(new Error(`${executable} ${args.join(" ")} exited with ${code ?? signal}${quiet && output ? `\n${output.slice(-4000)}` : ""}`));
    });
  });
}

/** Runs a command and returns its exit code and combined output without throwing. */
export function capture(executable, args, { cwd, env, timeout = 120_000 } = {}) {
  return new Promise((resolve) => {
    const child = spawn(executable, args, {
      cwd, env: { ...process.env, ...env }, stdio: ["ignore", "pipe", "pipe"], shell: isWindows,
    });
    let output = "";
    child.stdout.on("data", (chunk) => { output += chunk; });
    child.stderr.on("data", (chunk) => { output += chunk; });
    const timer = setTimeout(() => child.kill("SIGKILL"), timeout);
    child.once("error", (error) => {
      clearTimeout(timer);
      resolve({ code: -1, output: String(error) });
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      resolve({ code, output });
    });
  });
}

/**
 * Starts a long-running process (a server) with its output written to a log
 * file. stop() sends SIGTERM to the whole process group, then SIGKILL.
 */
export function startProcess(name, executable, args, { cwd, env, logFile }) {
  log(`$ ${[executable, ...args].join(" ")}   (background: ${name}, log ${logFile})`);
  const out = createWriteStream(logFile, { flags: "a" });
  const child = spawn(executable, args, {
    cwd,
    env: { ...process.env, ...env },
    stdio: ["ignore", "pipe", "pipe"],
    detached: !isWindows,
    shell: isWindows,
  });
  child.stdout.pipe(out);
  child.stderr.pipe(out);
  const state = { exited: false, code: undefined };
  const closed = new Promise((resolve) => {
    child.once("close", (code, signal) => {
      state.exited = true;
      state.code = code ?? signal;
      resolve();
    });
    child.once("error", (error) => {
      state.exited = true;
      state.code = String(error);
      resolve();
    });
  });
  const signal = (value) => {
    try {
      if (isWindows) child.kill(value);
      else process.kill(-child.pid, value);
    } catch {
      // Already gone.
    }
  };
  return {
    name,
    logFile,
    state,
    async stop() {
      if (state.exited) return;
      signal("SIGTERM");
      const timeout = new Promise((resolve) => setTimeout(resolve, 10_000));
      await Promise.race([closed, timeout]);
      if (!state.exited) {
        signal("SIGKILL");
        await Promise.race([closed, new Promise((resolve) => setTimeout(resolve, 5_000))]);
      }
      out.end();
    },
  };
}

export async function tail(file, lines = 60) {
  try {
    return (await readFile(file, "utf8")).split("\n").slice(-lines).join("\n");
  } catch {
    return "";
  }
}

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Retries a network-bound step (package installs) once after a pause. A version
 * published minutes ago can be missing from a registry mirror for a short while.
 */
export async function retry(action, { attempts = 2, delay = 30_000 } = {}) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await action();
    } catch (error) {
      if (attempt >= attempts) throw error;
      log(`attempt ${attempt} failed (${String(error?.message ?? error).split("\n")[0]}); retrying in ${delay / 1000}s`);
      await sleep(delay);
    }
  }
}

/** Requests a URL. Never throws; a connection error is status 0. */
export async function request(url, { method = "GET", headers = {}, body, timeout = 10_000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    const response = await fetch(url, {
      method,
      headers: body === undefined ? headers : { "content-type": "application/json", ...headers },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
      redirect: "manual",
    });
    const text = await response.text();
    let json;
    try {
      json = JSON.parse(text);
    } catch {
      json = undefined;
    }
    return { status: response.status, headers: response.headers, text, json };
  } catch (error) {
    return { status: 0, headers: new Headers(), text: String(error?.cause ?? error), json: undefined };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Polls a URL until it answers with the expected status. Fails early when the
 * server process has exited, and reports the last answer on timeout.
 */
export async function waitForHttp(url, { status = 200, timeout = 120_000, server } = {}) {
  const deadline = Date.now() + timeout;
  let last;
  while (Date.now() < deadline) {
    // A launcher that hands the server to a background process exits with 0 (astro preview does without a TTY).
    if (server?.state.exited && !(server.daemonizes && server.state.code === 0)) {
      throw new Error(`${server.name} exited with ${server.state.code} before ${url} answered\n${await tail(server.logFile)}`);
    }
    last = await request(url, { timeout: 5_000 });
    if (last.status === status) return last;
    await sleep(1_000);
  }
  throw new Error(`${url} did not answer ${status} within ${timeout / 1000}s (last: ${last?.status} ${last?.text?.slice(0, 300)})${server ? `\n${await tail(server.logFile)}` : ""}`);
}

/** Resolves a TCP port nobody is listening on right now. */
export function freePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

/** Whether a loopback TCP port can be listened on right now. */
export function portIsFree(port) {
  return new Promise((resolve) => {
    const server = net.createServer();
    server.unref();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
  });
}

export function tcpOpen(host, port, timeout = 2_000) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port });
    const done = (value) => {
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(timeout, () => done(false));
    socket.once("connect", () => done(true));
    socket.once("error", () => done(false));
  });
}

/**
 * Starts an HTTP/1.1 request whose headers go out at once and whose body waits for
 * `finish()`. The server holds the request in flight meanwhile, and a framework that
 * reads the whole body before routing (Django's ASGI handler) only answers once it
 * arrives: the answer reflects the server's state at `finish()`, not at connect.
 * `finish()` resolves with `{ status, text, json }`; status 0 means the connection
 * closed without a response.
 */
export function heldRequest(url, { method = "GET", body = "{}", timeout = 60_000 } = {}) {
  const target = new URL(url);
  const payload = Buffer.from(body);
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host: target.hostname, port: Number(target.port) });
    const chunks = [];
    let ended;
    const closed = new Promise((done) => { ended = done; });
    socket.on("data", (chunk) => chunks.push(chunk));
    socket.once("close", () => ended());
    socket.setTimeout(timeout, () => socket.destroy());
    socket.once("error", (error) => {
      reject(error);
      ended();
    });
    socket.once("connect", () => {
      socket.write([
        `${method} ${target.pathname}${target.search} HTTP/1.1`,
        `Host: ${target.host}`,
        "Content-Type: application/json",
        `Content-Length: ${payload.length}`,
        "Connection: close",
        "",
        "",
      ].join("\r\n"));
      resolve({
        async finish() {
          if (!socket.destroyed) socket.write(payload);
          await closed;
          return parseHttpResponse(Buffer.concat(chunks).toString("utf8"));
        },
        close: () => socket.destroy(),
      });
    });
  });
}

/** A raw HTTP/1.1 response: its status, body text (chunked encoding decoded) and JSON body. */
export function parseHttpResponse(raw) {
  const split = raw.indexOf("\r\n\r\n");
  const head = split === -1 ? raw : raw.slice(0, split);
  let text = split === -1 ? "" : raw.slice(split + 4);
  const status = Number(/^HTTP\/1\.[01] (\d{3})/.exec(head)?.[1] ?? 0);
  if (/^transfer-encoding:\s*chunked\s*$/im.test(head)) {
    let decoded = "";
    let rest = text;
    for (;;) {
      const line = rest.indexOf("\r\n");
      const size = line === -1 ? 0 : Number.parseInt(rest.slice(0, line), 16);
      if (!size) break;
      decoded += rest.slice(line + 2, line + 2 + size);
      rest = rest.slice(line + 2 + size + 2);
    }
    text = decoded;
  }
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = undefined;
  }
  return { status, text, json };
}

/** Lists every file below a directory, relative and with forward slashes, sorted. */
export async function listFiles(root, directory = root) {
  const entries = await readdir(directory, { withFileTypes: true });
  const nested = await Promise.all(entries.map(async (entry) => {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) return listFiles(root, file);
    return [path.relative(root, file).split(path.sep).join("/")];
  }));
  return nested.flat().sort();
}

/**
 * Fingerprints a generated tree: every file's relative path, executable bit
 * and SHA-256 of its bytes. Two trees are byte-identical when their
 * fingerprints are equal.
 */
export async function fingerprint(root) {
  const files = await listFiles(root);
  return Promise.all(files.map(async (file) => {
    const absolute = path.join(root, file);
    const [bytes, info] = await Promise.all([readFile(absolute), stat(absolute)]);
    return {
      file,
      executable: isWindows ? false : (info.mode & 0o111) !== 0,
      sha256: createHash("sha256").update(bytes).digest("hex"),
    };
  }));
}

/** Describes how two fingerprints differ; an empty list means identical. */
export function compareFingerprints(left, right) {
  const differences = [];
  const index = new Map(right.map((entry) => [entry.file, entry]));
  for (const entry of left) {
    const other = index.get(entry.file);
    if (!other) differences.push(`only in first: ${entry.file}`);
    else if (other.sha256 !== entry.sha256) differences.push(`content differs: ${entry.file}`);
    else if (other.executable !== entry.executable) differences.push(`mode differs: ${entry.file}`);
    index.delete(entry.file);
  }
  for (const file of index.keys()) differences.push(`only in second: ${file}`);
  return differences;
}

export function loadGenerator() {
  // createRequire would also work; the dist build is CommonJS.
  return import(path.join(cliRoot, "dist/generator/generate.js"))
    .then((module) => module.default ?? module)
    .catch(() => {
      throw new Error("Build the CLI first: npm run build in cli/ (or npm run build:cli at the repository root).");
    });
}
