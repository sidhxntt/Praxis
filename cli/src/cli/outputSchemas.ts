import { STACKS } from "../adopt/registry";
import type { Schema, SchemaKit } from "../adopt/stack";

/**
 * JSON Schemas of the --json output of create (and --dry-run), options,
 * propose, add <module>, doctor, diff and upgrade (spec 11.3), printed by
 * `praxiflow schema --output <name>` and committed in cli/schema/. The MCP
 * tools that do the same (dry_run and create_project, list_options,
 * propose_config, add_module, doctor and doctor_fix, diff, upgrade) return
 * the same documents, apart from the extra keys noted in each description.
 *
 * Each output has a format version, in the schema's title and $comment (as
 * verify and the generators do): removing or renaming a field, or changing a
 * type, bumps it; adding a field does not.
 */

export const COMMAND_SCHEMA_OUTPUTS = ["create", "options", "propose", "add", "doctor", "diff", "upgrade", "templates", "feature", "adopt"] as const;
export type CommandSchemaOutput = (typeof COMMAND_SCHEMA_OUTPUTS)[number];

/** Format versions of the outputs above; upgrade's is its schemaVersion field (lifecycle/upgrade.ts). */
const FORMAT_VERSION: Readonly<Record<CommandSchemaOutput, number>> = {
  create: 1,
  options: 4,
  propose: 2,
  add: 1,
  doctor: 1,
  diff: 1,
  upgrade: 1,
  templates: 1,
  feature: 1,
  adopt: 1,
};

const strings: Schema = { type: "array", items: { type: "string" } };
const relativePath: Schema = { type: "string", description: "Project-relative path, with forward slashes." };

/** { ok: false, error: { code, message, ... } }: what every command prints instead when it cannot run. */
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
          flag: { type: "string" },
          value: {},
          suggestion: { type: "string" },
          validValues: strings,
          destination: { type: "string" },
          module: { type: "string" },
          problems: strings,
        },
      },
      result: { type: "object", description: "install_failed: the add result; the module was added." },
    },
    description: "Printed instead when the command cannot run. The exit code follows spec 11.5: 2 usage (usage, invalid_value, invalid_config, not_available, project_not_found, project_newer), 3 missing_tools, 4 a conflict (destination_exists, add_conflict), 5 a post-generation step (setup_failed, install_failed).",
  };
}

function wrap(name: CommandSchemaOutput, description: string, report: Schema, errorCodes: string): Schema {
  const version = FORMAT_VERSION[name];
  return {
    $schema: "http://json-schema.org/draft-07/schema#",
    $comment: `praxiflow ${name} output format version ${version}`,
    title: `praxiflow ${name} --json output (format version ${version})`,
    description: `${description} Print this schema with: praxiflow schema --output ${name}`,
    oneOf: [report, errorSchema(errorCodes)],
  };
}

const command: Schema = {
  type: "object",
  additionalProperties: false,
  required: ["command", "args", "purpose"],
  properties: { command: { type: "string" }, args: strings, purpose: { type: "string" } },
};

function buildCreateSchema(): Schema {
  const report: Schema = {
    type: "object",
    required: ["ok", "dryRun", "destination", "projectName", "config", "modules", "files", "commands", "nextSteps", "warnings"],
    additionalProperties: false,
    properties: {
      ok: { const: true },
      dryRun: { type: "boolean", description: "true with --dry-run: nothing was written." },
      destination: { type: "string", description: "Absolute path of the project folder." },
      projectName: { type: "string" },
      config: { type: "object", description: "praxis.config.json as written (schema version 4; praxiflow schema prints its JSON Schema)." },
      modules: { ...strings, description: "The resolved module IDs, in composition order." },
      files: { ...strings, description: "Every file the project contains (or would), relative and sorted." },
      commands: { type: "array", items: command, description: "Commands run after writing the files (install, git init)." },
      commandsRun: { type: "array", items: command, description: "Without --dry-run: the commands that ran." },
      nextSteps: { ...strings, description: "What to run next, relative to the current folder." },
      warnings: strings,
    },
  };
  return wrap(
    "create",
    "The one JSON document praxiflow <name> [answer flags | --quick | --config <file>] --json prints (and the MCP tools dry_run and create_project return), with or without --dry-run.",
    report,
    "usage, invalid_value, invalid_config, not_available, destination_exists, missing_tools, setup_failed, cancelled or error.",
  );
}

