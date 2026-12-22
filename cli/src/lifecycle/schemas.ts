/**
 * JSON Schemas of `praxiflow sync --json`, `explain --json` and
 * `status --json` (spec 11.3), printed by `praxiflow schema --output <name>`
 * and committed in cli/schema/. The MCP tools sync, explain and status return
 * the same documents. Each output has its own format version (its
 * schemaVersion field): removing or renaming a field, or changing a type,
 * bumps it; adding a field does not.
 */
import { EXPLAIN_SCHEMA_VERSION } from "../foundation";
import { STATUS_OUTPUT_VERSION } from "./status";
import { SYNC_OUTPUT_VERSION } from "./sync";

type Schema = Record<string, unknown>;

export const FOUNDATION_SCHEMA_OUTPUTS = ["sync", "explain", "status"] as const;
export type FoundationSchemaOutput = (typeof FOUNDATION_SCHEMA_OUTPUTS)[number];

const strings: Schema = { type: "array", items: { type: "string" } };
const nullableString: Schema = { type: ["string", "null"] };

/** The document printed instead when the command cannot run. */
function errorSchema(codes: string): Schema {
  return {
    type: "object",
    required: ["ok", "error"],
    properties: {
      ok: { const: false },
      error: {
        type: "object",
        required: ["code", "message"],
        properties: {
          code: { type: "string", description: codes },
          message: { type: "string" },
        },
      },
    },
    description: "Printed instead when the command cannot run: outside a project (project_not_found, exit code 2), a project without praxis.architecture.json (no_architecture_record, exit code 2), an invalid record (invalid_architecture_record, exit code 1), or a usage error (usage, exit code 2).",
  };
}

const ERROR_CODES = "project_not_found, no_architecture_record, invalid_architecture_record, usage, or another code from praxiflow's error documents.";

function wrap(name: FoundationSchemaOutput, version: number, description: string, report: Schema): Schema {
  return {
    $schema: "http://json-schema.org/draft-07/schema#",
    $comment: `praxiflow ${name} output format version ${version}`,
    title: `praxiflow ${name} --json output (format version ${version})`,
    description: `${description} Print this schema with: praxiflow schema --output ${name}`,
    oneOf: [report, errorSchema(ERROR_CODES)],
  };
}

export function buildSyncSchema(): Schema {
  const file: Schema = {
    type: "object",
    additionalProperties: false,
    required: ["path", "kind", "action", "forced", "reason"],
    properties: {
      path: { type: "string", description: "Project-relative path, with forward slashes." },
      kind: { enum: ["record", "agents", "architecture", "claude", "folder-note", "enforcement"] },
      action: {
        enum: ["unchanged", "create", "update", "skip"],
        description: "unchanged: already what sync writes. create, update: written (with dryRun, would be). skip: edited or deleted since Praxis wrote it, so left alone; force writes it.",
      },
      forced: { type: "boolean", description: "True when force wrote a file edited since Praxis wrote it." },
      reason: { type: "string" },
    },
  };
  const report: Schema = {
    type: "object",
    additionalProperties: false,
    required: ["ok", "schemaVersion", "project", "dryRun", "force", "written", "features", "files", "notes"],
    properties: {
      ok: { const: true },
      schemaVersion: { const: SYNC_OUTPUT_VERSION },
      project: { type: "string", description: "The project root." },
      dryRun: { type: "boolean" },
      force: { type: "boolean" },
      written: { type: "boolean", description: "True when sync wrote to the project." },
      features: {
        type: "object",
        additionalProperties: false,
        required: ["before", "after", "added", "removed", "ignored"],
        properties: {
          before: { ...strings, description: "The record's features before sync." },
          after: { ...strings, description: "The feature folders in the code: the record's features after sync." },
          added: strings,
          removed: strings,
          ignored: { ...strings, description: "Folders whose names cannot be features." },
        },
      },
      files: { type: "array", items: file },
      notes: strings,
    },
  };
  return wrap("sync", SYNC_OUTPUT_VERSION, "The one JSON document praxiflow sync --json prints (and the MCP tool sync returns). Exit code 0 when it ran; sync does not fail on edited files, it lists them as skip.", report);
}

