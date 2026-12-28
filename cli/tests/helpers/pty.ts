import { spawn, spawnSync } from "node:child_process";
import { closeSync, constants, existsSync, mkdtempSync, openSync, readFileSync, rmSync, writeSync } from "node:fs";
import os from "node:os";
import { StringDecoder } from "node:string_decoder";
import path from "node:path";

/**
 * Runs a command under a real pseudo-terminal using the system `script`
 * command (macOS and Linux), with no native dependency. Keystrokes go through
 * a FIFO and a pipe to `script`, which forwards them to the terminal.
 * The terminal is sized with stty before the command starts.
 */

export const KEYS = {
  enter: "\r",
  down: "\x1b[B",
  up: "\x1b[A",
  space: " ",
  ctrlC: "\x03",
} as const;

export function ptyAvailable(): boolean {
  if (process.platform !== "darwin" && process.platform !== "linux") return false;
  return spawnSync("sh", ["-c", "command -v script && command -v mkfifo && command -v bash"], { stdio: "ignore" }).status === 0;
}

function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function stripAnsi(text: string): string {
  // CSI sequences, OSC sequences and lone escapes; then carriage returns.
  return text
    .replace(/\x1b\[[0-9;?]*[ -/]*[@-~]/g, "")
    .replace(/\x1b\][^\x07]*\x07/g, "")
    .replace(/\x1b[()][0-9A-Za-z]/g, "")
    .replace(/\r/g, "");
}

export interface PtySession {
  /** Everything the program printed so far, without ANSI codes. */
  output(): string;
  /** Everything the program printed, escape sequences included (for a terminal emulator). */
  raw(): string;
  /** Waits until the output after the last mark matches. */
  waitFor(pattern: RegExp, timeoutMs?: number): Promise<void>;
  /** Forgets the output so far for waitFor. */
  mark(): void;
  write(keys: string): void;
  /** Resolves with the exit code of `script` (the program's exit code). */
  exited: Promise<number | null>;
  kill(): void;
}

const EXIT_MARKER = /__PRAXIS_PTY_EXIT_(\d+)__/;

export function startPty(
  command: string[],
  options: { cwd: string; env?: Record<string, string | undefined>; cols?: number; rows?: number },
): PtySession {
  const directory = mkdtempSync(path.join(os.tmpdir(), "praxis-pty-"));
  const fifo = path.join(directory, "keys");
  spawnSync("mkfifo", [fifo]);
  const status = path.join(directory, "status");
  // The inner shell survives Ctrl-C (a trap with a command is reset to the
  // default for the program it starts) and prints the program's exit code,
  // because macOS script keeps running until its stdin closes.
  const inner = [
    "trap 'true' INT TERM HUP",
    `stty cols ${options.cols ?? 120} rows ${options.rows ?? 40} 2>/dev/null`,
    command.map(shellQuote).join(" "),
    "praxis_code=$?",
    // Also on disk: newer util-linux script can drop its last output, the
    // marker included, and then keeps waiting for input.
    `echo "$praxis_code" > ${shellQuote(status)}`,
    "printf '\\n__PRAXIS_PTY_EXIT_%s__\\n' \"$praxis_code\"",
    "exit \"$praxis_code\"",
  ].join("; ");
  const scriptCommand = process.platform === "darwin"
    ? `script -q /dev/null sh -c ${shellQuote(inner)}`
    : `script -qfec ${shellQuote(inner)} /dev/null`;
  // macOS rejects terminal ioctls on sockets (node's pipes) and on FIFOs with
  // EOPNOTSUPP, which script treats as fatal; a process substitution is a
  // plain pipe, for which the ioctl fails with ENOTTY and script carries on.
  const child = spawn("bash", ["-c", `${scriptCommand} < <(cat ${shellQuote(fifo)})`], {
    cwd: options.cwd,
    env: { ...process.env, TERM: "xterm-256color", CI: "", ...options.env },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let fd: number | undefined;
  const pending: string[] = [];
  let closed = false;
  // Opening a FIFO for writing blocks until its reader opens it; open it
  // non-blocking and retry so the event loop never stalls.
  const tryOpen = () => {
    if (fd !== undefined || closed) return;
    try {
      fd = openSync(fifo, constants.O_WRONLY | constants.O_NONBLOCK);
      for (const keys of pending.splice(0)) writeSync(fd, keys);
    } catch {
      setTimeout(tryOpen, 20);
    }
  };
  tryOpen();
  const closeWriter = () => {
    closed = true;
    if (fd !== undefined) {
      try { closeSync(fd); } catch { /* already closed */ }
      fd = undefined;
    }
  };

  let raw = "";
  let markAt = 0;
  let resolveExit: (code: number | null) => void = () => undefined;
  const exited = new Promise<number | null>((resolve) => { resolveExit = resolve; });
  // One decoder per stream: a character split across two chunks must not become two replacement characters.
  const decoders = { stdout: new StringDecoder("utf8"), stderr: new StringDecoder("utf8") };
  const onData = (stream: keyof typeof decoders) => (chunk: Buffer) => {
    raw += decoders[stream].write(chunk);
    const match = EXIT_MARKER.exec(stripAnsi(raw));
    if (match) {
      // Closing the keys pipe lets script see the end of its input and exit.
      closeWriter();
      resolveExit(Number(match[1]));
    }
  };
  child.stdout.on("data", onData("stdout"));
  child.stderr.on("data", onData("stderr"));
  // The program is done once its status is on disk. Its marker normally follows
  // at once; if it does not, end the terminal and report the status.
  const watch = setInterval(() => {
    if (!existsSync(status)) return;
    const code = Number(readFileSync(status, "utf8").trim() || Number.NaN);
    if (!Number.isInteger(code)) return;
    clearInterval(watch);
    setTimeout(() => {
      closeWriter();
      child.kill("SIGKILL");
      resolveExit(code);
    }, 1_000).unref();
  }, 50);
  watch.unref();
  child.on("close", (code) => {
    clearInterval(watch);
    closeWriter();
    rmSync(directory, { recursive: true, force: true });
    resolveExit(code);
  });
  return {
    output: () => stripAnsi(raw).replace(EXIT_MARKER, ""),
    raw: () => raw.replace(/\r?\n?__PRAXIS_PTY_EXIT_\d+__\r?\n?/, ""),
    mark() {
      markAt = raw.length;
    },
    waitFor(pattern, timeoutMs = 15_000) {
      const started = Date.now();
      return new Promise((resolve, reject) => {
        const tick = () => {
          if (pattern.test(stripAnsi(raw.slice(markAt)))) return resolve();
          if (Date.now() - started > timeoutMs) {
            return reject(new Error(`Timed out waiting for ${pattern}. Output so far:\n${stripAnsi(raw).slice(-2000)}`));
          }
          setTimeout(tick, 25);
        };
        tick();
      });
    },
    write(keys) {
      if (fd === undefined) pending.push(keys);
      else writeSync(fd, keys);
    },
    exited,
    kill() {
      closeWriter();
      child.kill("SIGKILL");
    },
  };
}
