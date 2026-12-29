import { readdirSync } from "node:fs";
import path from "node:path";
import { readDotenv } from "../compose";
import { FrontendPurpose, Purpose, resolveCommand, ResolvedCommand, resolveFrontendCommand } from "../commands";
import { findingsFromOutput, tail } from "../parse";
import { describeStack } from "../project";
import type { CommandResult, Finding, Phase, StepOutcome, VerifyContext, VerifyStep } from "../types";

export const DEPENDENCIES_STEP = "static.dependencies";

/** A finding about the project as a whole. */
export function projectFinding(rule: string, message: string, fix: string): Finding {
  return { file: null, line: null, rule, message, fix };
}

/** A step that passes with one note. */
export function note(rule: string, message: string, fix: string): StepOutcome {
  return { ok: true, findings: [projectFinding(rule, message, fix)] };
}

/**
 * For checks later releases add per stack: the step passes with a note that
 * says so, and the run's exit code is unaffected.
 */
export function notAvailable(context: VerifyContext, what: string, meanwhile?: string): StepOutcome {
  return note(
    "verify/not-available",
    `${what} ${what.endsWith("s") ? "are" : "is"} not available for ${describeStack(context.project)} projects yet.`,
    `No action needed: a later praxiflow release adds this check.${meanwhile ? ` Meanwhile you can run: ${meanwhile}` : ""}`,
  );
}

// ---------------------------------------------------------------------------
// Which database a project command may reach
// ---------------------------------------------------------------------------

/** A database the person gives verify on purpose, instead of the one it starts. */
export const DATABASE_URL_VARIABLE = "PRAXIS_VERIFY_DATABASE_URL";

/**
 * The database verify was given: PRAXIS_VERIFY_DATABASE_URL, or in CI
 * (CI=true) the DATABASE_URL the job provides, as the generated CI does with
 * its PostgreSQL service. A local DATABASE_URL is never used: it usually
 * points at the person's own database, which the command would write to.
 */
export function externalDatabaseUrl(context: VerifyContext): string | undefined {
  const explicit = context.env[DATABASE_URL_VARIABLE]?.trim();
  if (explicit) return explicit;
  if (context.env.CI === "true" && context.env.DATABASE_URL?.trim()) return context.env.DATABASE_URL.trim();
  return undefined;
}

/** An address nothing listens on: what a command that was given no database gets. */
export const NO_DATABASE_URL = "postgresql://praxis_verify@127.0.0.1:9/praxis_verify";
/** A client's error when it tried that address (libpq says "127.0.0.1", port 9). */
const NO_DATABASE_REACHED = /127\.0\.0\.1:9\b|"?127\.0\.0\.1"?,? port 9\b/;

const DATABASE_SCHEME = /^(postgres|postgresql|mysql|mariadb|sqlserver|mongodb)(?:\+[a-z0-9]+)?:\/\//i;

/** The kind of database a value is the address of, or undefined when it is not one. */
export function databaseScheme(value: string | null | undefined): string | undefined {
  const scheme = DATABASE_SCHEME.exec(value?.trim() ?? "")?.[1].toLowerCase();
  return scheme === "postgres" ? "postgresql" : scheme;
}

/**
 * The variables that name a database here, with its kind: DATABASE_URL, and
 * any other whose value is a database address in verify's environment or in
 * the project's .env files (DIRECT_URL, which prisma migrate deploy prefers).
 * The files are read because the project's tools load them by themselves;
 * their values are only classified, never passed on or printed.
 */
function databaseVariables(context: VerifyContext): Map<string, string> {
  const found = new Map<string, string>([["DATABASE_URL", "postgresql"]]);
  const add = (name: string, value: string | undefined) => {
    const scheme = databaseScheme(value);
    if (scheme && name !== DATABASE_URL_VARIABLE) found.set(name, scheme);
  };
  for (const [name, value] of Object.entries(context.env)) add(name, value);
  const { root, backendDir, frontendDir } = context.project;
  for (const directory of new Set([root, backendDir, ...(frontendDir ? [frontendDir] : [])])) {
    let names: string[] = [];
    try {
      names = readdirSync(directory).filter((name) => /^\.env(\..+)?$/.test(name)).sort();
    } catch {
      // No such folder: nothing loads a .env file from it.
    }
    for (const name of names) for (const [key, value] of readDotenv(path.join(directory, name))) add(key, value);
  }
  return found;
}

/** The environment that points every one of those variables at `url`, a database verify may write to. */
export function databaseCommandEnv(context: VerifyContext, url: string): Record<string, string> {
  const env: Record<string, string> = {};
  for (const [name, scheme] of databaseVariables(context)) {
    // Another kind of database, or Prisma's shadow (which must differ from the main one), has no counterpart here.
    env[name] = name === "DATABASE_URL" || (scheme === "postgresql" && !/SHADOW/i.test(name)) ? url : unreachable(scheme);
  }
  return env;
}

const unreachable = (scheme: string) => (scheme === "postgresql" ? NO_DATABASE_URL : `${scheme}://127.0.0.1:9/praxis_verify`);

/**
 * The environment of every other project command on a server backend (unit
 * tests, contract test, lint, ...): it needs no database, so it gets none,
 * whatever DATABASE_URL the shell or a .env file has. Variables already set
 * win over a .env file in every loader these stacks use. In CI the job's own
 * environment is the one given on purpose, so it stays as it is.
 */
export function isolatedEnv(context: VerifyContext): Record<string, string> | undefined {
  if (context.project.backend?.architecture !== "server") return undefined;
  if (context.env.CI === "true" && context.env.DATABASE_URL?.trim()) return undefined;
  const given = externalDatabaseUrl(context);
  if (given) return databaseCommandEnv(context, given);
  return Object.fromEntries([...databaseVariables(context)].map(([name, scheme]) => [name, unreachable(scheme)]));
}