export function buildExplainSchema(): Schema {
  const report: Schema = {
    type: "object",
    additionalProperties: false,
    required: ["ok", "schemaVersion", "project", "exists", "path", "layer", "feature", "rules", "mayImport", "importedBy", "generator", "generators", "docs"],
    properties: {
      ok: { const: true },
      schemaVersion: { const: EXPLAIN_SCHEMA_VERSION },
      project: { type: "string", description: "The project root." },
      exists: { enum: ["file", "folder", "missing"], description: "What is at the path today; explain answers for paths that do not exist yet." },
      path: { type: "string", description: "The path asked about, project-relative." },
      layer: {
        oneOf: [
          { type: "null" },
          { type: "object", additionalProperties: false, required: ["id", "description"], properties: { id: { type: "string" }, description: { type: "string" } } },
        ],
        description: "The layer the path belongs to, or null when it is outside every layer.",
      },
      feature: {
        oneOf: [
          { type: "null" },
          {
            type: "object",
            additionalProperties: false,
            required: ["name", "folder", "publicEntry", "isPublic"],
            properties: { name: { type: "string" }, folder: { type: "string" }, publicEntry: nullableString, isPublic: { type: "boolean" } },
          },
        ],
      },
      rules: { ...strings, description: "The rules for the path, one sentence each." },
      mayImport: { ...strings, description: "Layers (and access) the path may import." },
      importedBy: { ...strings, description: "Layers that may import the path." },
      generator: { ...nullableString, description: "The generator command for new code here, or null." },
      generators: strings,
      docs: { ...strings, description: "Files to read, most specific first." },
    },
  };
  return wrap("explain", EXPLAIN_SCHEMA_VERSION, "The one JSON document praxiflow explain <path> --json prints (and the MCP tool explain returns).", report);
}

export function buildStatusSchema(): Schema {
  const problem: Schema = {
    type: "object",
    additionalProperties: false,
    required: ["severity", "code", "message"],
    properties: {
      severity: { enum: ["error", "warning"] },
      code: { type: "string", description: "A doctor finding code." },
      message: { type: "string" },
      file: { type: "string" },
      fix: { type: "string" },
    },
  };
  const report: Schema = {
    type: "object",
    additionalProperties: false,
    required: ["ok", "schemaVersion", "project", "architecture", "doctor", "agentFiles", "addable", "upgrade", "next"],
    properties: {
      ok: { type: "boolean", description: "True when doctor found no error and no agent file is stale. status itself always exits 0." },
      schemaVersion: { const: STATUS_OUTPUT_VERSION },
      project: {
        type: "object",
        additionalProperties: false,
        required: ["root", "name", "writtenBy", "runningVersion"],
        properties: { root: { type: "string" }, name: { type: "string" }, writtenBy: nullableString, runningVersion: { type: "string" } },
      },
      architecture: {
        type: "object",
        additionalProperties: false,
        required: ["kind", "backend", "name", "root", "frontend", "record", "layers", "features", "capabilities"],
        properties: {
          kind: { enum: ["server", "serverless", null] },
          backend: nullableString,
          name: { type: "string" },
          root: nullableString,
          frontend: nullableString,
          record: { type: "boolean", description: "True when the project has praxis.architecture.json; layers and features come from it." },
          layers: strings,
          features: strings,
          capabilities: strings,
        },
      },
      doctor: {
        type: "object",
        additionalProperties: false,
        required: ["ok", "errors", "warnings", "problems", "fixes"],
        properties: {
          ok: { type: "boolean" },
          errors: { type: "integer", minimum: 0 },
          warnings: { type: "integer", minimum: 0 },
          problems: { type: "array", items: problem },
          fixes: { type: "integer", minimum: 0, description: "Changes praxiflow doctor --fix would make." },
        },
      },
      agentFiles: {
        type: "object",
        additionalProperties: false,
        required: ["available", "stale", "edited"],
        properties: {
          available: { type: "boolean", description: "False when the project has no praxis.architecture.json." },
          stale: { ...strings, description: "Agent files praxiflow sync would write." },
          edited: { ...strings, description: "Agent files edited by hand that differ from what sync writes; sync leaves them." },
        },
      },
      addable: {
        type: "object",
        additionalProperties: false,
        required: ["modules", "capabilities", "generators"],
        properties: { modules: strings, capabilities: strings, generators: strings },
      },
      upgrade: {
        type: "object",
        additionalProperties: false,
        required: ["available", "from", "to", "command", "message"],
        properties: {
          available: { type: "boolean" },
          from: nullableString,
          to: { type: "string" },
          command: nullableString,
          message: { type: "string" },
        },
      },
      next: {
        type: "object",
        additionalProperties: false,
        required: ["command", "reason"],
        properties: { command: { type: "string" }, reason: { type: "string" } },
      },
    },
  };
  return wrap("status", STATUS_OUTPUT_VERSION, "The one JSON document praxiflow status --json prints (and the MCP tool status returns). status always exits 0 when it ran.", report);
}

export function buildFoundationSchema(name: FoundationSchemaOutput): Schema {
  switch (name) {
    case "sync":
      return buildSyncSchema();
    case "explain":
      return buildExplainSchema();
    case "status":
      return buildStatusSchema();
  }
}

export function formatFoundationSchema(name: FoundationSchemaOutput): string {
  return `${JSON.stringify(buildFoundationSchema(name), null, 2)}\n`;
}
