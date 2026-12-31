import { randomBytes } from "node:crypto";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { adoptable, STACKS } from "../adopt/registry";
import { praxisVersion, configSchemaUrl } from "../config/record";
import { AnswerFlags, parseAnswer } from "../cli/answers";
import { allowedValues, AnswerKey, FEATURE_STACKS, featureDescription, FEATURES, FeatureStack, optionsCatalog, QUESTIONS } from "../cli/catalog";
import { buildConfigSchema } from "../cli/jsonSchema";
import { errorDocument } from "../cli/output";
import { checkTemplateRequest, createProject, planProject, prepareConfig, templateResult } from "../cli/project";
import { TEMPLATE_WAIT_SECONDS } from "../cli/command";
import { UsageError } from "../cli/terminal";
import { FRONTEND_FRAMEWORKS_V4, FRONTEND_LANGUAGES, FrontendFrameworkV4, FrontendLanguage } from "../config/v4";
import { GalleryChoice, GallerySession, startGallery } from "../ui/gallery";
import { openBrowser } from "../ui/openBrowser";
import { proposeConfig, summarize } from "../cli/propose";
import { findExecutable } from "../generator/environment";
import { addModule, runCommand } from "../lifecycle/add";
import { addResultDocument, diffDocument } from "../lifecycle/cli";
import { runDiff } from "../lifecycle/diff";
import { runDoctor } from "../lifecycle/doctor";
import { foundationErrorDocument, lifecycleErrorDocument } from "../lifecycle/errors";
import { runExplain } from "../lifecycle/explain";
import { runStatus } from "../lifecycle/status";
import { runSync } from "../lifecycle/sync";
import { viewProjectRoot } from "../view/data";
import { startViewServer, ViewSession } from "../view/server";

/**
 * `praxiflow mcp`: an MCP server on stdio so an AI agent can drive Praxis.
 * stdout carries only protocol messages; install and git output from
 * create_project goes to stderr.
 */

export const SERVER_INSTRUCTIONS = `Praxis is the architecture foundation for agentic development. It creates production-ready projects from a validated configuration (schema version 4): a backend on a server (TypeScript + Express, Python + Django, Go + Gin, each with PostgreSQL) or serverless (Convex, Supabase), a web frontend (Next.js, Vite, Vue, Astro, Angular), or both; and it keeps their architecture enforced.
Typical flow: propose_config with the user's own words, show the user the summary and each explanation, adjust with answers if they disagree, then dry_run, then create_project. Then, for each feature, use the generators (add_resource, add_endpoint, add_job, add_migration; on Convex add_function and add_internal; on Supabase add_function and add_rpc) instead of hand-writing the structure they cover, edit the generated code, and run verify.
list_options lists every question and value; validate_config checks a configuration and lists valid values for anything wrong.
Every configuration can be given as "config" (praxis.config.json shape, may "extends" a team preset), as "answers" (one value per builder question), or both (answers win).
Nothing is written except by create_project (which never overwrites an existing folder), add_module, the feature generators (add_resource, add_endpoint, add_function, add_internal, add_job, add_migration, and on Supabase add_rpc), doctor_fix, sync, upgrade, client, feature and adopt (which never overwrite a file) and template_choice with out.
To let the person pick a landing page: choose_template opens the local gallery, then template_choice returns the pick. A chat without a terminal shows the website's preview links (https://praxissflow.netlify.app/preview) instead. To change the template of an existing project, call template_choice with out set to a new temporary folder and copy the files it lists, never over a file the person edited without asking (add to .gitignore rather than replace it, carry the Design decisions section into the new DESIGN.md, keep site.json and the SEO files), then verify and delete the folder.
view starts the read-only dashboard of a project and returns its URL for the user to open; client writes a typed TypeScript client from an OpenAPI file.
On a project Praxis did not generate: feature adds the SEO and AI-search files (seo) or the design skills (design) and returns the steps left for you to do, or writes one backend feature (sign-in, jobs, email, uploads, ...) as reference code to a separate folder for you to port. adopt brings an existing ${adoptable("or")} backend onto the Praxis architecture in place, stage by stage, with check first. client and the template tools work there too; every tool below needs a project Praxis generated.
After day one, on a project Praxis generated (pass its folder as "project"): status gives the project at a glance and the next command, doctor checks it against praxis.config.json, diff shows what changed since generation, upgrade moves the project onto this Praxis version's foundation (dryRun first), add_module adds a module (dryRun first; the project's AGENTS.md lists the modules it accepts), and doctor_fix applies the known fixes doctor lists under "fixes" (show them to the user first).
On a project with praxis.architecture.json: explain says what a path is (layer, rules, what it may import, the generator to use) before you add or move code, and sync regenerates AGENTS.md, ARCHITECTURE.md, CLAUDE.md, the folder notes and the enforcement config after you add or remove a feature folder (it never overwrites a file the user edited unless force).
After every change to a generated project, run verify (fast first, then the full run before you finish) and fix each finding it returns: each names the file, line, rule and fix.`;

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