function buildOptionsSchema(): Schema {
  const value: Schema = {
    type: "object",
    required: ["value", "label", "description"],
    properties: {
      value: { type: "string" },
      label: { type: "string" },
      description: { type: "string" },
      deprecated: { type: "string", description: "A 1.x spelling still accepted, with what to use instead." },
    },
  };
  const question: Schema = {
    type: "object",
    required: ["key", "flag", "configPath", "question", "appliesTo", "multiple", "default", "values"],
    properties: {
      key: { type: "string", description: "The key in the MCP tools' answers object." },
      flag: { type: "string" },
      configPath: { type: "string", description: "Where the answer lands in praxis.config.json (schema version 4)." },
      question: { type: "string" },
      appliesTo: { type: "array", items: { enum: ["fullstack", "frontend", "backend"] } },
      architectures: { type: "array", items: { enum: ["server", "serverless"] } },
      multiple: { type: "boolean" },
      default: { type: "string" },
      deprecated: { type: "string" },
      values: { type: "array", items: value },
    },
  };
  const report: Schema = {
    type: "object",
    required: ["schemaVersion", "questions", "rules", "constraints", "capabilityGroups"],
    properties: {
      schemaVersion: { const: 4, description: "The praxis.config.json schema version the answers build." },
      questions: { type: "array", items: question },
      rules: strings,
      constraints: {
        type: "object",
        required: ["serverlessRefusals", "notAvailableYet", "recommendedCapabilities", "capabilityImplications"],
        description: "The combination rules as data: template and TypeScript-only frameworks, deploy targets and what each needs, capability implications, recommended capabilities, what each serverless platform refuses and why, and what this build cannot compose yet.",
      },
      capabilityGroups: {
        type: "array",
        items: {
          type: "object",
          required: ["id", "question", "capabilities"],
          properties: { id: { type: "string" }, question: { type: "string" }, capabilities: strings },
        },
      },
    },
  };
  return wrap(
    "options",
    "The one JSON document praxiflow options --json prints: every builder question, the flag that answers it, its values with a description of each, the rules and constraints. The website's questionnaire reads it (web/lib/cli-options.json); the MCP tool list_options returns it with ok and the configuration's JSON Schema added.",
    report,
    "usage.",
  );
}

function buildProposeSchema(): Schema {
  const report: Schema = {
    type: "object",
    required: ["ok", "config", "explanations", "notes", "summary"],
    properties: {
      ok: { const: true },
      config: {
        type: "object",
        required: ["schemaVersion", "name", "shape"],
        properties: { schemaVersion: { const: 4 }, name: { type: "string" }, shape: { enum: ["fullstack", "backend", "frontend"] } },
        description: "A valid schema version 4 configuration: pass it to praxiflow --config, or to the MCP tools as config.",
      },
      explanations: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["field", "value", "why"],
          properties: { field: { type: "string", description: "Where the choice lands in praxis.config.json." }, value: {}, why: { type: "string" } },
        },
      },
      notes: { ...strings, description: "What the description asked for that Praxis does not generate, and assumptions to confirm." },
      summary: { type: "string" },
      nextStep: { type: "string", description: "MCP propose_config only: what to do next." },
    },
  };
  return wrap(
    "propose",
    "The one JSON document praxiflow propose \"<description>\" --json prints (and the MCP tool propose_config returns, with nextStep).",
    report,
    "usage or invalid_config.",
  );
}

