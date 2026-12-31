import path from "node:path";
import { History, recordVerifyRun } from "../view/history";
import { formatVerifyHelp, VerifyCommand } from "./cliSpec";
import { createHumanRenderer, formatJson, useColor } from "./format";
import { loadVerifyProject } from "./project";
import { runVerify, SignalTarget, verifyExitCode, VerifyRun } from "./runner";
import type { CommandRunner, HttpGet, HttpRequest, VerifyStep } from "./types";

export interface VerifyIo {
  write: (text: string) => void;
  praxisVersion: string;
  cwd?: string;
  /** ANSI colour in the human output; defaults to detecting a terminal and NO_COLOR. */
  color?: boolean;
  /** Overrides for tests. */
  steps?: readonly VerifyStep[];
  run?: CommandRunner;
  httpGet?: HttpGet;
  request?: HttpRequest;
  env?: Readonly<Record<string, string | undefined>>;
  findExecutable?: (name: string) => string | undefined;
  toolReady?: (name: string, args: readonly string[]) => { ok: boolean; detail: string };
  now?: () => number;
  signals?: SignalTarget;
  /** Where the run is remembered for praxiflow view; nowhere when absent. */
  history?: History;
}

/**
 * `praxiflow verify`: runs the steps and prints the report. Returns the exit
 * code (0 every step passed, 1 problems found). A missing tool or project
 * throws, and the caller reports it (exit code 3 or 2).
 */
export async function runVerifyCommand(command: VerifyCommand, io: VerifyIo): Promise<number> {
  if (command.help) {
    io.write(formatVerifyHelp());
    return 0;
  }
  const cwd = io.cwd ?? process.cwd();
  const project = loadVerifyProject(command.project ? path.resolve(cwd, command.project) : cwd);
  const common = {
    project,
    fast: command.fast,
    praxisVersion: io.praxisVersion,
    steps: io.steps,
    run: io.run,
    httpGet: io.httpGet,
    request: io.request,
    env: io.env,
    findExecutable: io.findExecutable,
    toolReady: io.toolReady,
    now: io.now,
    signals: io.signals,
  };
  const startedAt = new Date();
  const start = performance.now();
  const remember = async (run: VerifyRun) => {
    if (io.history) await recordVerifyRun(io.history, run, { source: "cli", startedAt, durationMs: performance.now() - start });
  };
  if (command.json) {
    const run = await runVerify(common);
    await remember(run);
    io.write(formatJson(run.report));
    return verifyExitCode(run.report);
  }
  const renderer = createHumanRenderer(io.write, { color: io.color ?? useColor(), praxisVersion: io.praxisVersion });
  // The header waits for the first event, so a missing tool's error stands alone.
  let headerWritten = false;
  const header = () => {
    if (headerWritten) return;
    headerWritten = true;
    renderer.header(project);
  };
  const events = renderer.listener;
  const run = await runVerify({
    ...common,
    listener: {
      phaseStarted: (phase) => (header(), events.phaseStarted?.(phase)),
      phaseSkipped: (phase, reason) => (header(), events.phaseSkipped?.(phase, reason)),
      stepFinished: (step, result) => (header(), events.stepFinished?.(step, result)),
      stepSkipped: (skipped) => (header(), events.stepSkipped?.(skipped)),
    },
  });
  await remember(run);
  header();
  renderer.summary(run);
  return verifyExitCode(run.report);
}