/** Errors from add_module, doctor, doctor_fix, diff and upgrade: the document their CLI --json prints. */
function lifecycleFailure(error: unknown) {
  return result(lifecycleErrorDocument(error), true);
}

/** Stops the dashboards the view tool started; they live as long as the connection. */
const closeDashboards = new WeakMap<McpServer, () => Promise<void>>();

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
        name: z.string().optional().describe("Project name; when left out, the name the description gives (\"called X\", \"named X\", a quoted name), else my-app."),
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

  const projectInput = {
    project: z
      .string()
      .optional()
      .describe("Folder of the generated project (the one with praxis.config.json), or any folder inside it. Relative paths resolve against the server's working directory, which is the default."),
  };
  const projectDirectory = (project: string | undefined) => path.resolve(process.cwd(), project ?? ".");

  server.registerTool(
    "add_module",
    {
      title: "Add a module to an existing project",
      description:
        "praxiflow add: applies one module (for example capability.redis-cache, auth.jwt, deployment.docker, ui.ora, or a capability such as sentry or infra.terraform.aws) to a generated project as if it had been chosen at create time, and updates praxis.config.json and AGENTS.md. Files the project has not edited take the new foundation; edited files get the module's wiring at the @praxis: anchors. When a file says something in the project's own words, the result has status incomplete, ok false and steps: make each change in its file, with the code given; the module is not complete, and doctor and verify report it, until they are done. A conflict stops it before anything is written. Run with dryRun first and show the user the changes. The project's AGENTS.md lists the modules this project accepts.",
      inputSchema: {
        ...projectInput,
        module: z.string().min(1).describe("Module id, for example capability.redis-cache or sentry."),
        cloud: z.enum(["aws", "azure", "gcp"]).optional().describe("Cloud for Terraform, when the module implies it and the project has none yet."),
        dryRun: z.boolean().optional().describe("Report every file that would change; write nothing. Default false."),
        install: z.boolean().optional().describe("Run the project's install command afterwards. Default false, because installs can take minutes; the result names the command."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args: { project?: string; module: string; cloud?: string; dryRun?: boolean; install?: boolean }) => {
      try {
        const added = await addModule(args.module, {
          cwd: projectDirectory(args.project),
          cloud: args.cloud,
          dryRun: args.dryRun ?? false,
          install: args.install ?? false,
          // stdout carries only protocol messages.
          runCommand: (command, commandArgs, cwd) => runCommand(command, commandArgs, cwd, true),
          findExecutable: (name) => findExecutable(name),
        });
        return result(addResultDocument(added, args.install ?? false));
      } catch (error) {
        return lifecycleFailure(error);
      }
    },
  );

  server.registerTool(
    "doctor",
    {
      title: "Check a project against praxis.config.json",
      description:
        "praxiflow doctor: checks a generated project against its praxis.config.json: every module's files present, @praxis: anchors intact (exactly once), wiring, dependencies and environment keys in place, the recorded Praxis version, and known defects from the module changelog. With the project's recorded fingerprints (fingerprints: \"valid\") the check is exact with any Praxis version: files-edited lists the project's own edits, upgrade-available the template changes since, and errors are real problems. fixes lists what doctor_fix would change. Writes nothing. ok is false when it finds an error (or a warning with strict).",
      inputSchema: {
        ...projectInput,
        strict: z.boolean().optional().describe("Fail on warnings as well as errors."),
        ignore: z.array(z.string()).optional().describe("gitignore-style patterns for files removed on purpose."),
        architecture: z.boolean().optional().describe("Also check the code against praxis.architecture.json's rules, as doctor --architecture does: environment reads outside config, modules without a public entry or a test, forbidden imports, the database used outside its data-access file, missing anchors, routes and OpenAPI operations that disagree, files outside the layers (warnings). Each finding has file, line, rule and fix. Default false."),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args: { project?: string; strict?: boolean; ignore?: string[]; architecture?: boolean }) => {
      try {
        const report = await runDoctor({
          cwd: projectDirectory(args.project),
          strict: args.strict ?? false,
          ignore: args.ignore ?? [],
          architecture: args.architecture ?? false,
        });
        // A failing check is an answer, not a tool failure: ok carries it.
        return result({ ...report });
      } catch (error) {
        return lifecycleFailure(error);
      }
    },
  );

  server.registerTool(
    "doctor_fix",
    {
      title: "Apply the known fixes doctor lists",
      description:
        "praxiflow doctor --fix: applies the module changelog's known fixes (for projects from Praxis 1.4.4 and earlier, the Prisma config of F1 and Django's CONN_MAX_AGE of F2) to files that are still as Praxis wrote them, each fix whole or not at all; creates the files today's templates write that the project never had (for example openapi/openapi.yaml in an Express backend from before it), with the dependencies they need, never over an existing file; and records fingerprints for a project that has none, so later doctor and diff runs are exact. Edited files are left alone unless force is true. Run doctor first and show the user its fixes. Returns the doctor report of the project after the fix, with fixes marked applied or skipped.",
      inputSchema: {
        ...projectInput,
        force: z.boolean().optional().describe("Also change files edited since Praxis wrote them (a patch still needs its text exactly once). Default false; ask the user first."),
        strict: z.boolean().optional().describe("Fail on warnings as well as errors."),
        ignore: z.array(z.string()).optional().describe("gitignore-style patterns for files removed on purpose."),
        architecture: z.boolean().optional().describe("Also check the code against praxis.architecture.json's rules after the fix, as doctor --fix --architecture does. Default false."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args: { project?: string; force?: boolean; strict?: boolean; ignore?: string[]; architecture?: boolean }) => {
      try {
        const report = await runDoctor({
          cwd: projectDirectory(args.project),
          fix: true,
          force: args.force ?? false,
          strict: args.strict ?? false,
          ignore: args.ignore ?? [],
          architecture: args.architecture ?? false,
        });
        return result({ ...report });
      } catch (error) {
        return lifecycleFailure(error);
      }
    },
  );

  server.registerTool(
    "verify",
    {
      title: "Verify a project the way its CI does",
      description:
        "praxiflow verify --json: checks a generated project in one run and returns { ok, steps }, the same document the CLI prints (JSON Schema: praxiflow schema --output verify). Static: dependencies, the architecture record, format, lint, type check, the architecture check (dependency-cruiser on Express), the OpenAPI contract and its test, doctor and doctor --architecture. Tests: unit, then integration against a PostgreSQL verify starts for the run (or PRAXIS_VERIFY_DATABASE_URL). Runtime, unless fast: docker compose up --wait on free ports, migrations, seed data, the health endpoints and the capability probes, then everything is torn down. In a full-stack project the frontend's own lint, type check and tests are steps too (static.frontend-lint, static.frontend-typecheck, tests.frontend), with fast as well. Every finding has file, line, rule, message and fix. ok false means a step found problems (CLI exit code 1); a missing tool such as docker returns the error document with code missing_tools (exit code 3). Run it after every change; the full run takes minutes, fast about a minute.",
      inputSchema: {
        ...projectInput,
        fast: z.boolean().optional().describe("Leave out the runtime phase (Docker Compose, health endpoints, capability probes), as --fast does. Default false."),
      },
      // It writes no project file, but runs the project's scripts and starts (then removes) Docker containers.
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args: { project?: string; fast?: boolean }) => {
      try {
        const [{ loadVerifyProject }, { runVerify }, { formatJson }, { openHistory, recordVerifyRun }] = await Promise.all([
          import("../verify/project"),
          import("../verify/runner"),
          import("../verify/format"),
          import("../view/history"),
        ]);
        const startedAt = new Date();
        const start = performance.now();
        const run = await runVerify({
          project: loadVerifyProject(projectDirectory(args.project)),
          fast: args.fast ?? false,
          praxisVersion: praxisVersion(),
        });
        await recordVerifyRun(openHistory(), run, { source: "mcp", startedAt, durationMs: performance.now() - start });
        // The CLI's --json document, field for field. A failing step is an answer, not a tool failure.
        return result(JSON.parse(formatJson(run.report)));
      } catch (error) {
        // The CLI's error document too: project_not_found or missing_tools (exit code 3).
        return failure(error);
      }
    },
  );

  server.registerTool(
    "diff",
    {
      title: "Show what changed since generation",
      description:
        "praxiflow diff: regenerates the project's praxis.config.json into a temporary folder and compares it with the project. Returns each added, modified or deleted file with line counts and, unless stat is true, a unified patch. With the project's recorded fingerprints, entries are only the project's own changes and upgrades lists files that differ only because today's templates changed (patches from the project to today's template). Lockfiles are listed by name, gitignored files and what a framework rewrites by itself are skipped, and files holding secrets (.env) are never printed. Writes nothing.",
      inputSchema: {
        ...projectInput,
        stat: z.boolean().optional().describe("Leave out the patches; names and line counts only. Default false."),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args: { project?: string; stat?: boolean }) => {
      try {
        const report = await runDiff({ cwd: projectDirectory(args.project), stat: args.stat ?? false });
        return result(diffDocument(report));
      } catch (error) {
        return lifecycleFailure(error);
      }
    },
  );

  server.registerTool(
    "upgrade",
    {
      title: "Upgrade a project to this Praxis version's foundation",
      description:
        "praxiflow upgrade: compares the project with what this Praxis version's templates write for its praxis.config.json and applies only fingerprint-exact changes (a file still as Praxis wrote it takes the new version; a file the templates now write that the project never had is added). Files the project edited, deleted or added at a template path, files of unknown origin and files the templates no longer write are listed under manual, never changed or deleted. So are the Terraform and Kubernetes files of a project with Terraform, edited or not (reason infrastructure): they may describe a running cloud, so tell the user and never copy them over without a terraform plan the user has read. praxis.config.json and the fingerprints record the new version and a decision record is appended. A project with the Praxis 1.x server layout (Express src/lib, Gin internal/httpserver) is never restructured in place: the result explains the layout change and lists the project's files under layoutChange.moves with where each goes; with out, a 2.0 project is generated from the same configuration into that new folder (no install, no git). Run with dryRun first and show the user applied and manual. Same JSON as praxiflow upgrade --json (praxiflow schema --output upgrade).",
      inputSchema: {
        ...projectInput,
        dryRun: z.boolean().optional().describe("List what would change; write nothing. Default false."),
        out: z.string().optional().describe("1.x server layout only: the new folder to generate the 2.0 project into. Relative paths resolve against the server's working directory."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args: { project?: string; dryRun?: boolean; out?: string }) => {
      try {
        const { runUpgrade } = await import("../lifecycle/upgrade");
        return result(await runUpgrade({
          cwd: projectDirectory(args.project),
          base: process.cwd(),
          dryRun: args.dryRun ?? false,
          out: args.out,
        }) as unknown as Record<string, unknown>);
      } catch (error) {
        return lifecycleFailure(error);
      }
    },
  );

  registerGeneratorTools(server, projectInput, projectDirectory);
  registerViewTool(server, projectInput, projectDirectory);
  registerClientTool(server, projectInput, projectDirectory);
  registerTemplateTools(server);
  registerFeatureTool(server);
  registerAdoptTool(server);

  server.registerTool(
    "status",
    {
      title: "The project at a glance",
      description:
        "praxiflow status (also what praxiflow alone prints inside a project): the architecture (backend, layers, features, capabilities), drift from doctor, stale agent files, the modules, capabilities and generators that can be added, an available upgrade, and next: the one command to run next with the reason. Same JSON as praxiflow status --json. Writes nothing.",
      inputSchema: { ...projectInput },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args: { project?: string }) => {
      try {
        return result(await runStatus({ cwd: projectDirectory(args.project) }));
      } catch (error) {
        return result(foundationErrorDocument(error), true);
      }
    },
  );

  server.registerTool(
    "explain",
    {
      title: "Explain a path in the project's architecture",
      description:
        "praxiflow explain: for a file or folder (it need not exist yet), its layer, the rules for it, mayImport (what it may import), importedBy (what may import it), the generator to use for new code there, and the docs to read, from praxis.architecture.json. Ask before adding or moving code. Same JSON as praxiflow explain <path> --json. Writes nothing.",
      inputSchema: {
        ...projectInput,
        path: z.string().min(1).describe("The file or folder, relative to project (or absolute), for example src/modules/users/repository.ts."),
      },
      annotations: { readOnlyHint: true, openWorldHint: false },
    },
    async (args: { project?: string; path: string }) => {
      try {
        const folder = projectDirectory(args.project);
        return result(await runExplain(args.path, { cwd: folder, base: folder }));
      } catch (error) {
        return result(foundationErrorDocument(error), true);
      }
    },
  );

  server.registerTool(
    "sync",
    {
      title: "Regenerate the agent files",
      description:
        "praxiflow sync: refreshes praxis.architecture.json's features from the feature folders, then writes AGENTS.md, ARCHITECTURE.md, CLAUDE.md, the folder notes and the enforcement config from the record. A file the user edited since Praxis wrote it is left alone (action \"skip\") unless force. Run after adding or removing a feature folder; doctor fails while an agent file is stale. Same JSON as praxiflow sync --json.",
      inputSchema: {
        ...projectInput,
        dryRun: z.boolean().optional().describe("List what would change; write nothing. Default false."),
        force: z.boolean().optional().describe("Also rewrite agent files the user edited. Default false; ask the user first."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args: { project?: string; dryRun?: boolean; force?: boolean }) => {
      try {
        return result(await runSync({ cwd: projectDirectory(args.project), dryRun: args.dryRun ?? false, force: args.force ?? false }));
      } catch (error) {
        return result(foundationErrorDocument(error), true);
      }
    },
  );

  return server;
}

/**
 * The feature generators as tools (spec 10.2, 10.5 MCP parity): the same
 * inputs as `praxiflow add resource|endpoint|function|internal|job|migration|rpc` and the same
 * result as their --json output (praxiflow schema --output add-<generator>).
 * A refusal is { ok: false, error: { code, message, exitCode } } with isError.
 */
function registerGeneratorTools(
  server: McpServer,
  projectInput: { project: z.ZodOptional<z.ZodString> },
  projectDirectory: (project: string | undefined) => string,
): void {
  const dryRun = z.boolean().optional().describe("List every file that would change; write nothing. Default false.");
  const run = async (generate: (generators: typeof import("../generators")) => Promise<unknown>) => {
    const generators = await import("../generators");
    try {
      return result(await generate(generators));
    } catch (error) {
      if (error instanceof generators.GeneratorError) return result(generators.generatorErrorDocument(error), true);
      if (error instanceof generators.GeneratorPostError) {
        return result({ ok: false, error: { code: error.code, message: error.message, exitCode: error.exitCode }, result: error.result }, true);
      }
      return lifecycleFailure(error);
    }
  };
  const annotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false };

  server.registerTool(
    "add_resource",
    {
      title: "Generate a resource (feature module)",
      description:
        "praxiflow add resource: on a Supabase project, writes a migration (public.<name> with an owner, the fields, row level security, owner policies with (select auth.uid()), grants and the updated_at trigger), a pgTAP suite (owner, stranger, anon) and regenerates types/database.ts on a throwaway local database (needs Docker). On an Express project, writes src/modules/<name>/ (index, routes, service, repository, schemas, errors, a unit test), an integration test against PostgreSQL, the Prisma model and its migration, the OpenAPI paths and schemas, the router registration, and the feature in praxis.architecture.json and the agent files. Routes: list (cursor pagination), create, get, PATCH and DELETE under /api/v1/<name>. Refuses (conflict, nothing written) when the module, model, table or path exists. The project's dependencies must be installed (it runs the project's Prisma CLI). Run with dryRun first.",
      inputSchema: {
        ...projectInput,
        name: z.string().min(1).describe("Resource (feature) name: lowercase letters, digits and underscores, usually plural (orders, order_items)."),
        fields: z
          .string()
          .optional()
          .describe("Columns as name:type,… with ? after the type for optional; types string, text, int, float, boolean, datetime, uuid, ref(<resource>). Example: title:string,price:int,ownerId:ref(users)"),
        dryRun,
      },
      annotations,
    },
    async (args: { project?: string; name: string; fields?: string; dryRun?: boolean }) =>
      run((generators) => generators.generateResource(args.name, { cwd: projectDirectory(args.project), fields: args.fields, dryRun: args.dryRun ?? false })),
  );

  server.registerTool(
    "add_endpoint",
    {
      title: "Add an endpoint to a feature module",
      description:
        "praxiflow add endpoint: adds one route to a module add_resource wrote: the handler in routes.ts, a service function, request and response schemas, the OpenAPI operation and a test. Refuses (conflict) when the route exists.",
      inputSchema: {
        ...projectInput,
        module: z.string().min(1).describe("The feature module, for example orders."),
        method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).describe("HTTP method."),
        path: z.string().min(1).describe("Path under the project's API prefix (/api/v1 by default), with parameters as {id} or :id, for example /orders/{id}/cancel."),
        dryRun,
      },
      annotations,
    },
    async (args: { project?: string; module: string; method: string; path: string; dryRun?: boolean }) =>
      run((generators) => generators.generateEndpoint(args.module, args.method, args.path, { cwd: projectDirectory(args.project), dryRun: args.dryRun ?? false })),
  );

  server.registerTool(
    "add_function",
    {
      title: "Add a function (Convex) or an Edge Function (Supabase)",
      description:
        "praxiflow add function. On Convex (feature required): auth user writes a query, mutation (default) or action in the feature's queries.ts, mutations.ts or actions.ts with its @praxis:auth marker, args and returns validators and requireUser(ctx) first; webhook, public and operator write an HTTP route in convex/http.ts that verifies its caller first. Each gets its handler function in handler.ts and a test; convex/_generated is updated as npx convex codegen would. On Supabase (no feature): writes supabase/functions/<name>/ (index.ts with the verifier for its auth mode, handler.ts, handler_test.ts, deno.json), its config.toml block with the matching verify_jwt and the reason, its secret's name in supabase/.env.example, and the feature in praxis.architecture.json and the agent files; auth user (verify_jwt true), webhook (shared secret), hook (Standard Webhooks), public (rate-limited per hashed IP) or operator (service-role bearer, dry run by default). Refuses (conflict) when the function or route exists.",
      inputSchema: {
        ...projectInput,
        feature: z.string().min(1).optional().describe("Convex: the feature folder under convex/, for example notes. Leave it out on Supabase."),
        name: z.string().min(1).describe("Function name: on Convex archive or mark-done (written camelCase); on Supabase lowercase letters, digits and underscores (orders_webhook)."),
        auth: z.enum(["user", "webhook", "hook", "public", "operator"]).describe("Who may call it: its @praxis:auth marker on Convex (hook is Supabase only); on Supabase it decides verify_jwt and the verifier."),
        kind: z.enum(["query", "mutation", "action", "http"]).optional().describe("Convex: query, mutation (default) or action for auth user; http (the default) for webhook, public and operator."),
        dryRun,
      },
      annotations,
    },
    async (args: { project?: string; feature?: string; name: string; auth: string; kind?: string; dryRun?: boolean }) =>
      run(async (generators) => {
        const cwd = projectDirectory(args.project);
        const { isSupabaseProject } = await import("../generators/supabase/project");
        if (await isSupabaseProject(cwd)) return generators.generateSupabaseFunction(args.name, { cwd, auth: args.auth, dryRun: args.dryRun ?? false });
        return generators.generateFunction(args.feature ?? "", args.name, { cwd, auth: args.auth, kind: args.kind, dryRun: args.dryRun ?? false });
      }),
  );

  server.registerTool(
    "add_internal",
    {
      title: "Add a Convex internal function to a feature",
      description:
        "praxiflow add internal (Convex): an internal mutation in the feature's internal.ts (the privileged surface actions, crons, the scheduler and npx convex run use), its handler function, and a test that it runs for the server and no client can call it. Refuses (conflict) when it exists.",
      inputSchema: {
        ...projectInput,
        feature: z.string().min(1).describe("The feature folder under convex/, for example notes."),
        name: z.string().min(1).describe("Function name, as recount (written camelCase)."),
        dryRun,
      },
      annotations,
    },
    async (args: { project?: string; feature: string; name: string; dryRun?: boolean }) =>
      run((generators) => generators.generateInternal(args.feature, args.name, { cwd: projectDirectory(args.project), dryRun: args.dryRun ?? false })),
  );

  server.registerTool(
    "add_job",
    {
      title: "Add a background job to a feature module",
      description:
        "praxiflow add job: on Express, adds a task to the module's jobs.ts, exports it, registers it with the worker (and, with schedule, the scheduler) and writes a test; needs the background-jobs capability (scheduled-jobs with schedule). On Supabase (no module; schedule required; needs scheduled-jobs), writes a migration with a pg_cron schedule calling public.job_<name>() or, with function, that Edge Function, and a pgTAP test. Without the capability the result is error code capability_missing, naming it.",
      inputSchema: {
        ...projectInput,
        module: z.string().optional().describe("Express: the feature module, for example orders. Leave it out on Supabase."),
        name: z.string().min(1).describe("Job name, as send-receipts or sendReceipts (snake_case on Supabase: purge_stale)."),
        schedule: z.string().optional().describe("Five-field cron expression, for example \"0 3 * * *\" (required on Supabase)."),
        function: z.string().optional().describe("Supabase: call this Edge Function on the schedule instead of a new RPC."),
        dryRun,
      },
      annotations,
    },
    async (args: { project?: string; module?: string; name: string; schedule?: string; function?: string; dryRun?: boolean }) =>
      run((generators) =>
        generators.generateJob(args.module ?? "", args.name, {
          cwd: projectDirectory(args.project),
          schedule: args.schedule,
          dryRun: args.dryRun ?? false,
          ...(args.function ? { function: args.function } : {}),
        })),
  );

  server.registerTool(
    "add_migration",
    {
      title: "Add an empty database migration",
      description:
        "praxiflow add migration: writes prisma/migrations/<timestamp>_<name>/migration.sql (Express) or supabase/migrations/<timestamp>_<name>.sql (Supabase) with a header, for SQL you write. Refuses (conflict) when a migration with that name exists.",
      inputSchema: {
        ...projectInput,
        name: z.string().min(1).describe("Migration name, such as add_order_status."),
        dryRun,
      },
      annotations,
    },
    async (args: { project?: string; name: string; dryRun?: boolean }) =>
      run((generators) => generators.generateMigration(args.name, { cwd: projectDirectory(args.project), dryRun: args.dryRun ?? false })),
  );

  server.registerTool(
    "add_rpc",
    {
      title: "Generate a Supabase security definer function",
      description:
        "praxiflow add rpc (Supabase): writes a migration with public.<name>(), security definer with an empty search_path, revoked from public, anon and authenticated and granted to role (authenticated checks the caller first; service_role is for Edge Functions and pg_cron), a pgTAP privilege test, and regenerates types/database.ts (needs Docker). Refuses (conflict) when the function exists.",
      inputSchema: {
        ...projectInput,
        name: z.string().min(1).describe("Function name: lowercase letters, digits and underscores (close_order)."),
        role: z.enum(["authenticated", "service_role"]).describe("The one role granted execute."),
        dryRun,
      },
      annotations,
    },
    async (args: { project?: string; name: string; role: string; dryRun?: boolean }) =>
      run((generators) => generators.generateSupabaseRpc(args.name, { cwd: projectDirectory(args.project), role: args.role, dryRun: args.dryRun ?? false })),
  );
}

/** `praxiflow view` as a tool: one dashboard per project, served in this process. */
function registerViewTool(
  server: McpServer,
  projectInput: { project: z.ZodOptional<z.ZodString> },
  projectDirectory: (project: string | undefined) => string,
): void {
  // The promise is stored before it resolves, so two calls at once start one server.
  const sessions = new Map<string, Promise<ViewSession>>();
  const close = async () => {
    const running = [...sessions.values()];
    sessions.clear();
    await Promise.allSettled(running.map(async (session) => (await session).close()));
  };
  closeDashboards.set(server, close);
  server.server.onclose = () => void close();

  server.registerTool(
    "view",
    {
      title: "Open the project dashboard",
      description:
        "praxiflow view: starts the read-only dashboard of a generated project on 127.0.0.1 and returns its URL at once; give the URL to the user to open. It keeps serving while this MCP server runs, and calling it again for the same project returns the same dashboard. The URL carries a session token: give it to the user only. The page can also open the user's other Praxis projects on this computer. Writes nothing in the project; counts and verify results are kept in the user's own state folder.",
      inputSchema: {
        ...projectInput,
        port: z.number().int().min(0).max(65535).optional().describe("Port to serve on; a free one by default. Ignored when the project's dashboard is already running."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args: { project?: string; port?: number }) => {
      try {
        const root = viewProjectRoot(projectDirectory(args.project));
        let session = sessions.get(root);
        const alreadyRunning = session !== undefined;
        if (!session) {
          session = startViewServer({ root, port: args.port, praxisVersion: praxisVersion() });
          sessions.set(root, session);
          session.catch(() => sessions.delete(root));
        }
        const { url, port } = await session;
        return result({ ok: true, url, port, project: root, alreadyRunning });
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === "EADDRINUSE") {
          return failure(Object.assign(new Error(`Port ${args.port} is in use. Choose another, or leave port out for a free one.`), { exitCode: 3, name: "EnvironmentError" }));
        }
        return failure(error);
      }
    },
  );
}

/** `praxiflow client <openapi> --out <dir>` as a tool. */
function registerClientTool(
  server: McpServer,
  projectInput: { project: z.ZodOptional<z.ZodString> },
  projectDirectory: (project: string | undefined) => string,
): void {
  server.registerTool(
    "client",
    {
      title: "Generate a typed API client",
      description:
        "praxiflow client <openapi> --out <dir>: writes a typed TypeScript client (<out>/index.ts, needing only fetch) from an OpenAPI 3.0 or 3.1 file, such as the openapi/openapi.yaml of a Praxis server backend. Reads only the local file. It never overwrites a file it did not generate unless force is true.",
      inputSchema: {
        ...projectInput,
        openapi: z.string().min(1).describe("The OpenAPI file (.json, .yaml or .yml), relative to project or absolute."),
        out: z.string().min(1).describe("Folder to write index.ts into, relative to project or absolute."),
        force: z.boolean().optional().describe("Overwrite an index.ts that praxiflow client did not write. Default false; ask the user first."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args: { project?: string; openapi: string; out: string; force?: boolean }) => {
      try {
        const { generateClient } = await import("../lifecycle/client/openapi");
        const written = await generateClient({ input: args.openapi, outDir: args.out, cwd: projectDirectory(args.project), force: args.force ?? false });
        return result({ ok: true, ...written });
      } catch (error) {
        return failure(error);
      }
    },
  );
}

/** `praxiflow adopt` as a tool. */
function registerAdoptTool(server: McpServer): void {
  server.registerTool(
    "adopt",
    {
      title: `Bring an existing ${adoptable("or")} backend onto the Praxis architecture`,
      description:
        `praxiflow adopt, for a repository Praxis did not generate. check returns whether it can be adopted, every blocker with its fix, and what Praxis would add; it writes nothing. Show the user that first. Without check it starts: it writes praxis.adoption.json and returns the steps of stage 1. Do them, commit, then call it with next: it returns findings to fix (ok false), or writes what the next stage starts from and returns its steps. Stage 1 is tests of what the API does today, and the user must confirm the list of routes; stage 2 adds Praxis's files; in stage 3 you move and split the code into modules, copying from the reference folder the steps name, and change no business logic; stage 4 hands over the records. When stage 3 or 4 passes, logic lists the conditions, calculations, queries and texts that are gone, changed or new beside the old code: show the user that whole list. When stage is null after next, the adoption is finished and the other tools work on the project. next takes minutes, needs Docker, and runs the project in a temporary copy without .env files against a PostgreSQL of its own. Nothing changes the project's code or commits. ${STACKS.map((entry) => entry.summary).join("; ")} only.`,
      inputSchema: {
        project: z.string().optional().describe("The project's folder: the repository's root, or the backend's folder in it, such as server. Defaults to the server's working directory."),
        check: z.boolean().optional().describe("Report only and write nothing."),
        next: z.boolean().optional().describe("Check the current stage and, when it passes, go to the next."),
        config: z.string().optional().describe("Start with this configuration file instead of the proposed configuration. Relative to the server's working directory."),
      },
      // It writes files that do not exist and adds packages to package.json; a check runs the project's code in a copy.
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args: { project?: string; check?: boolean; next?: boolean; config?: string }) => {
      try {
        const { runAdopt } = await import("../adopt/adopt");
        // A blocked adoption is an answer, not a tool failure.
        return result(await runAdopt(args));
      } catch (error) {
        return failure(error);
      }
    },
  );
}

/** `praxiflow feature <name>` as a tool. */
function registerFeatureTool(server: McpServer): void {
  server.registerTool(
    "feature",
    {
      title: "Get one feature for a project Praxis did not generate",
      description:
        "praxiflow feature <name>, for a project Praxis did not generate. seo and design add files to the project and never change or overwrite one: do the returned steps yourself (they name the file and give the code), and tell the user what is under skipped. Every other feature is backend reference code, not a drop-in: it needs stack and out, writes the files and a porting README.md to that separate folder, and you rewrite it in the project's own structure. In a project Praxis generated use add_module instead.",
      inputSchema: {
        feature: z.enum(FEATURES as [string, ...string[]]).describe(FEATURES.map((name) => `${name}: ${featureDescription(name)}`).join(" ")),
        framework: z.enum(FRONTEND_FRAMEWORKS_V4).optional().describe("seo only: the frontend's framework (vite: any single-page app built with Vite). Read from the project's package.json when left out."),
        stack: z.enum(FEATURE_STACKS).optional().describe("Backend features only, required: the stack to show the code in. Take the one closest to the project's."),
        project: z.string().optional().describe("The project's folder: for seo the one with the frontend's package.json, for design the repository root. Defaults to the server's working directory."),
        out: z.string().min(1).optional().describe("A new or empty folder to write to instead of the project. Required for backend features. Relative paths resolve against the server's working directory."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args: { feature: string; framework?: FrontendFrameworkV4; stack?: FeatureStack; project?: string; out?: string }) => {
      try {
        const { writeFeature } = await import("../cli/feature");
        return result(await writeFeature(args));
      } catch (error) {
        return failure(error);
      }
    },
  );
}

/** `praxiflow templates` as two tools, so no call waits while the person browses. */
function registerTemplateTools(server: McpServer): void {
  interface Pick {
    gallery: GallerySession<GalleryChoice>;
    framework?: FrontendFrameworkV4;
    language?: FrontendLanguage;
    seconds: number;
    choice?: GalleryChoice;
    ended?: boolean;
  }
  const picks = new Map<string, Pick>();
  // Galleries still open close with the connection, as the dashboards do.
  const closePrevious = closeDashboards.get(server);
  const close = async () => {
    const open = [...picks.values()];
    picks.clear();
    await Promise.allSettled([closePrevious?.(), ...open.map((pick) => pick.gallery.close())]);
  };
  closeDashboards.set(server, close);
  server.server.onclose = () => void close();

  server.registerTool(
    "choose_template",
    {
      title: "Let the person pick a landing-page template",
      description:
        "praxiflow templates, first half: starts the template gallery on 127.0.0.1, opens it in the person's browser and returns at once with url (give it to them too; it carries a session token) and id. When they have picked, call template_choice with that id. Without a terminal or a browser on this machine (a chat app), show the previews at https://praxissflow.netlify.app/preview instead.",
      inputSchema: {
        framework: z.enum(FRONTEND_FRAMEWORKS_V4).optional().describe("List the templates of this framework; a project written later uses it (next without it)."),
        language: z.enum(FRONTEND_LANGUAGES).optional().describe("The language a project written later uses. Default typescript."),
        timeout: z.number().int().min(1).max(86_400).optional().describe(`Seconds the gallery waits for a pick. Default ${TEMPLATE_WAIT_SECONDS}.`),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    },
    async (args: { framework?: FrontendFrameworkV4; language?: FrontendLanguage; timeout?: number }) => {
      try {
        await checkTemplateRequest(args);
        const seconds = args.timeout ?? TEMPLATE_WAIT_SECONDS;
        const gallery = await startGallery({ framework: args.framework, starter: true, timeoutMs: seconds * 1000 });
        const pick: Pick = { gallery, framework: args.framework, language: args.language, seconds };
        gallery.selection.then((choice) => { pick.choice = choice; }, () => { pick.ended = true; });
        const id = randomBytes(6).toString("hex");
        picks.set(id, pick);
        return result({ ok: true, id, url: gallery.url, opened: await openBrowser(gallery.url) });
      } catch (error) {
        return failure(error);
      }
    },
  );

  server.registerTool(
    "template_choice",
    {
      title: "Get the picked template",
      description:
        "praxiflow templates, second half: for the id choose_template returned, { status: \"waiting\" } while the person is still choosing (call again later), or { status: \"picked\", id } where this id is the template's id or starter. With out, also writes a frontend-only project with the pick into that new or empty folder (no install, no git) and returns files, the ones to copy into an existing frontend.",
      inputSchema: {
        id: z.string().min(1).describe("The id choose_template returned."),
        out: z.string().min(1).optional().describe("A new or empty folder to write the picked frontend into; relative paths resolve against the server's working directory."),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    },
    async (args: { id: string; out?: string }) => {
      try {
        const pick = picks.get(args.id);
        if (!pick) throw new UsageError(`No template gallery "${args.id}" is open. Call choose_template first.`);
        if (pick.choice === undefined) {
          if (pick.ended) throw new Error(`No template was picked within ${pick.seconds} seconds. Call choose_template again.`);
          return result({ ok: true, status: "waiting", url: pick.gallery.url });
        }
        const out = args.out === undefined ? undefined : path.resolve(process.cwd(), args.out);
        return result({ status: "picked", ...(await templateResult(pick.choice, pick, out)) });
      } catch (error) {
        return failure(error);
      }
    },
  );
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
  // A dashboard still listening would keep the process alive.
  await closeDashboards.get(server)?.();
}
