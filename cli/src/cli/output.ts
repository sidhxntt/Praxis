import { UnsupportedValueError } from "../config/suggest";
import { UsageError } from "./terminal";
import { InvalidFlagValueError } from "./answers";

/**
 * Machine-readable errors for --json and the MCP server. Every error has a
 * stable code and the human message; unsupported values also carry the value,
 * the nearest valid one and the full list.
 */
export type ErrorCode =
  | "usage"
  | "invalid_value"
  | "invalid_config"
  | "destination_exists"
  | "missing_tools"
  | "setup_failed"
  | "cancelled"
  /** The configuration is valid but needs a module this build cannot compose yet. */
  | "not_available"
  /** A project command run outside a project (lifecycle/project.ts). */
  | "project_not_found"
  | "error";

export interface ErrorReport {
  code: ErrorCode;
  message: string;
  flag?: string;
  value?: unknown;
  suggestion?: string;
  validValues?: readonly string[];
  /** For setup_failed: the project that was kept. */
  destination?: string;
  exitCode: number;
}

export function describeError(error: unknown): ErrorReport {
  const message = error instanceof Error ? error.message : String(error);
  const exitCode =
    typeof (error as { exitCode?: unknown } | undefined)?.exitCode === "number"
      ? (error as { exitCode: number }).exitCode
      : 1;
  const report = (code: ErrorCode, extra: Partial<ErrorReport> = {}): ErrorReport => ({
    code,
    message,
    ...extra,
    exitCode,
  });
  if (error instanceof InvalidFlagValueError) {
    return report("invalid_value", {
      flag: error.flag,
      value: error.value,
      suggestion: error.suggestion,
      validValues: error.validValues,
    });
  }
  if (error instanceof UnsupportedValueError) {
    return report("invalid_value", {
      value: error.value,
      suggestion: error.suggestion,
      validValues: error.validValues,
    });
  }
  if (error instanceof Error && error.name === "PostGenerateError") {
    return report("setup_failed", { destination: (error as { destination?: string }).destination });
  }
  if (error instanceof UsageError) return report("usage");
  if (error instanceof Error && error.name === "ProjectNotFoundError") return report("project_not_found");
  if (error instanceof Error && error.name === "NotAvailableYetError") return report("not_available");
  // Every configuration refusal (config/errors.ts): structure and compatibility rules.
  if (error instanceof Error && error.name === "ConfigError") return report("invalid_config");
  if (/^Operation cancelled/.test(message)) return report("cancelled");
  if (/already exists|already a Praxis project/.test(message)) return report("destination_exists");
  if (/required tools are missing/.test(message)) return report("missing_tools");
  if (
    /configuration|must be|is required|not allowed|require|unsupported|Unable to load|extends|cannot be used/.test(message)
  ) {
    return report("invalid_config");
  }
  return report("error");
}

/** The JSON document printed on failure with --json. */
export function errorDocument(error: unknown): Record<string, unknown> {
  const { exitCode: _exitCode, ...details } = describeError(error);
  return { ok: false, error: details };
}

/** An error that was already reported (as JSON); the entry point only sets the exit code. */
export class ReportedError extends Error {
  readonly reported = true;
  constructor(readonly exitCode: number) {
    super("reported");
  }
}

export function writeJson(value: unknown, write: (text: string) => void): void {
  write(JSON.stringify(value, null, 2));
}
