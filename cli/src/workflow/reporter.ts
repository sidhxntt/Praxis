import * as p from "@clack/prompts";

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

export function interactiveReporter(): Reporter {
  let spinner: ReturnType<typeof p.spinner> | undefined;
  return {
    intro: (title) => p.intro(title),
    start(message) {
      spinner = p.spinner();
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
