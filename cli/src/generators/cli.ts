import path from "node:path";
import { generateEndpoint, ENDPOINT_METHODS } from "./endpoint";
import { generateFunction, generateInternal } from "./function";
import { FIELD_TYPE_HELP, FIELD_TYPES } from "./fields";
import { generateJob } from "./job";
import { generateMigration } from "./migration";
import { generateResource } from "./resource";
import { GeneratorOptions, GeneratorPostError } from "./shared";
import { GeneratorError, generatorErrorDocument, GeneratorKind, GeneratorResult } from "./types";

/**
 * `praxiflow add resource|endpoint|job|migration …`: argument checks, help,
 * and the text or --json output. The add command (lifecycle/cli.ts) hands
 * these sub-commands here.
 */

export interface GeneratorSpec {
  usage: string;
  summary: string;
  /** Names of the positional arguments after the generator. */
  arguments: string[];
  /** Flags this generator takes beyond --project, --dry-run and --json. */
  flags: string[];
  examples: string[];
}

export const GENERATOR_SPECS: Readonly<Record<GeneratorKind, GeneratorSpec>> = {
  resource: {
    usage: 'praxiflow add resource <name> [--fields "<name:type,...>"] [--project <dir>] [--dry-run] [--json]',
    summary:
      "Write a feature module the Praxis way: src/modules/<name>/ with index, routes, service, repository, schemas, errors and a unit test; an integration test against PostgreSQL; the Prisma model and its migration (prisma migrate diff); the OpenAPI paths and schemas; the router registration; and the feature in praxis.architecture.json and the agent files. Routes: list (cursor pagination), create, get, update (PATCH) and delete under /api/v1/<name>. Needs the project's dependencies installed (it runs the project's Prisma CLI).",
    arguments: ["name"],
    flags: ["--fields"],
    examples: [
      'praxiflow add resource users --fields "email:string,name:string?"',
      'praxiflow add resource orders --fields "title:string,price:int,ownerId:ref(users)"',
      "praxiflow add resource tags --dry-run --json",
    ],
  },
  endpoint: {
    usage: "praxiflow add endpoint <module> <METHOD> <path> [--project <dir>] [--dry-run] [--json]",
    summary:
      `Add one route to a module the resource generator wrote: the handler in routes.ts, a service function, its request and response schemas, the OpenAPI operation and a test. METHOD is one of ${ENDPOINT_METHODS.join(", ")}; the path is under /api/v1, with parameters as {id} or :id.`,
    arguments: ["module", "METHOD", "path"],
    flags: [],
    examples: ["praxiflow add endpoint orders POST /orders/{id}/cancel", "praxiflow add endpoint orders GET /orders/stats"],
  },
  function: {
    usage: "praxiflow add function <feature> <name> --auth <user|webhook|public|operator> [--kind <query|mutation|action|http>] [--project <dir>] [--dry-run] [--json]",
    summary:
      "Convex: add a function to a feature. --auth user writes a query, mutation (default) or action in the feature's queries.ts, mutations.ts or actions.ts, with its @praxis:auth marker, args and returns validators and requireUser(ctx) first; webhook, public and operator write an HTTP route in convex/http.ts that verifies its caller first (a webhook secret, a rate limit per hashed IP, or the operator secret). Each gets its handler function in handler.ts, a test in handler.test.ts and, for a secret, its name in convex/convex.config.ts and .env.example. convex/_generated is updated as npx convex codegen would.",
    arguments: ["feature", "name"],
    flags: ["--auth", "--kind"],
    examples: [
      "praxiflow add function notes archive --auth user",
      "praxiflow add function notes search --auth user --kind query",
      "praxiflow add function notes delivered --auth webhook",
    ],
  },
  internal: {
    usage: "praxiflow add internal <feature> <name> [--project <dir>] [--dry-run] [--json]",
    summary:
      "Convex: add an internal mutation to a feature's internal.ts (the privileged surface actions, crons, the scheduler and npx convex run use), its handler function and a test that it runs for the server and that no client can call it.",
    arguments: ["feature", "name"],
    flags: [],
    examples: ["praxiflow add internal notes recount"],
  },
  job: {
    usage: 'praxiflow add job <module> <name> [--schedule "<cron>"] [--project <dir>] [--dry-run] [--json]',
    summary:
      "Add a background task to a module: the task in its jobs.ts, the export from its index.ts, the worker registration and a test; with --schedule, also the scheduler entry. Needs the background-jobs capability (scheduled-jobs with --schedule), and refuses with the reason when the project does not have it.",
    arguments: ["module", "name"],
    flags: ["--schedule"],
    examples: ["praxiflow add job orders send-receipts", 'praxiflow add job orders close-stale --schedule "0 3 * * *"'],
  },
  migration: {
    usage: "praxiflow add migration <name> [--project <dir>] [--dry-run] [--json]",
    summary: "Write an empty Prisma migration, prisma/migrations/<timestamp>_<name>/migration.sql, with a header that says how it is applied.",
    arguments: ["name"],
    flags: [],
    examples: ["praxiflow add migration add_order_status"],
  },
};

