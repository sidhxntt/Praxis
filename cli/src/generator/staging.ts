import { readdirSync, rmSync } from "node:fs";
import path from "node:path";

/** The composer stages a project in `.<name>.praxis-XXXXXX` beside the destination. */
export function stagingPrefix(destination: string): string {
  return `.${path.basename(destination)}.praxis-`;
}

export function listStagingDirectories(destination: string): string[] {
  const parent = path.dirname(destination);
  const prefix = stagingPrefix(destination);
  try {
    return readdirSync(parent)
      .filter((entry) => entry.startsWith(prefix))
      .map((entry) => path.join(parent, entry));
  } catch {
    return [];
  }
}

export interface SignalTarget {
  on(signal: NodeJS.Signals, listener: (signal: NodeJS.Signals) => void): unknown;
  off(signal: NodeJS.Signals, listener: (signal: NodeJS.Signals) => void): unknown;
  exit(code: number): void;
}

/** Exit codes follow the shell convention of 128 + signal number. */
const SIGNAL_EXIT_CODES: Partial<Record<NodeJS.Signals, number>> = {
  SIGHUP: 129,
  SIGINT: 130,
  SIGTERM: 143,
};
const SIGNALS = Object.keys(SIGNAL_EXIT_CODES) as NodeJS.Signals[];

/**
 * Runs `task` (composition) so that Ctrl-C or a termination signal removes the
 * staging directory it created before the process exits. Staging directories
 * that existed before the task started are left alone.
 */
export async function withStagingCleanup<T>(
  destination: string,
  task: () => Promise<T>,
  target: SignalTarget = process,
): Promise<T> {
  const existing = new Set(listStagingDirectories(destination));
  const onSignal = (signal: NodeJS.Signals): void => {
    for (const directory of listStagingDirectories(destination)) {
      if (existing.has(directory)) continue;
      rmSync(directory, { recursive: true, force: true });
    }
    target.exit(SIGNAL_EXIT_CODES[signal] ?? 1);
  };
  for (const signal of SIGNALS) target.on(signal, onSignal);
  try {
    return await task();
  } finally {
    for (const signal of SIGNALS) target.off(signal, onSignal);
  }
}
