import { describeError } from "./output";

/**
 * The process exit codes of every praxiflow command (spec section 11.5).
 * Scripts and agents branch on these, so they are part of the public
 * contract: never reuse a code for another meaning.
 */
export const EXIT_CODES = {
  /** The command did what it was asked. */
  success: 0,
  /** The command ran and found problems (verify or doctor findings, failing tests). */
  findings: 1,
  /** Usage error: unknown command, flag or value; a missing required flag without a terminal. */
  usage: 2,
  /** Environment error: a required tool (docker, pdm, go, ...) is missing. Nothing was written. */
  environment: 3,
  /** Composition error: a conflict or a missing anchor. Staging was discarded; nothing was written. */
  composition: 4,
  /** A step after generation (install, git) failed. The project is kept and the finishing command printed. */
  postGeneration: 5,
  /** Interrupted (Ctrl-C). Staging was removed. */
  interrupted: 130,
} as const;

export type ExitCodeName = keyof typeof EXIT_CODES;
export type ExitCode = (typeof EXIT_CODES)[ExitCodeName];

const KNOWN_CODES: ReadonlySet<number> = new Set(Object.values(EXIT_CODES));

export function isExitCode(value: unknown): value is ExitCode {
  return typeof value === "number" && KNOWN_CODES.has(value);
}

/**
 * Composition failed: the composer stopped on a conflict, a missing or
 * ambiguous anchor or an invalid manifest, and discarded its staging folder.
 * The message is the composer's own.
 */
export class CompositionError extends Error {
  readonly exitCode = EXIT_CODES.composition;
  constructor(readonly cause: unknown) {
    super(cause instanceof Error ? cause.message : String(cause));
    this.name = "CompositionError";
  }
}

/** A tool the command needs is not installed or not on PATH. Nothing was written. */
export class EnvironmentError extends Error {
  readonly exitCode = EXIT_CODES.environment;
  constructor(message: string) {
    super(message);
    this.name = "EnvironmentError";
  }
}

/**
 * Error classes whose meaning is fixed by name. Matching by name keeps this
 * module free of imports from the generator and lifecycle code, so the entry
 * point can use it without loading them.
 */
const BY_NAME: Readonly<Record<string, ExitCode>> = {
  // praxiflow add stopped before writing: a conflict or an anchor it could not use.
  AddConflictError: EXIT_CODES.composition,
  CompositionError: EXIT_CODES.composition,
  // The module or project was written; the install (or git init) afterwards failed.
  AddInstallError: EXIT_CODES.postGeneration,
  PostGenerateError: EXIT_CODES.postGeneration,
  MissingToolsError: EXIT_CODES.environment,
  EnvironmentError: EXIT_CODES.environment,
  // A project command run outside a project: the fix is where it is run, or --project.
  ProjectNotFoundError: EXIT_CODES.usage,
  // A configuration the validator refuses (config/errors.ts): the user must change a choice.
  ConfigError: EXIT_CODES.usage,
  // A configuration that needs a module Praxis does not compose (config/transition.ts PENDING).
  NotAvailableYetError: EXIT_CODES.usage,
  // sync, explain or status in a project without praxis.architecture.json: run it where there is one.
  NoArchitectureRecordError: EXIT_CODES.usage,
  // explain with a path outside the project.
  ExplainPathError: EXIT_CODES.usage,
  // praxis.architecture.json is there but invalid: a problem in the project, like a doctor finding.
  ArchitectureInputError: EXIT_CODES.findings,
  // upgrade with an older Praxis than the project's, or --out on a project that upgrades in place.
  UpgradeUsageError: EXIT_CODES.usage,
  // upgrade --out to a folder that exists: nothing was written.
  UpgradeDestinationError: EXIT_CODES.composition,
};

/** The exit code for an error that ended a command. */
export function exitCodeFor(error: unknown): ExitCode {
  if (error && typeof error === "object") {
    // Already reported (as JSON): it carries the code it was reported with.
    if ((error as { reported?: unknown }).reported === true && isExitCode((error as { exitCode?: unknown }).exitCode)) {
      return (error as { exitCode: ExitCode }).exitCode;
    }
    const byName = BY_NAME[(error as { name?: string }).name ?? ""];
    if (byName !== undefined) return byName;
  }
  const { code } = describeError(error);
  // Classified by class: a usage error or a value Praxis does not support.
  if (code === "usage" || code === "invalid_value") return EXIT_CODES.usage;
  // An error that declares one of the codes above knows best.
  const declared = (error as { exitCode?: unknown } | undefined)?.exitCode;
  if (isExitCode(declared)) return declared;
  // Classified by message, for errors thrown as plain Error.
  switch (code) {
    case "invalid_config":
      return EXIT_CODES.usage;
    case "missing_tools":
      return EXIT_CODES.environment;
    case "destination_exists":
      // The destination conflicts with the project; nothing was written.
      return EXIT_CODES.composition;
    case "setup_failed":
      return EXIT_CODES.postGeneration;
    case "cancelled":
      return EXIT_CODES.interrupted;
    default:
      return EXIT_CODES.findings;
  }
}
