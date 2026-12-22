import { performance } from "node:perf_hooks";
import { EXIT_CODES } from "../cli/exitCodes";
import { findExecutable as findOnPath } from "../generator/environment";
import {
  httpGet as defaultHttpGet,
  httpRequest as defaultHttpRequest,
  runBackground as defaultRunBackground,
  runCommand as defaultRunCommand,
  toolReady as defaultToolReady,
} from "./exec";
import { defaultSteps } from "./steps";
import { toolAvailable, uniqueTools, VerifyToolsMissingError } from "./tools";
import type { VerifyProject } from "./project";
import type {
  BackgroundRunner,
  CommandRunner,
  Finding,
  HttpGet,
  HttpRequest,
  Phase,
  StepResult,
  VerifyContext,
  VerifyReport,
  VerifyStep,
} from "./types";
import { PHASES } from "./types";

/** Receives Ctrl-C and termination signals; the default is the process. */
export interface SignalTarget {
  on(signal: NodeJS.Signals, listener: () => void): unknown;
  off(signal: NodeJS.Signals, listener: () => void): unknown;
  exit(code: number): void;
}

export interface SkippedStep {
  id: string;
  title: string;
  phase: Phase;
  reason: string;
}

/** Hears the run as it happens, so a person sees each step as it finishes. */
export interface VerifyListener {
  phaseStarted?(phase: Phase): void;
  stepFinished?(step: VerifyStep, result: StepResult): void;
  stepSkipped?(skipped: SkippedStep): void;
  /** The whole phase is left out, such as runtime with --fast. */
  phaseSkipped?(phase: Phase, reason: string): void;
}

export interface VerifyOptions {
  project: VerifyProject;
  /** --fast: leave out the runtime phase. */
  fast?: boolean;
  praxisVersion: string;
  steps?: readonly VerifyStep[];
  run?: CommandRunner;
  background?: BackgroundRunner;
  httpGet?: HttpGet;
  request?: HttpRequest;
  /** The environment the steps read (default process.env). */
  env?: Readonly<Record<string, string | undefined>>;
  findExecutable?: (name: string) => string | undefined;
  /**
   * Whether a tool on PATH works (`docker info`). Defaults to running it
   * when findExecutable is the real lookup; with a findExecutable of their
   * own, tests pass this too or every tool found counts as working.
   */
  toolReady?: (name: string, args: readonly string[]) => { ok: boolean; detail: string };
  now?: () => number;
  sleep?: (milliseconds: number) => Promise<void>;
  signals?: SignalTarget;
  listener?: VerifyListener;
}

/** Everything a run produced: the report `--json` prints, and what the human summary adds. */
export interface VerifyRun {
  project: VerifyProject;
  fast: boolean;
  report: VerifyReport;
  /** The steps of each result, by id, for titles and phases. */
  steps: ReadonlyMap<string, VerifyStep>;
  skipped: SkippedStep[];
  /** Phases left out as a whole, with the reason. */
  skippedPhases: Array<{ phase: Phase; reason: string }>;
}

const INTERRUPT_SIGNALS: NodeJS.Signals[] = ["SIGINT", "SIGTERM", "SIGHUP"];

function crashed(step: VerifyStep, error: unknown): Finding {
  return {
    file: null,
    line: null,
    rule: "verify/step-crashed",
    message: `The ${step.title} step stopped with an error: ${error instanceof Error ? error.message : String(error)}`,
    fix: "Run praxiflow verify again; if it happens again, report it at https://github.com/sidhxntt/Praxis/issues with the output of praxiflow verify --json.",
  };
}

/**
 * Runs verify's steps in phase order. Before the first step it checks every
 * tool the selected steps need and throws VerifyToolsMissingError (exit code
 * 3) when one is missing. A step whose `needs` did not pass is skipped; the
 * runtime phase runs only when every earlier step passed, and its teardown
 * runs whatever happened.
 */