function buildAddSchema(): Schema {
  const change: Schema = {
    type: "object",
    additionalProperties: false,
    required: ["path", "action", "method"],
    properties: {
      path: relativePath,
      action: { enum: ["create", "update", "delete"] },
      method: { enum: ["foundation", "anchors", "record"], description: "foundation: the file takes the new foundation; anchors: an edited file gets the module's wiring at its @praxis: anchors; record: provenance (praxis.config.json, fingerprints, a decision record)." },
    },
  };
  const report: Schema = {
    type: "object",
    required: ["ok", "status", "root", "module", "addedModules", "changes", "environment", "notes", "steps", "nextSteps"],
    additionalProperties: false,
    properties: {
      ok: { type: "boolean", description: "False only when status is incomplete (exit code 1)." },
      status: {
        enum: ["added", "incomplete", "already-present", "dry-run"],
        description: "incomplete: the module was written, and it is not complete until every item of steps is done; praxiflow doctor and verify report it until then.",
      },
      root: { type: "string" },
      module: { type: "string" },
      addedModules: strings,
      changes: { type: "array", items: change },
      environment: {
        type: "array",
        items: { type: "object", additionalProperties: false, required: ["file", "keys"], properties: { file: { type: "string" }, keys: strings } },
      },
      notes: strings,
      steps: {
        type: "array",
        description: "Changes to make by hand, in files the project has written in its own words. With dry-run: what would be left.",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["file", "module", "do", "code"],
          properties: { file: relativePath, module: { type: "string" }, do: { type: "string" }, code: { type: "string", description: "The lines Praxis writes there, the new ones included." } },
        },
      },
      install: { type: "string", description: "The install command that ran, or that should be run." },
      nextSteps: strings,
    },
  };
  return wrap(
    "add",
    "The one JSON document praxiflow add <module> --json prints (and the MCP tool add_module returns). The feature generators have their own: praxiflow schema --output add-resource and the rest.",
    report,
    "project_not_found, usage, add_conflict (with module and problems; nothing was written), install_failed (with result; the module was added) or error.",
  );
}

const finding: Schema = {
  type: "object",
  required: ["severity", "code", "message"],
  properties: {
    severity: { enum: ["error", "warning", "info"] },
    code: { type: "string" },
    message: { type: "string" },
    module: { type: "string" },
    file: { type: "string" },
    line: { type: ["integer", "null"] },
    rule: { type: "string" },
    fix: { type: "string" },
    details: { type: "array", items: { type: "object" } },
  },
};

function buildDoctorSchema(): Schema {
  const fix: Schema = {
    type: "object",
    additionalProperties: false,
    required: ["id", "file", "action", "status", "detail"],
    properties: {
      id: { type: "string" },
      module: { type: "string" },
      file: { type: "string" },
      action: { enum: ["delete", "patch", "json-set", "create", "record"] },
      status: { enum: ["planned", "applied", "skipped"] },
      detail: { type: "string" },
    },
  };
  const report: Schema = {
    type: "object",
    required: ["root", "ok", "runningVersion", "modules", "fingerprints", "summary", "findings", "fixes", "fixed"],
    additionalProperties: false,
    properties: {
      root: { type: "string" },
      ok: { type: "boolean", description: "false when doctor found an error (or a warning with --strict); the CLI exits 1." },
      runningVersion: { type: "string" },
      writtenBy: { type: "string" },
      modules: strings,
      fingerprints: { enum: ["valid", "missing", "invalid"] },
      summary: {
        type: "object",
        additionalProperties: false,
        required: ["errors", "warnings", "infos"],
        properties: { errors: { type: "integer" }, warnings: { type: "integer" }, infos: { type: "integer" } },
      },
      findings: { type: "array", items: finding },
      fixes: { type: "array", items: fix },
      fixed: { type: "boolean" },
    },
  };
  return wrap(
    "doctor",
    "The one JSON document praxiflow doctor [--fix] [--architecture] --json prints (and the MCP tools doctor and doctor_fix return). A report with ok false is an answer, not an error document.",
    report,
    "project_not_found, usage or error.",
  );
}

