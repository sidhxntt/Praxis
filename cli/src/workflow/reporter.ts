import * as p from "@clack/prompts";
import pc from "picocolors";

/**
 * Output for one run. The interactive reporter uses the @clack/prompts frame;
 * the plain reporter writes lines without ANSI codes or spinners, for CI,
 * agents, pipes and --config runs.
 */
export interface Reporter {
  intro(title: string): void;
  start(message: string): void;
  stop(message: string): void;
  info(message: string): void;
  warn(message: string): void;
  error(message: string): void;
  note(body: string, title: string): void;
  outro(message: string): void;
}

/**
 * A spinner drawn like the @clack/prompts one, without taking over the
 * keyboard. The clack spinner puts the terminal in raw mode and answers Ctrl-C
 * with process.exit(0): the signal never fires, so the staging folder of a
 * composition in progress was left behind and the run reported success.
 * Here the terminal stays in normal mode, so Ctrl-C raises SIGINT, the
 * staging cleanup runs and the exit code is 130.
 */
export function terminalSpinner(output: NodeJS.WriteStream = process.stdout) {
  const frames = ["\u25D2", "\u25D0", "\u25D3", "\u25D1"];
  let timer: ReturnType<typeof setInterval> | undefined;
  let text = "";
  const showCursor = () => output.write("\u001b[?25h");
  const clearLine = () => output.write("\r\u001b[2K");
  return {
    start(message: string) {
      text = message.replace(/\.+$/, "");
      output.write(`${pc.gray("\u2502")}\n\u001b[?25l`);
      process.once("exit", showCursor);
      let frame = 0;
      let dots = 0;
      const draw = () => {
        clearLine();
        output.write(`${pc.magenta(frames[frame])}  ${text}${".".repeat(Math.floor(dots)).slice(0, 3)}`);
        frame = (frame + 1) % frames.length;
        dots = dots < frames.length ? dots + 0.125 : 0;
      };
      draw();
      timer = setInterval(draw, 80);
    },
    stop(message: string) {
      if (timer === undefined) return;
      clearInterval(timer);
      timer = undefined;
      clearLine();
      output.write(`${pc.green("\u25C7")}  ${message || text}\n`);
      showCursor();
      process.off("exit", showCursor);
    },
  };
}

export function interactiveReporter(): Reporter {
  let spinner: ReturnType<typeof terminalSpinner> | undefined;
  return {
    intro: (title) => p.intro(title),
    start(message) {
      spinner = terminalSpinner();
      spinner.start(message);
    },
    stop(message) {
      spinner?.stop(message);
      spinner = undefined;
    },
    info: (message) => p.log.info(message),
    warn: (message) => p.log.warn(message),
    error: (message) => p.log.error(message),
    note: (body, title) => p.note(body, title),
    outro: (message) => p.outro(message),
  };
}

export function plainReporter(
  out: (line: string) => void = (line) => process.stdout.write(`${line}\n`),
  err: (line: string) => void = (line) => process.stderr.write(`${line}\n`),
): Reporter {
  return {
    intro: (title) => out(title),
    start: (message) => out(`${message}...`),
    stop: (message) => out(message),
    info: (message) => out(message),
    warn: (message) => err(`Warning: ${message}`),
    error: (message) => err(`Error: ${message}`),
    note: (body, title) => out(`\n${title}:\n${body.split("\n").map((line) => `  ${line}`).join("\n")}\n`),
    outro: (message) => out(message),
  };
}
