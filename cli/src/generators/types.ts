/**
 * Feature generators (spec 10.2): `praxiflow add resource|endpoint|function|internal|job|migration|rpc`
 * (function and internal on Convex, patterns 3.9; function and rpc on Supabase, patterns 1.9).
 * Shared types and the errors they stop with. Every refusal is raised before
 * a single file is written.
 */

export const GENERATOR_KINDS = ["resource", "endpoint", "function", "internal", "job", "migration", "rpc"] as const;
export type GeneratorKind = (typeof GENERATOR_KINDS)[number];

export function isGeneratorKind(value: string | undefined): value is GeneratorKind {
  return (GENERATOR_KINDS as readonly string[]).includes(value ?? "");
}

export type GeneratorChangeAction = "create" | "update";

export interface GeneratorChange {
  /** Project-root-relative POSIX path. */
  path: string;
  action: GeneratorChangeAction;
}

/** What a generator did (or, with dryRun, would do). The --json output and the MCP tool result. */
export interface GeneratorResult {
  ok: true;
  generator: GeneratorKind;
  /** written: the files were changed; dry-run: nothing was written. */
  status: "written" | "dry-run";
  /** Absolute path of the project (the folder with praxis.config.json). */
  root: string;
  /** The feature module the generator wrote to; null for migration. */
  module: string | null;
  /** The generator's own output: routes, the model, the migration folder, the job id. */
  summary: GeneratorSummary;
  /** Every file created or changed, sorted by path. */
  changes: GeneratorChange[];
  notes: string[];
  /** Commands to run next, in order. */
  nextSteps: string[];
}

export interface GeneratorSummary {
  /** "METHOD /api/v1/path" for each route the generator added ("POST /functions/v1/<name>" for a Supabase function). */
  routes: string[];
  /** The Prisma model the generator added (on Supabase: the table or function, public.orders), or null. */
  model: string | null;
  /** The migration folder, relative to the project root, or null. */
  migration: string | null;
  /** "module.name" of the job, or null. */
  job: string | null;
  /** Convex: the functions the generator added, as "<feature>/<file>:<name>" (npx convex run names), or "http:METHOD /path". */
  functions: string[];
}

/**
 * Codes an agent can branch on. usage, project_not_found, not_available and
 * capability_missing exit with 2 (change the command); missing_tools with 3;
 * conflict and missing_anchor with 4 (nothing was written).
 */
export type GeneratorErrorCode =
  | "usage"
  | "project_not_found"
  | "not_available"
  | "capability_missing"
  | "missing_tools"
  | "conflict"
  | "missing_anchor";

const EXIT_CODE: Readonly<Record<GeneratorErrorCode, number>> = {
  usage: 2,
  project_not_found: 2,
  not_available: 2,
  capability_missing: 2,
  missing_tools: 3,
  conflict: 4,
  missing_anchor: 4,
};

/** A generator refused to run. Nothing in the project was changed. */
export class GeneratorError extends Error {
  readonly exitCode: number;
  constructor(readonly code: GeneratorErrorCode, message: string) {
    super(message);
    this.name = "GeneratorError";
    this.exitCode = EXIT_CODE[code];
  }
}

/** The JSON document a refusal prints with --json, and the MCP tool's error result. */
export function generatorErrorDocument(error: GeneratorError): { ok: false; error: { code: GeneratorErrorCode; message: string; exitCode: number } } {
  return { ok: false, error: { code: error.code, message: error.message, exitCode: error.exitCode } };
}