function buildDiffSchema(): Schema {
  const entry: Schema = {
    type: "object",
    additionalProperties: false,
    required: ["path", "status", "binary", "additions", "deletions"],
    properties: {
      path: relativePath,
      status: { enum: ["added", "modified", "deleted"] },
      binary: { type: "boolean" },
      modeOnly: { type: "boolean" },
      secret: { type: "boolean", description: "A file that holds secrets (.env): its contents are never printed." },
      patch: { type: "string", description: "Unified diff; left out with --stat, for binary and secret files." },
      templateChanged: { type: "boolean" },
      additions: { type: "integer" },
      deletions: { type: "integer" },
    },
  };
  const report: Schema = {
    type: "object",
    required: ["ok", "changed", "root", "runningVersion", "entries", "lockfiles", "fingerprints", "upgrades"],
    additionalProperties: false,
    properties: {
      ok: { const: true },
      changed: { type: "boolean", description: "Whether entries is not empty: what --exit-code reports as exit 1." },
      root: { type: "string" },
      writtenBy: { type: "string" },
      runningVersion: { type: "string" },
      versionNote: { type: "string" },
      entries: { type: "array", items: entry, description: "The project's own changes since generation." },
      lockfiles: strings,
      fingerprints: { enum: ["valid", "missing", "invalid"] },
      upgrades: { type: "array", items: entry, description: "Unchanged files today's templates write differently (what praxiflow upgrade applies)." },
    },
  };
  return wrap("diff", "The one JSON document praxiflow diff [--stat] --json prints (and the MCP tool diff returns).", report, "project_not_found, usage or error.");
}

function buildUpgradeSchema(): Schema {
  const change: Schema = {
    type: "object",
    additionalProperties: false,
    required: ["path", "action", "reason"],
    properties: { path: relativePath, action: { enum: ["update", "create"] }, reason: { type: "string" } },
  };
  const manual: Schema = {
    type: "object",
    additionalProperties: false,
    required: ["path", "reason", "message"],
    properties: {
      path: relativePath,
      reason: { enum: ["edited", "deleted", "added-by-project", "unknown-origin", "removed-by-template", "infrastructure"] },
      message: { type: "string" },
    },
  };
  const move: Schema = {
    type: "object",
    additionalProperties: false,
    required: ["path", "to", "origin", "note"],
    properties: {
      path: relativePath,
      to: { type: ["string", "null"], description: "Where it goes in the 2.0 layout; null when it keeps its path." },
      origin: { enum: ["edited", "added", "unknown"] },
      note: { type: "string" },
    },
  };
  const report: Schema = {
    type: "object",
    additionalProperties: false,
    required: ["ok", "schemaVersion", "root", "from", "to", "status", "layout", "fingerprints", "dryRun", "applied", "manual", "decisionRecord", "layoutChange", "notes", "next"],
    properties: {
      ok: { const: true },
      schemaVersion: { const: FORMAT_VERSION.upgrade },
      root: { type: "string" },
      from: { type: ["string", "null"], description: "The Praxis version that wrote the project." },
      to: { type: "string" },
      status: { enum: ["up-to-date", "upgraded", "dry-run", "needs-fingerprints", "layout-changed", "generated"] },
      layout: { enum: ["current", "1.x"] },
      fingerprints: { enum: ["valid", "missing", "invalid"] },
      dryRun: { type: "boolean" },
      applied: { type: "array", items: change, description: "Fingerprint-exact changes, applied (or that would be with --dry-run)." },
      manual: { type: "array", items: manual, description: "What upgrade left for a person; never changed or deleted." },
      decisionRecord: { type: ["string", "null"] },
      layoutChange: {
        oneOf: [
          { type: "null" },
          {
            type: "object",
            additionalProperties: false,
            required: ["stack", "message", "out", "command", "moves"],
            properties: {
              stack: { enum: ["express", "gin", "django"] },
              message: { type: "string" },
              out: { type: ["string", "null"] },
              command: { type: "string" },
              moves: { type: "array", items: move },
            },
          },
        ],
      },
      notes: strings,
      next: strings,
    },
  };
  return wrap(
    "upgrade",
    "The one JSON document praxiflow upgrade [--dry-run] [--out <dir>] --json prints (and the MCP tool upgrade returns). It exits 0 whenever it ran, whatever is left under manual.",
    report,
    "project_not_found, project_newer (written by a newer Praxis), usage, destination_exists (--out names a folder that exists) or error.",
  );
}