export async function runVerify(options: VerifyOptions): Promise<VerifyRun> {
  const fast = options.fast === true;
  const now = options.now ?? (() => performance.now());
  const all = options.steps ?? defaultSteps();
  const results = new Map<string, StepResult>();
  const cleanups = new Set<() => void>();
  const context: VerifyContext = {
    project: options.project,
    run: options.run ?? defaultRunCommand,
    httpGet: options.httpGet ?? defaultHttpGet,
    request: options.request ?? defaultHttpRequest,
    env: options.env ?? process.env,
    praxisVersion: options.praxisVersion,
    results,
    state: new Map(),
    sleep: options.sleep ?? ((milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds))),
    background: options.background ?? defaultRunBackground,
    fast,
    onInterrupt(cleanup) {
      cleanups.add(cleanup);
      return () => cleanups.delete(cleanup);
    },
  };

  const skippedPhases: VerifyRun["skippedPhases"] = [];
  const runtimeApplies = all.some((step) => step.phase === "runtime" && (step.applies?.(context) ?? true));
  const selected = all.filter((step) => !(fast && step.phase === "runtime") && (step.applies?.(context) ?? true));

  const lookup = options.findExecutable ?? ((name: string) => findOnPath(name));
  const ready = options.toolReady ?? (options.findExecutable ? undefined : defaultToolReady);
  const required = uniqueTools(selected.flatMap((step) => step.requires?.(context) ?? []));
  const missing = required.filter((requirement) => !toolAvailable(requirement, options.project, lookup));
  const notReady = required
    .filter((requirement) => requirement.ready && ready && !missing.includes(requirement))
    .map((requirement) => ({ requirement, ...ready!(requirement.name, requirement.ready!.args) }))
    .filter((item) => !item.ok)
    .map(({ requirement, detail }) => ({ requirement, detail }));
  if (missing.length > 0 || notReady.length > 0) throw new VerifyToolsMissingError(missing, notReady);

  const signals = options.signals ?? process;
  const onSignal = () => {
    for (const cleanup of cleanups) {
      try {
        cleanup();
      } catch {
        // Keep cleaning up; the process is exiting.
      }
    }
    signals.exit(EXIT_CODES.interrupted);
  };
  for (const signal of INTERRUPT_SIGNALS) signals.on(signal, onSignal);

  const skipped: SkippedStep[] = [];
  const listener = options.listener ?? {};
  try {
    for (const phase of PHASES) {
      const skipPhase = (reason: string) => {
        skippedPhases.push({ phase, reason });
        listener.phaseSkipped?.(phase, reason);
      };
      if (phase === "runtime" && fast && runtimeApplies) {
        skipPhase("--fast");
        continue;
      }
      const steps = selected.filter((step) => step.phase === phase);
      if (steps.length === 0) continue;
      if (phase === "runtime" && [...results.values()].some((result) => !result.ok)) {
        skipPhase("earlier steps failed");
        continue;
      }
      listener.phaseStarted?.(phase);
      for (const step of steps) {
        const blocking = (step.needs ?? []).find((id) => {
          const result = results.get(id);
          // A needed step that did not apply does not block; one that failed or was skipped does.
          return (result && !result.ok) || skipped.some((item) => item.id === id);
        });
        if (blocking && !step.always) {
          const item: SkippedStep = { id: step.id, title: step.title, phase, reason: `needs ${blocking}` };
          skipped.push(item);
          listener.stepSkipped?.(item);
          continue;
        }
        const started = now();
        let result: StepResult;
        try {
          const outcome = await step.run(context);
          result = {
            id: step.id,
            ok: outcome.ok,
            durationMs: Math.max(0, Math.round(outcome.durationMs ?? now() - started)),
            findings: outcome.findings,
          };
        } catch (error) {
          result = { id: step.id, ok: false, durationMs: Math.max(0, Math.round(now() - started)), findings: [crashed(step, error)] };
        }
        results.set(step.id, result);
        listener.stepFinished?.(step, result);
      }
    }
  } finally {
    for (const signal of INTERRUPT_SIGNALS) signals.off(signal, onSignal);
  }

  const steps = [...results.values()];
  return {
    project: options.project,
    fast,
    report: { ok: steps.every((step) => step.ok), steps },
    steps: new Map(selected.map((step) => [step.id, step])),
    skipped,
    skippedPhases,
  };
}

/** 0 when every step passed, 1 when any found problems (spec 11.5). */
export function verifyExitCode(report: VerifyReport): number {
  return report.ok ? EXIT_CODES.success : EXIT_CODES.findings;
}
