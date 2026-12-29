/**
 * The JSON Schema of `praxiflow verify --json`, printed by
 * `praxiflow schema --output verify` and committed as
 * cli/schema/verify.schema.json. The output format has its own version:
 * a change that removes or renames a field, or changes a type, bumps it.
 * Adding a field to a finding does not.
 */

export const VERIFY_OUTPUT_VERSION = 1;

type Schema = Record<string, unknown>;

export function buildVerifySchema(): Schema {
  const finding: Schema = {
    type: "object",
    additionalProperties: false,
    required: ["file", "line", "rule", "message", "fix"],
    properties: {
      file: {
        type: ["string", "null"],
        description: "Path relative to the project root, with forward slashes; null when the finding is about the project as a whole.",
      },
      line: { type: ["integer", "null"], minimum: 1, description: "1-based line in file, or null." },
      rule: {
        type: "string",
        minLength: 1,
        description: "Stable identifier \"<source>/<rule>\": the tool and its rule (eslint/no-unused-vars, typescript/TS2322, doctor/anchor-missing) or verify's own (verify/not-configured, verify/not-available).",
      },
      message: { type: "string", minLength: 1, description: "What is wrong (or, in a step that passed, the note)." },
      fix: { type: "string", minLength: 1, description: "What to do about it: an edit, or the exact command to run." },
    },
  };
  const step: Schema = {
    type: "object",
    additionalProperties: false,
    required: ["id", "ok", "durationMs", "findings"],
    properties: {
      id: {
        type: "string",
        pattern: "^(static|tests|runtime)\\.[a-z0-9][a-z0-9-]*$",
        description: "\"<phase>.<step>\". Phases run in order: static, tests, runtime (left out with --fast). Steps that do not apply to the project, and steps skipped because a step they need failed, are not listed.",
      },
      ok: { type: "boolean", description: "False when the step found problems. A step that passed may still carry notes in findings." },
      durationMs: { type: "integer", minimum: 0 },
      findings: { type: "array", items: finding },
    },
  };
  const report: Schema = {
    type: "object",
    additionalProperties: false,
    required: ["ok", "steps"],
    properties: {
      ok: { type: "boolean", description: "True when every step passed (exit code 0); false when any found problems (exit code 1)." },
      steps: { type: "array", items: step },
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
            description: "usage or project_not_found (exit code 2), missing_tools (exit code 3) or another code from praxiflow's error documents.",
          },
          message: { type: "string" },
        },
      },
    },
    description: "Printed instead of a report when verify cannot run: a usage error (exit code 2) or a missing tool (exit code 3).",
  };
  return {
    $schema: "http://json-schema.org/draft-07/schema#",
    $comment: `praxiflow verify output format version ${VERIFY_OUTPUT_VERSION}`,
    title: `praxiflow verify --json output (format version ${VERIFY_OUTPUT_VERSION})`,
    description:
      "The one JSON document praxiflow verify --json prints on stdout: a report of every step that ran, or an error document when verify could not run. Exit codes: 0 every step passed, 1 a step found problems, 2 usage error, 3 a required tool is missing, 130 interrupted. Print this schema with: praxiflow schema --output verify",
    oneOf: [report, error],
  };
}

export function formatVerifySchema(): string {
  return `${JSON.stringify(buildVerifySchema(), null, 2)}\n`;
}