const FLAG_HELP: Readonly<Record<string, string>> = {
  "--fields": `Columns, comma-separated name:type (? after the type: optional). Types: ${FIELD_TYPES.join(", ")}`,
  "--schedule": 'Five-field cron expression, for example "0 3 * * *"',
  "--auth": "Convex: who may call the function: user, webhook, public or operator (its @praxis:auth marker)",
  "--kind": "Convex: query, mutation (default) or action for --auth user; http for webhook, public and operator",
  "--project": "The project folder (default: the current folder or the nearest one above it with praxis.config.json)",
  "--dry-run": "List what would change; write nothing",
  "--json": "Print the result as JSON (praxiflow schema --output add-<generator>)",
};

export function formatGeneratorHelp(kind: GeneratorKind): string {
  const spec = GENERATOR_SPECS[kind];
  const flags = [...spec.flags, "--project", "--dry-run", "--json"].map((flag) => `  ${flag.padEnd(16)}${FLAG_HELP[flag]}`);
  const lines = [
    "Examples:",
    ...spec.examples.map((example) => `  ${example}`),
    "",
    "Usage:",
    `  ${spec.usage}`,
    "",
    wrap(spec.summary, 78),
    "",
    "Options:",
    ...flags,
    `  ${"-h, --help".padEnd(16)}Show this help`,
  ];
  if (kind === "resource") {
    lines.push("", "Field types:", ...FIELD_TYPES.map((type) => `  ${type.padEnd(10)}${FIELD_TYPE_HELP[type]}`));
  }
  return lines.join("\n");
}

