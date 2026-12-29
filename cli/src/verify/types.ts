import type { VerifyProject } from "./project";

/**
 * The model behind `praxiflow verify` (spec 10.3). A run is an ordered list of
 * steps in three phases; each step returns whether it passed and what it
 * found, and every finding says how to fix it.
 */

/** Phases run in this order. `--fast` leaves out runtime. */
export const PHASES = ["static", "tests", "runtime"] as const;
export type Phase = (typeof PHASES)[number];

/** One problem (or, in a step that passed, a note), with its fix. */
export interface Finding {
  /** Project-relative path, or null when the finding is about the project as a whole. */
  file: string | null;
  /** 1-based line in `file`, or null. */
  line: number | null;
  /** A stable identifier: "<tool>/<rule>", such as "eslint/no-unused-vars" or "verify/not-available". */
  rule: string;
  message: string;
  /** What to do about it: an edit or the exact command to run. */
  fix: string;
}

/** What a step returns. The runner measures the duration when the step does not. */
export interface StepOutcome {
  ok: boolean;
  findings: Finding[];
  durationMs?: number;
}

/** One step in the report: the shape `--json` prints. */
export interface StepResult {
  id: string;
  ok: boolean;
  durationMs: number;
  findings: Finding[];
}

/** The `--json` document: exactly these two fields. */
export interface VerifyReport {
  ok: boolean;
  steps: StepResult[];
}

/** A command a step runs, with the directory to run it in. */
export interface CommandSpec {
  /** The executable, or a whole shell command line when `shell` is true. */
  command: string;
  args: string[];
  cwd: string;
  /** Run through the shell: commands from praxis.architecture.json are command lines. */
  shell?: boolean;
  /** How a person types it, for messages and fixes. */
  display: string;
  /** Variables added to verify's own environment (DATABASE_URL for the integration tests); undefined removes one. */
  env?: Record<string, string | undefined>;
}

export interface CommandResult {
  /** Exit code; null when the process was killed by a signal or timed out. */
  code: number | null;
  /** Standard output and standard error, interleaved as they arrived. */
  output: string;
  timedOut?: boolean;
  /** Set when the command could not be started (ENOENT and similar). */
  error?: string;
}

export type CommandRunner = (spec: CommandSpec, options?: { timeoutMs?: number }) => Promise<CommandResult>;

/** A long-running command a step starts and a later step stops (supabase functions serve). */
export interface BackgroundProcess {
  /** Stops it (SIGTERM); safe to call more than once. */
  stop(): void;
  /** Whether it has exited on its own. */
  exited(): boolean;
  /** Its output so far (stdout and stderr). */
  output(): string;
}

export type BackgroundRunner = (spec: CommandSpec) => BackgroundProcess;

/** An HTTP GET for the runtime health checks. */
export type HttpGet = (url: string, timeoutMs: number) => Promise<{ status: number; body: string }>;

export interface HttpRequestOptions {
  method: string;
  headers?: Record<string, string>;
  /** Sent as JSON. */
  json?: unknown;
  timeoutMs: number;
  /** Follow redirects; by default a 3xx is returned as it is, so probes can assert it. */
  followRedirects?: boolean;
}

/**
 * Any HTTP request, for the capability probes. Never throws: a failed request
 * has status 0 and the error as body. Headers are lower-case.
 */
export type HttpRequest = (url: string, options: HttpRequestOptions) => Promise<{ status: number; body: string; headers?: Record<string, string> }>;

/** A tool on PATH (or in the project) that a step needs. */
export interface ToolRequirement {
  /** The tool as a person names it: "docker", "pdm", "npx convex". */
  name: string;
  /** Why it is needed, completing "needed ...". */
  purpose: string;
  /** Where to get it. */
  install: string;
  /** A flag that leaves out the steps needing it, when there is one. */
  skipWith?: "--fast";
  /** Something else that makes the tool unnecessary, completing "or ..." (set PRAXIS_VERIFY_DATABASE_URL ...). */
  alternative?: string;
  /**
   * Arguments that must succeed for the tool to be usable, beyond being on
   * PATH (`docker info`: the Docker daemon is running), and what to say when
   * they do not.
   */
  ready?: { args: string[]; notReady: string };
}

export interface VerifyContext {
  project: VerifyProject;
  run: CommandRunner;
  httpGet: HttpGet;
  request: HttpRequest;
  /** The environment verify runs in (CI, PRAXIS_VERIFY_DATABASE_URL, ...); tests pass their own. */
  env: Readonly<Record<string, string | undefined>>;
  /** The praxiflow version running verify. */
  praxisVersion: string;
  /** Results of the steps that already ran, by id. */
  results: ReadonlyMap<string, StepResult>;
  /** Per-run state steps share (the runtime phase's Compose project, for example). */
  state: Map<string, unknown>;
  /** Waits between retries; tests pass one that returns at once. */
  sleep: (milliseconds: number) => Promise<void>;
  /** Starts a long-running command; tests pass a fake. */
  background: BackgroundRunner;
  /** --fast: the runtime phase is left out. */
  fast?: boolean;
  /**
   * Registers a synchronous cleanup to run if verify is interrupted (Ctrl-C),
   * such as stopping the Compose stack it started. Returns a function that
   * unregisters it.
   */
  onInterrupt: (cleanup: () => void) => () => void;
}

export interface VerifyStep {
  /** "<phase>.<name>", such as "static.lint". */
  id: string;
  phase: Phase;
  /** Short label for the human summary. */
  title: string;
  /** Whether the step belongs in this project's run. Steps that do not apply are left out of the report. */
  applies?(context: VerifyContext): boolean;
  /** Tools the step needs; all are checked before any step runs (missing ones exit 3). */
  requires?(context: VerifyContext): ToolRequirement[];
  /**
   * Steps that must have passed for this one to run (for example, installed
   * dependencies before lint). When one did not, this step is skipped and
   * listed as skipped in the human summary.
   */
  needs?: readonly string[];
  /** Runs even when an earlier step of its phase failed or the run is stopping (teardown). */
  always?: boolean;
  run(context: VerifyContext): Promise<StepOutcome>;
}
