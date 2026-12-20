import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { praxisVersion, configSchemaUrl } from "../config/record";
import { AnswerFlags, parseAnswer } from "../cli/answers";
import { allowedValues, AnswerKey, optionsCatalog, QUESTIONS } from "../cli/catalog";
import { buildConfigSchema } from "../cli/jsonSchema";
import { errorDocument } from "../cli/output";
import { createProject, planProject, prepareConfig } from "../cli/project";
import { proposeConfig, summarize } from "../cli/propose";

/**
 * `praxiflow mcp`: an MCP server on stdio so an AI agent can drive Praxis.
 * stdout carries only protocol messages; install and git output from
 * create_project goes to stderr.
 */

export const SERVER_INSTRUCTIONS = `Praxis creates new projects from a validated configuration: Flow (a Next.js, Vite, Vue, Astro or Angular frontend and/or an Express API) or Pro (a production Django or Go API).
Typical flow: propose_config with the user's own words, show the user the summary and each explanation, adjust with answers if they disagree, then dry_run, then create_project.
list_options lists every question and value; validate_config checks a configuration and lists valid values for anything wrong.
Every configuration can be given as "config" (praxis.config.json shape, may "extends" a team preset), as "answers" (one value per builder question), or both (answers win).
Nothing is written except by create_project, which never overwrites an existing folder.`;

function answersShape(): Record<string, z.ZodTypeAny> {
  const shape: Record<string, z.ZodTypeAny> = {};
  for (const question of QUESTIONS) {
    const values = allowedValues(question.key) as [string, ...string[]];
    const item = z.enum(values);
    shape[question.key] = (question.multiple ? z.array(item) : item)
      .optional()
      .describe(`${question.question} (CLI flag ${question.flag}). Applies to: ${question.appliesTo.join(", ")}. Default: ${question.defaultDescription}.`);
  }
  return shape;
}

const configInput = {
  config: z
    .record(z.string(), z.unknown())
    .optional()
    .describe(`A praxis.config.json object (JSON Schema: ${configSchemaUrl()}, also returned by list_options). May be partial when it uses "extends" or when answers fill the rest.`),
  answers: z
    .object(answersShape())
    .optional()
    .describe("Answers to the builder's questions, as list_options names them. Any question left out takes its default."),
  name: z.string().optional().describe("Project name; overrides config.name. Lowercase letters, digits and hyphens are always safe."),
  directory: z
    .string()
    .optional()
    .describe("Folder the project is created in (as ./<name>), and where relative \"extends\" paths resolve. Defaults to the server's working directory."),
  outDir: z.string().optional().describe("Exact folder to write the project to instead of <directory>/<name>. Must not exist."),
};

type ConfigArgs = {
  config?: Record<string, unknown>;
  answers?: Record<string, unknown>;
  name?: string;
  directory?: string;
  outDir?: string;
};

/** Re-checks answers the same way the CLI flags are checked (aliases, list expansion). */
function toAnswerFlags(answers: Record<string, unknown> | undefined): AnswerFlags | undefined {
  if (!answers) return undefined;
  const flags: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(answers)) {
    if (value === undefined) continue;
    flags[key] = Array.isArray(value)
      ? value.flatMap((item) => parseAnswer(key as AnswerKey, String(item)) as string[])
      : parseAnswer(key as AnswerKey, String(value));
  }
  return flags as AnswerFlags;
}

function directoryOf(args: ConfigArgs): string {
  return path.resolve(process.cwd(), args.directory ?? ".");
}

async function prepared(args: ConfigArgs) {
  const answers = toAnswerFlags(args.answers);
  if (!args.config && !answers) {
    throw new Error('give a configuration as "config", as "answers", or both');
  }
  return prepareConfig(args.config ?? {}, {
    name: args.name,
    answers,
    baseDirectory: directoryOf(args),
  });
}

function result(value: unknown, isError = false) {
  return {
    content: [{ type: "text" as const, text: JSON.stringify(value, null, 2) }],
    structuredContent: value as Record<string, unknown>,
    ...(isError ? { isError: true } : {}),
  };
}

function failure(error: unknown) {
  return result(errorDocument(error), true);
}

export function createMcpServer(): McpServer {
  const server = new McpServer(
    { name: "praxiflow", version: praxisVersion() },
    { instructions: SERVER_INSTRUCTIONS },
  );

  server.registerTool(
    "list_options",
    {
      title: "List Praxis options",
      description:
        "Every builder question with its allowed values, a plain-language description of each, defaults, which project types it applies to, and the combination rules. Also returns the JSON Schema of praxis.config.json.",
      inputSchema: {},
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async () => result({ ok: true, ...optionsCatalog(), schema: buildConfigSchema() }),
  );

  server.registerTool(
    "validate_config",
    {
      title: "Validate a Praxis configuration",
      description:
        "Checks a configuration without writing anything. Returns the normalized praxis.config.json and its modules, or the problem with the valid values for it.",
      inputSchema: configInput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args: ConfigArgs) => {
      try {
        const { config, modules } = await prepared(args);
        return result({ ok: true, valid: true, summary: summarize(config), config, modules });
      } catch (error) {
        // An invalid configuration is an answer, not a tool failure.
        return result({ valid: false, ...errorDocument(error) });
      }
    },
  );

  server.registerTool(
    "propose_config",
    {
      title: "Propose a configuration from a description",
      description:
        "Turns a plain-language description (for example \"a booking site for my yoga studio where clients log in\") into a valid configuration, with a one-line reason for every choice. Deterministic rules, no network. Show the user the summary and the reasons before creating anything.",
      inputSchema: {
        description: z.string().min(1).describe("What the user wants to build, in their own words."),
        name: z.string().optional().describe("Project name; derived from the description when left out."),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async ({ description, name }: { description: string; name?: string }) => {
      try {
        const proposal = proposeConfig(description, { name });
        return result({
          ok: true,
          ...proposal,
          nextStep: "Confirm with the user, then call dry_run with this config, then create_project.",
        });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "dry_run",
    {
      title: "Dry run",
      description:
        "Resolves everything a real run would: destination, modules, every file the project would contain, the commands that would run and the next steps. Writes nothing at the destination.",
      inputSchema: configInput,
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args: ConfigArgs) => {
      try {
        const { config } = await prepared(args);
        const plan = await planProject(config, { cwd: directoryOf(args), outDir: args.outDir });
        return result({ ok: true, dryRun: true, ...plan });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "create_project",
    {
      title: "Create the project",
      description:
        "Writes the project to <directory>/<name> (or outDir). Never writes into an existing folder. Dependencies are not installed unless install is true, because installs can take minutes; the returned nextSteps include the install command.",
      inputSchema: {
        ...configInput,
        install: z.boolean().optional().describe("Install dependencies after writing the files. Default false."),
        git: z.boolean().optional().describe("Run git init (skipped inside an existing repository). Default true."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args: ConfigArgs & { install?: boolean; git?: boolean }) => {
      try {
        const { config } = await prepared(args);
        const created = await createProject(
          { ...config, installDependencies: args.install ?? false, initializeGit: args.git ?? true },
          { cwd: directoryOf(args), outDir: args.outDir, childOutput: "stderr" },
        );
        return result({ ok: true, dryRun: false, ...created });
      } catch (error) {
        return failure(error);
      }
    },
  );

  return server;
}

export async function startMcpServer(): Promise<void> {
  const server = createMcpServer();
  const transport = new StdioServerTransport();
  await server.connect(transport);
  // Stay alive until the client closes stdin.
  await new Promise<void>((resolve) => {
    server.server.onclose = () => resolve();
    process.stdin.once("end", () => resolve());
  });
}