/** The failure of a step whose command would write to a database verify neither started nor was given. */
export function noDatabase(rule: string, why: string, display: string, fix: string): StepOutcome {
  return {
    ok: false,
    findings: [projectFinding(
      rule,
      `${why}, so "${display}" would have run against the project's own DATABASE_URL. Nothing was run: verify writes only to a database it started, or one given to it.`,
      `${fix}, or set ${DATABASE_URL_VARIABLE} to a PostgreSQL database verify may migrate and write to.`,
    )],
  };
}

/** The outcome of a command that did not succeed, with findings parsed from its output. */
export function failedCommand(
  context: VerifyContext,
  resolved: ResolvedCommand,
  result: CommandResult,
  options: { fixAt: (location: string) => string; rule: string; genericRule?: string },
): StepOutcome {
  const display = resolved.spec.display;
  if (result.error) {
    return {
      ok: false,
      findings: [projectFinding(
        "verify/command-not-started",
        `Could not run "${display}": ${result.error}.`,
        `Check that "${display}" runs in ${context.project.root}, then run praxiflow verify again.`,
      )],
    };
  }
  if (result.timedOut) {
    return {
      ok: false,
      findings: [projectFinding(
        "verify/timeout",
        `"${display}" did not finish in time and was stopped.`,
        `Run "${display}" on its own to see where it hangs.`,
      )],
    };
  }
  const findings = findingsFromOutput(result.output, {
    root: context.project.root,
    cwd: resolved.spec.cwd,
    fix: options.fixAt,
    genericRule: options.genericRule,
  });
  if (findings.length > 0) return { ok: false, findings };
  const output = tail(result.output, 15);
  return {
    ok: false,
    findings: [projectFinding(
      options.rule,
      `"${display}" exited with code ${result.code}.${output ? `\n${output}` : ""}`,
      `Run "${display}", fix what it reports, then run praxiflow verify again.`,
    )],
  };
}

export interface CommandStepOptions {
  id: string;
  phase: Phase;
  title: string;
  purpose: Purpose;
  /** Finds the command; resolveCommand by default. */
  resolve?: (project: VerifyContext["project"]) => ResolvedCommand | undefined;
  /** The fix for a finding at a location, given the command's display form. */
  fixAt: (display: string, location: string) => string;
  /** The note when the project configures no command for this check. */
  notConfigured: (context: VerifyContext) => StepOutcome;
  genericRule?: string;
  /** Judges a finished command; return undefined for the default (exit code 0 passes). */
  interpret?: (context: VerifyContext, resolved: ResolvedCommand, result: CommandResult) => StepOutcome | undefined;
  timeoutMs?: number;
  /** Steps besides the dependencies that must have passed (the database for integration tests). */
  needs?: readonly string[];
  /** Variables the command runs with (DATABASE_URL of the database verify started). */
  env?: (context: VerifyContext) => Record<string, string> | undefined;
}

/** A step that runs the project's own command for a check (lint, tests, ...). */
export function commandStep(options: CommandStepOptions): VerifyStep {
  const resolve = (context: VerifyContext) =>
    options.resolve ? options.resolve(context.project) : resolveCommand(context.project, options.purpose);
  return {
    id: options.id,
    phase: options.phase,
    title: options.title,
    requires: (context) => resolve(context)?.requires ?? [],
    needs: [DEPENDENCIES_STEP, ...(options.needs ?? [])],
    async run(context) {
      const found = resolve(context);
      if (!found) return options.notConfigured(context);
      const env = { ...isolatedEnv(context), ...options.env?.(context) };
      const resolved = Object.keys(env).length > 0 ? { ...found, spec: { ...found.spec, env: { ...found.spec.env, ...env } } } : found;
      const result = await context.run(resolved.spec, { timeoutMs: options.timeoutMs });
      const judged = options.interpret?.(context, resolved, result);
      if (judged) return judged;
      if (result.code === 0 && !result.error && !result.timedOut) return { ok: true, findings: [] };
      const failed = failedCommand(context, resolved, result, {
        rule: `verify/${options.purpose.replace(":", "-")}-failed`,
        genericRule: options.genericRule,
        fixAt: (location) => options.fixAt(resolved.spec.display, location),
      });
      if (env.DATABASE_URL === NO_DATABASE_URL && NO_DATABASE_REACHED.test(result.output)) {
        failed.findings.push(projectFinding(
          "verify/no-database",
          `"${resolved.spec.display}" tried to reach a database. This step gives it none, so that it never writes to the project's own.`,
          `Move the tests that need PostgreSQL to a "test:integration" script (verify starts a database for it), or set ${DATABASE_URL_VARIABLE} to one they may write to.`,
        ));
      }
      return failed;
    },
  };
}

/**
 * A full-stack frontend's own lint, type check or tests, run in frontend/.
 * It has a step of its own, so its findings name the frontend's files and
 * command, and a failure on one side does not hide the other's.
 */
export function frontendStep(
  options: Omit<CommandStepOptions, "purpose" | "resolve" | "notConfigured"> & { purpose: FrontendPurpose },
): VerifyStep {
  const resolve = (project: VerifyContext["project"]) => resolveFrontendCommand(project, options.purpose);
  return {
    ...commandStep({ ...options, resolve, notConfigured: () => ({ ok: true, findings: [] }) }),
    // Only where the frontend has the check: a JavaScript one has no type check.
    applies: (context) => resolve(context.project) !== undefined,
  };
}
