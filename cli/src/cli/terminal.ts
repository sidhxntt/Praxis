export interface TerminalInfo {
  stdinIsTTY: boolean;
  stdoutIsTTY: boolean;
  env: NodeJS.ProcessEnv | Record<string, string | undefined>;
}

export function currentTerminal(): TerminalInfo {
  return {
    stdinIsTTY: Boolean(process.stdin.isTTY),
    stdoutIsTTY: Boolean(process.stdout.isTTY),
    env: process.env,
  };
}

/**
 * True when a person can answer prompts: both stdin and stdout are terminals,
 * and the environment is not CI or a dumb terminal.
 */
export function isInteractiveTerminal(terminal: TerminalInfo = currentTerminal()): boolean {
  if (!terminal.stdinIsTTY || !terminal.stdoutIsTTY) return false;
  const ci = terminal.env.CI?.toLowerCase();
  if (ci && ci !== "false" && ci !== "0") return false;
  if (terminal.env.TERM === "dumb") return false;
  return true;
}

/** An error caused by how the CLI was called; exits with code 2. */
export class UsageError extends Error {
  readonly exitCode = 2;
}
