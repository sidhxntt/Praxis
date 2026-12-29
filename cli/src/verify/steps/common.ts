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
      const env = options.env?.(context);
      const resolved = env ? { ...found, spec: { ...found.spec, env: { ...found.spec.env, ...env } } } : found;
      const result = await context.run(resolved.spec, { timeoutMs: options.timeoutMs });
      const judged = options.interpret?.(context, resolved, result);
      if (judged) return judged;
      if (result.code === 0 && !result.error && !result.timedOut) return { ok: true, findings: [] };
      return failedCommand(context, resolved, result, {
        rule: `verify/${options.purpose.replace(":", "-")}-failed`,
        genericRule: options.genericRule,
        fixAt: (location) => options.fixAt(resolved.spec.display, location),
      });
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