function wrap(text: string, width: number): string {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if (line && line.length + word.length + 1 > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines.join("\n");
}

export interface GeneratorCommandIo {
  write: (text: string) => void;
  /** Where a refusal goes without --json; stderr by default. */
  writeError?: (text: string) => void;
  cwd?: string;
  /** Overrides for tests. */
  options?: Partial<GeneratorOptions>;
}

/**
 * Runs `praxiflow add <generator> …` with arguments already split into
 * positionals (the generator first) and flags, and returns the exit code.
 * A refusal prints the reason (or the JSON error document) and returns its
 * exit code: 2 usage, 3 missing tool, 4 conflict, 5 written but not finished.
 */
export async function runGeneratorCommand(
  kind: GeneratorKind,
  positionals: string[],
  flags: Record<string, string | boolean | string[]>,
  io: GeneratorCommandIo,
): Promise<number> {
  const json = flags["--json"] === true;
  const writeError = io.writeError ?? ((text: string) => process.stderr.write(`${text}\n`));
  try {
    const result = await runGenerator(kind, positionals, flags, io);
    io.write(json ? JSON.stringify(result, null, 2) : formatGeneratorResult(result));
    return 0;
  } catch (error) {
    if (error instanceof GeneratorError) {
      if (json) io.write(JSON.stringify(generatorErrorDocument(error), null, 2));
      else writeError(`Error: ${error.message}`);
      return error.exitCode;
    }
    if (error instanceof GeneratorPostError) {
      if (json) io.write(JSON.stringify({ ok: false, error: { code: error.code, message: error.message, exitCode: error.exitCode }, result: error.result }, null, 2));
      else {
        io.write(formatGeneratorResult(error.result));
        writeError(`Error: ${error.message}`);
      }
      return error.exitCode;
    }
    throw error;
  }
}

async function runGenerator(
  kind: GeneratorKind,
  positionals: string[],
  flags: Record<string, string | boolean | string[]>,
  io: GeneratorCommandIo,
): Promise<GeneratorResult> {
  const spec = GENERATOR_SPECS[kind];
  for (const flag of ["--cloud", "--no-install", "--fields", "--schedule", "--auth", "--kind"]) {
    if (flags[flag] !== undefined && !spec.flags.includes(flag)) {
      throw new GeneratorError("usage", `praxiflow add ${kind} does not take ${flag}.\nUsage: ${spec.usage}`);
    }
  }
  if (positionals.length !== spec.arguments.length) {
    const missing = spec.arguments.slice(positionals.length).map((name) => `<${name}>`).join(" ");
    throw new GeneratorError(
      "usage",
      positionals.length < spec.arguments.length
        ? `praxiflow add ${kind} needs ${missing}.\nUsage: ${spec.usage}`
        : `praxiflow add ${kind} takes ${spec.arguments.length} argument${spec.arguments.length === 1 ? "" : "s"} (${spec.arguments.map((name) => `<${name}>`).join(" ")}); got "${positionals.join(" ")}". Quote a value that has spaces.\nUsage: ${spec.usage}`,
    );
  }
  const project = flags["--project"];
  const options: GeneratorOptions = {
    ...io.options,
    cwd: typeof project === "string" ? path.resolve(io.cwd ?? process.cwd(), project) : io.cwd ?? io.options?.cwd,
    dryRun: flags["--dry-run"] === true,
  };
  switch (kind) {
    case "resource":
      return generateResource(positionals[0], { ...options, fields: flags["--fields"] as string | undefined });
    case "endpoint":
      return generateEndpoint(positionals[0], positionals[1], positionals[2], options);
    case "function":
      return generateFunction(positionals[0], positionals[1], { ...options, auth: flags["--auth"] as string | undefined, kind: flags["--kind"] as string | undefined });
    case "internal":
      return generateInternal(positionals[0], positionals[1], options);
    case "job":
      return generateJob(positionals[0], positionals[1], { ...options, schedule: flags["--schedule"] as string | undefined });
    case "migration":
      return generateMigration(positionals[0], options);
  }
}

export function formatGeneratorResult(result: GeneratorResult): string {
  const dry = result.status === "dry-run";
  const what = result.generator === "function" || result.generator === "internal"
    ? `${result.generator === "internal" ? "internal function" : "function"} ${result.summary.functions.join(", ")}`
    : result.generator === "migration"
    ? `migration ${result.summary.migration?.split("/").pop() ?? ""}`
    : result.generator === "endpoint"
      ? `endpoint ${result.summary.routes.join(", ")} to module ${result.module}`
      : result.generator === "job"
        ? `job ${result.summary.job}`
        : `resource ${result.module}`;
  const lines = [`${dry ? "Would add" : "Added"} ${what} in ${result.root}.`];
  const symbol = { create: "+", update: "~" } as const;
  for (const change of result.changes) lines.push(`  ${symbol[change.action]} ${change.path}`);
  if (result.generator === "resource" && result.summary.functions.length) {
    lines.push(`Functions: ${result.summary.functions.join(", ")}`);
    lines.push(`Table ${result.summary.model} in convex/schema.ts`);
  } else if (result.generator === "resource") {
    lines.push(`Routes: ${result.summary.routes.join(", ")}`);
    lines.push(`Model ${result.summary.model}; migration ${result.summary.migration}`);
  }
  for (const note of result.notes) lines.push(`Note: ${note}`);
  if (dry) {
    lines.push("Nothing was written (--dry-run).");
    return lines.join("\n");
  }
  lines.push("", "Next steps:", ...result.nextSteps.map((step) => `  - ${step}`));
  return lines.join("\n");
}
