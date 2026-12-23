import { GENERATOR_KINDS, GeneratorKind } from "./types";

/**
 * The JSON Schema of `praxiflow add resource|endpoint|job|migration --json`,
 * printed by `praxiflow schema --output add-<generator>`. The MCP tools
 * add_resource, add_endpoint, add_job and add_migration return the same
 * documents. Like verify's, the format version lives in the schema (title
 * and $comment), not in the output: removing or renaming a field, or
 * changing a type, bumps it; adding a field does not.
 */

export const GENERATOR_OUTPUT_VERSION = 1;

/** The `praxiflow schema --output` names of the generator schemas. */
export const GENERATOR_SCHEMA_OUTPUTS = GENERATOR_KINDS.map((kind) => `add-${kind}` as const);
export type GeneratorSchemaOutput = (typeof GENERATOR_SCHEMA_OUTPUTS)[number];

export function isGeneratorSchemaOutput(value: string): value is GeneratorSchemaOutput {
  return (GENERATOR_SCHEMA_OUTPUTS as readonly string[]).includes(value);
}

type Schema = Record<string, unknown>;

const nullableString = (description: string): Schema => ({ type: ["string", "null"], description });

export function buildGeneratorSchema(kind: GeneratorKind): Schema {
  const change: Schema = {
    type: "object",
    additionalProperties: false,
    required: ["path", "action"],
    properties: {
      path: { type: "string", minLength: 1, description: "Path relative to the project root, with forward slashes." },
      action: { enum: ["create", "update"], description: "create: a new file; update: a file that existed and was changed (generators never delete or overwrite)." },
    },
  };
  const result: Schema = {
    type: "object",
    additionalProperties: false,
    required: ["ok", "generator", "status", "root", "module", "summary", "changes", "notes", "nextSteps"],
    properties: {
      ok: { const: true },
      generator: { const: kind },
      status: { enum: ["written", "dry-run"], description: "dry-run: nothing was written (--dry-run, or dryRun on the MCP tool)." },
      root: { type: "string", description: "Absolute path of the project (the folder with praxis.config.json)." },
      module: nullableString("The feature module the generator wrote to; null for migration."),
      summary: {
        type: "object",
        additionalProperties: false,
        required: ["routes", "model", "migration", "job", "functions"],
        properties: {
          routes: { type: "array", items: { type: "string", pattern: "^(GET|POST|PUT|PATCH|DELETE) /" }, description: "\"METHOD /path\" of each route the generator added: /api/v1/... (OpenAPI style, {param}) on a server stack, a convex/http.ts route on Convex, \"POST /functions/v1/<name>\" for a Supabase Edge Function." },
          model: nullableString("The Prisma model (Express), the convex/schema.ts table (Convex), or on Supabase the table or function (public.orders, public.close_stale())."),
          migration: nullableString("The migration folder, relative to the project root, or the convex/CHANGES.md entry (Convex)."),
          job: nullableString("The job's \"<module>.<name>\" (on Supabase the pg_cron job name)."),
          functions: { type: "array", items: { type: "string" }, description: "Convex: the functions the generator added, as \"<feature>/<file>:<name>\" (the name npx convex run takes) or \"http:METHOD /path\"; empty elsewhere." },
        },
      },
      changes: { type: "array", items: change, description: "Every file created or changed, sorted by path." },
      notes: { type: "array", items: { type: "string" } },
      nextSteps: { type: "array", items: { type: "string" }, description: "Commands and edits to do next, in order." },
    },
  };
  const error: Schema = {
    type: "object",
    required: ["ok", "error"],
    properties: {
      ok: { const: false },
      error: {
        type: "object",
        required: ["code", "message"],
        properties: {
          code: {
            type: "string",
            description:
              "usage, project_not_found, not_available or capability_missing (exit code 2: change the command or the project); missing_tools (3); conflict or missing_anchor (4: nothing was written, including a second run of the same generator); setup_failed (5: the files were written, regenerating the Prisma client or, on Supabase, types/database.ts failed). Another code from praxiflow's error documents is possible for unexpected failures.",
          },
          message: { type: "string" },
          exitCode: { type: "integer" },
        },
      },
    },
    description: "Printed instead of a result when the generator refuses or fails.",
  };
  return {
    $schema: "http://json-schema.org/draft-07/schema#",
    $comment: `praxiflow add ${kind} output format version ${GENERATOR_OUTPUT_VERSION}`,
    title: `praxiflow add ${kind} --json output (format version ${GENERATOR_OUTPUT_VERSION})`,
    description:
      `The one JSON document praxiflow add ${kind} --json prints on stdout, and the MCP tool add_${kind} returns. Exit codes: 0 written (or dry run), 2 usage, 3 missing tool, 4 conflict (nothing written), 5 written but the Prisma client was not regenerated. Print this schema with: praxiflow schema --output add-${kind}`,
    oneOf: [result, error],
  };
}

export function formatGeneratorSchema(output: GeneratorSchemaOutput): string {
  return `${JSON.stringify(buildGeneratorSchema(output.slice("add-".length) as GeneratorKind), null, 2)}\n`;
}
