import * as p from "@clack/prompts";
import pc from "picocolors";
import { truncate } from "../cli/text";

/**
 * Output for one run. The interactive reporter uses the @clack/prompts frame;
 * the plain reporter writes lines without ANSI codes or spinners, for CI,
 * agents, pipes and --config runs.
 */
export interface Reporter {
  intro(title: string): void;
  /** Starts a step: a spinner at a terminal, "<message>..." in plain output. */
  start(message: string): void;
  /** Ends the step. `detail` (such as its duration) is dimmed, or put in parentheses. */
  stop(message: string, detail?: string): void;
  /** The latest line of what the step is doing (a spinner shows it; plain output ignores it). */
  update?(detail: string): void;
  /** Ends the step as failed. */
  fail?(message: string, detail?: string): void;
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
  /** Lines inside the frame, without a symbol: tool output, a plan. */
  message?(lines: readonly string[], options?: { dim?: boolean }): void;
  note(body: string, title: string): void;
  outro(message: string): void;
  /** Text after the frame, with no gutter, so commands copy cleanly. */
  print?(text: string): void;
}

const ELAPSED_AFTER_MS = 1000;

/**
 * A spinner drawn like the @clack/prompts one, without taking over the
 * keyboard. The clack spinner puts the terminal in raw mode and answers Ctrl-C
 * with process.exit(0): the signal never fires, so the staging folder of a
 * composition in progress was left behind and the run reported success.
 * Here the terminal stays in normal mode, so Ctrl-C raises SIGINT, the
 * staging cleanup runs and the exit code is 130.
 *
 * After a second it shows the time spent, and `update` adds the latest line
 * of the running tool's output, cut to the terminal width, so a long install
 * never looks stuck.
 */
export function terminalSpinner(
  output: NodeJS.WriteStream = process.stdout,
  now: () => number = Date.now,
) {
  const frames = ["◒", "◐", "◓", "◑"];
  let timer: ReturnType<typeof setInterval> | undefined;
  let text = "";
  let detail = "";
  let startedAt = 0;
  const showCursor = () => output.write("\u001b[?25h");
  const clearLine = () => output.write("\r\u001b[2K");
  const width = () => Math.max(20, (output.columns || 80) - 1);
  const finish = (symbol: string, message: string, suffix?: string) => {
    if (timer === undefined) return;
    clearInterval(timer);
    timer = undefined;
    clearLine();
    const tail = suffix ? `  ${suffix}` : "";
    const main = truncate(message || text, Math.max(10, width() - 3 - tail.length));
    output.write(`${symbol}  ${main}${tail ? pc.dim(tail) : ""}\n`);
    showCursor();
    process.off("exit", showCursor);
  };
  return {
    start(message: string) {
      text = message.replace(/\.+$/, "");
      detail = "";
      startedAt = now();
      output.write(`${pc.gray("│")}\n\u001b[?25l`);
      process.once("exit", showCursor);
      let frame = 0;
      const draw = () => {
        const elapsed = now() - startedAt;
        const time = elapsed >= ELAPSED_AFTER_MS ? `${Math.floor(elapsed / 1000)}s` : "";
        const head = `${frames[frame]}  ${text}`;
        let room = width() - head.length;
        const parts: string[] = [];
        if (time && room > time.length + 2) {
          parts.push(`  ${time}`);
          room -= time.length + 2;
        }
        if (detail && room > 12) parts.push(`  ${truncate(detail.trim(), room - 2)}`);
        clearLine();
        output.write(`${pc.magenta(frames[frame])}  ${truncate(text, width() - 3)}${pc.dim(parts.join(""))}`);
        frame = (frame + 1) % frames.length;
      };
      draw();
      timer = setInterval(draw, 80);
    },
    update(line: string) {
      detail = line;
    },
    stop(message: string, suffix?: string) {
      finish(pc.green("◇"), message, suffix);
    },
    fail(message: string, suffix?: string) {
      finish(pc.red("■"), message, suffix);
    },
  };
}

export function interactiveReporter(output: NodeJS.WriteStream = process.stdout): Reporter {
  let spinner: ReturnType<typeof terminalSpinner> | undefined;
  return {
    intro: (title) => p.intro(title),
    start(message) {
      spinner = terminalSpinner(output);
      spinner.start(message);
    },
    update(detail) {
      spinner?.update(detail);
    },
    stop(message, detail) {
      spinner?.stop(message, detail);
      spinner = undefined;
    },
    fail(message, detail) {
      spinner?.fail(message, detail);
      spinner = undefined;
    },
    info: (message) => p.log.info(message),
    warn: (message) => p.log.warn(message),
    error: (message) => p.log.error(message),
    message: (lines, options) => p.log.message(lines.map((line) => (options?.dim ? pc.dim(line) : line)).join("\n")),
    note: (body, title) => p.note(body, title),
    outro: (message) => p.outro(message),
    print: (text) => {
      output.write(`${text}\n`);
    },
  };
}

export function plainReporter(
  out: (line: string) => void = (line) => process.stdout.write(`${line}\n`),
  err: (line: string) => void = (line) => process.stderr.write(`${line}\n`),
): Reporter {
  const withDetail = (message: string, detail?: string) => (detail ? `${message} (${detail})` : message);
  return {
    intro: (title) => out(title),
    start: (message) => out(`${message}...`),
    stop: (message, detail) => out(withDetail(message, detail)),
    fail: (message, detail) => err(withDetail(message, detail)),
    info: (message) => out(message),
    warn: (message) => err(`Warning: ${message}`),
    error: (message) => err(`Error: ${message}`),
    message: (lines) => out(lines.map((line) => `  ${line}`).join("\n")),
    note: (body, title) => out(`\n${title}:\n${body.split("\n").map((line) => (line ? `  ${line}` : "")).join("\n")}\n`),
    outro: (message) => out(message),
    print: (text) => out(text),
  };
}