function buildTemplatesSchema(): Schema {
  const report: Schema = {
    type: "object",
    required: ["ok"],
    additionalProperties: false,
    properties: {
      ok: { const: true },
      id: { type: "string", description: "The picked template's id, or starter." },
      framework: { type: "string", description: "With --framework or --out." },
      language: { type: "string", description: "With --framework or --out." },
      out: { type: "string", description: "With --out: the folder holding the frontend-only project." },
      files: { ...strings, description: "With --out: the files in it to copy into an existing frontend, relative and sorted." },
      status: { enum: ["waiting", "picked"], description: "MCP template_choice only; id is absent while waiting." },
      url: { type: "string", description: "MCP template_choice while waiting: the gallery's address." },
    },
  };
  return wrap(
    "templates",
    "The one JSON document praxiflow templates --json prints (and the MCP tool template_choice returns, with status).",
    report,
    "usage, invalid_value, invalid_config, destination_exists (--out holds files) or error (nothing was picked in time).",
  );
}

const stepsSchema = (description: string): Schema => ({
  type: "array",
  description,
  items: {
    type: "object",
    additionalProperties: false,
    required: ["do"],
    properties: { file: { type: "string", description: "The file the step is about." }, do: { type: "string" }, code: { type: "string" } },
  },
});

function buildFeatureSchema(): Schema {
  const report: Schema = {
    type: "object",
    additionalProperties: false,
    required: ["ok", "feature", "reference", "out", "files", "skipped", "steps"],
    properties: {
      ok: { const: true },
      feature: { type: "string" },
      reference: { type: "boolean", description: "True for a backend feature: code to read and port, not to drop in." },
      framework: { type: "string", description: "seo only: the framework the files are for." },
      stack: { type: "string", description: "Backend features only." },
      out: { type: "string", description: "The folder the files were written to: the project, or --out." },
      files: { ...strings, description: "The files written, relative to out and sorted." },
      skipped: {
        type: "array",
        description: "Files, or whole skill folders, not written because the project already has them.",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["path", "reason"],
          properties: { path: { type: "string" }, reason: { type: "string" } },
        },
      },
      steps: stepsSchema("What is left to do by hand, in order. Praxis changes no existing file."),
    },
  };
  return wrap(
    "feature",
    "The one JSON document praxiflow feature <name> --json prints (and the MCP tool feature returns).",
    report,
    "usage, invalid_value (an unknown feature, framework or stack, or no framework found in package.json), destination_exists (--out holds files) or error.",
  );
}

function buildAdoptSchema(): Schema {
  const object = (properties: Record<string, Schema>, optional: string[] = []): Schema => ({
    type: "object",
    additionalProperties: false,
    required: Object.keys(properties).filter((name) => !optional.includes(name)),
    properties,
  });
  const text: Schema = { type: "string" };
  const orNull = (schema: Schema): Schema => ({ oneOf: [{ type: "null" }, schema] });
  const nullable: Schema = { type: ["string", "null"] };
  const place = orNull(object({ file: text, line: { type: "integer" } }));
  const kit: SchemaKit = {
    object,
    text,
    nullable,
    strings,
    server: (versions, more = {}) => ({
      description: "What was read from the repository; null when its stack is refused.",
      ...object({
        name: text,
        folder: { ...nullable, description: "The project's folder in its repository; null at the repository's root." },
        packageManager: text,
        versions: object(Object.fromEntries(versions.map((name) => [name, text]))),
        app: object({
          entry: nullable,
          build: nullable,
          start: text,
          test: nullable,
          portVariable: { ...nullable, description: "The variable that sets the port; null when it is fixed in the code." },
          port: { type: "integer" },
          databaseVariables: strings,
          postgresImage: nullable,
        }),
        environment: { ...strings, description: "Names of the environment variables the code and .env.example mention, never their values." },
        migrations: strings,
        deployment: { ...strings, description: "CI and hosting files that are there already. For a project in a folder, files outside it that name the folder too, each starting with ../" },
        routes: { type: "array", description: "The routes found by reading the code.", items: object({ method: text, path: text, source: { type: "string", description: "file:line" } }) },
        ...more,
      }),
    }),
  };
  const report = object({
    ok: { type: "boolean", description: "False when something blocks the adoption or a check found a problem (exit code 1)." },
    action: { enum: ["check", "start", "next"] },
    project: text,
    stage: { enum: ["behaviour", "foundation", "move", "handover", null], description: "The stage the adoption is in after this run, 1 to 4 in this order; null before it starts and when it is finished." },
    blockers: {
      type: "array",
      description: "Why the repository cannot be adopted as it is, each with what to do. Empty when it can.",
      items: object({ code: { type: "string", description: "A stable identifier, such as express-version, stack-not-available or dirty-tree." }, file: relativePath, line: { type: "integer" }, message: text, fix: text }, ["file", "line"]),
    },
    findings: {
      type: "array",
      description: "next: what the checks of the stage found, in the shape verify uses.",
      items: object({ file: nullable, line: { type: ["integer", "null"] }, rule: { type: "string", description: "adopt/<rule>" }, message: text, fix: text }),
    },
    coverage: {
      type: "array",
      description: "next: the status codes the behaviour tests saw, by route.",
      items: object({ method: text, path: text, statuses: { type: "array", items: { type: "integer" } } }),
    },
    logic: orNull({
      description: "next, when stage 3 or 4 passes: the functions of the code the adoption started from beside the code now. A list for a person to read, never a reason to stop.",
      ...object({
        compared: { type: "integer", description: "Functions of the old code." },
        same: { type: "integer", description: "Of those, how many have the same code, wherever it is now." },
        moved: { type: "integer", description: "How many were split, joined or connected in another way with nothing found missing." },
        functions: {
          type: "array",
          description: "What to read, the most important first.",
          items: object({
            name: { type: "string", description: "The function, or the route its handler answers." },
            before: { description: "Null for code that was not there.", ...place },
            after: { description: "Null when no function of the new code is its successor.", ...place },
            differences: {
              type: "array",
              items: object({
                kind: { enum: ["function", "condition", "calculation", "query", "field", "number", "text", "result", "order", "call", "statement"] },
                before: { ...nullable, description: "The code before; null when it is new. Long code is cut, and a text that may be a secret is not repeated." },
                after: { ...nullable, description: "The code now; null when it is gone." },
                file: { type: "string", description: "Where to look: the new code when there is some, else the old." },
                line: { type: "integer" },
                elsewhere: { description: "Where the same code still is, in a function this one does not reach.", ...place },
              }),
            },
          }),
        },
        unread: { ...strings, description: "Files that could not be read, and are not compared." },
      }),
    }),
    detected: { oneOf: [{ type: "null" }, ...STACKS.map((entry) => entry.detected(kit))] },
    config: { type: ["object", "null"], description: "The praxis.config.json choices the project would get (praxiflow schema)." },
    changes: orNull(object({
      files: { ...strings, description: "Files stage 2 adds. None of them exists." },
      dependencies: { ...strings, description: "Packages stage 2 adds to package.json, as name@version." },
      versions: { ...strings, description: "Packages the project has in another major version than Praxis's files are written for." },
      later: { type: "array", description: "Files stages 3 and 4 add or merge, and why they wait.", items: object({ path: text, stage: { enum: [3, 4] }, reason: text }) },
    })),
    files: { ...strings, description: "Files this run wrote, package.json when packages were added to it, and praxis.adoption.json when the last run removed it." },
    notes: strings,
    steps: stepsSchema("What to do next, in order."),
  });
  return wrap(
    "adopt",
    "The one JSON document praxiflow adopt --json prints (and the MCP tool adopt returns).",
    report,
    "usage (no adoption has started, or praxis.adoption.json is not valid), invalid_config (--config), missing_tools (Docker) or error.",
  );
}

export function buildCommandSchema(name: CommandSchemaOutput): Schema {
  switch (name) {
    case "create":
      return buildCreateSchema();
    case "options":
      return buildOptionsSchema();
    case "propose":
      return buildProposeSchema();
    case "add":
      return buildAddSchema();
    case "doctor":
      return buildDoctorSchema();
    case "diff":
      return buildDiffSchema();
    case "upgrade":
      return buildUpgradeSchema();
    case "templates":
      return buildTemplatesSchema();
    case "feature":
      return buildFeatureSchema();
    case "adopt":
      return buildAdoptSchema();
  }
}

export function formatCommandSchema(name: CommandSchemaOutput): string {
  return `${JSON.stringify(buildCommandSchema(name), null, 2)}\n`;
}
