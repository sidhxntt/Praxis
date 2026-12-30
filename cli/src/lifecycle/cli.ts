import { statSync } from "node:fs";
import path from "node:path";
import { addModule, AddResult, runCommand } from "./add";
import { findExecutable } from "../generator/environment";
import { generateClient } from "./client/openapi";
import { formatDiffReport, runDiff } from "./diff";
import { formatDoctorReport, runDoctor } from "./doctor";
import { decorationsAllowed } from "../ui/theme";
import { displayModuleId, modulesAddableTo } from "./modules";
import { findProjectRoot, loadProject, ProjectNotFoundError } from "./project";
import { TEMPLATES_FLAGS } from "../cli/command";
import { VERIFY_FLAGS } from "../verify/cliSpec";
import { nearestValue } from "../config/suggest";
import type { GeneratorOptions } from "../generators/shared";
import { isGeneratorKind } from "../generators/types";
import { exitCodeFor } from "../cli/exitCodes";
import { ReportedError } from "../cli/output";
import { foundationErrorDocument, lifecycleErrorDocument } from "./errors";
import { formatExplainReport, runExplain } from "./explain";
import { formatStatus, runStatus } from "./status";
import { formatSyncReport, runSync } from "./sync";

/** With --json, stdout carries only the JSON result; install output goes to stderr. */
const runCommandToStderr = (command: string, args: string[], cwd: string) => runCommand(command, args, cwd, true);

export const LIFECYCLE_COMMANDS = ["add", "doctor", "diff", "upgrade", "client", "sync", "explain", "status", "view"] as const;
export type LifecycleCommand = (typeof LIFECYCLE_COMMANDS)[number];

export function isLifecycleCommand(value: string | undefined): value is LifecycleCommand {
  return (LIFECYCLE_COMMANDS as readonly string[]).includes(value ?? "");
}

/** A mistake in how the command was called; exits with code 2. */
export class LifecycleUsageError extends Error {
  readonly exitCode = 2;
  override name = "LifecycleUsageError";
}

/** Too few or too many arguments; the parsed flags say which folder the command was for. */
class ArgumentCountError extends LifecycleUsageError {
  constructor(message: string, readonly parsed: Parsed) {
    super(message);
  }
}

type FlagTable = Readonly<Record<string, { value?: string }>>;

/** The flags of a command other than create, or undefined when `name` is not one. */
function commandFlags(name: string): FlagTable | undefined {
  if (isLifecycleCommand(name)) return SPECS[name].flags;
  if (name === "verify") return VERIFY_FLAGS;
  if (name === "templates") return TEMPLATES_FLAGS;
  return ["options", "propose", "schema"].includes(name) ? { "--json": {} } : undefined;
}

/** Whether `args` is only options from `flags`, each with its value. */
function onlyFlagsOf(flags: FlagTable, args: readonly string[]): boolean {
  let index = 0;
  while (index < args.length) {
    const flag = flags[args[index].split("=", 1)[0]];
    if (!flag) return false;
    index += flag.value && !args[index].includes("=") ? 2 : 1;
  }
  return index === args.length;
}

/**
 * Moves a command written after its own options to the front, so
 * `praxiflow --json status` is `praxiflow status --json`. Left where it was,
 * the create form read the command as a project name and, without a terminal,
 * answered that the interactive builder needs one.
 */
export function commandFirst(args: readonly string[]): string[] {
  for (let index = 1; index < args.length; index += 1) {
    const flags = commandFlags(args[index]);
    if (flags && onlyFlagsOf(flags, args.slice(0, index))) {
      return [args[index], ...args.slice(0, index), ...args.slice(index + 1)];
    }
  }
  return [...args];
}

export interface LifecycleIo {
  write: (text: string) => void;
  cwd?: string;
  /** Overrides for tests. */
  praxisVersion?: string;
  templatesRoot?: string;
  runCommand?: (command: string, args: string[], cwd: string) => Promise<void>;
  findExecutable?: (name: string) => string | undefined;
  /** Overrides for the feature generators (the Prisma CLI calls, the clock). */
  generators?: Partial<GeneratorOptions>;
  /** Where a generator's refusal goes without --json; stderr by default. */
  writeError?: (text: string) => void;
  /** ANSI colour in the status view; defaults to a terminal on stdout without NO_COLOR. */
  color?: boolean;
}

export interface Spec {
  usage: string;
  /** Shown first in --help (spec 11.2): what people type most. */
  examples: string[];
  summary: string;
  flags: Record<string, { value?: string; description: string; repeat?: boolean }>;
  positionals: { min: number; max: number };
}

/** Usage, summary and flags of each lifecycle command; help and shell completion read them. */
export const SPECS: Record<LifecycleCommand, Spec> = {
  add: {
    usage: "praxiflow add <module> [--project <dir>] [--cloud <aws|azure|gcp>] [--dry-run] [--no-install] [--json]",
    examples: [
      "praxiflow add                          # the modules this project can add",
      "praxiflow add sentry --dry-run         # what adding a capability changes",
      "praxiflow add deployment.docker",
      'praxiflow add resource orders --fields "title:string,price:int"',
    ],
    summary:
      "Apply one module (for example capability.redis-cache, auth.jwt, deployment.docker or a capability such as sentry) to the project, as if it had been chosen at create time. Files you have not edited take the new foundation; edited files get the module's wiring at the @praxis: anchors. Where a file says something in the project's own words, add writes the rest and returns that change as a step with its code: status is incomplete and the exit code 1, and doctor and verify report the module until the step is done. Conflicts, missing or duplicated anchors and incompatible modules stop it before anything is written, and praxis.config.json is updated in the same step. On a project with praxis.architecture.json the feature generators write feature code instead: on Express, Django and Gin add resource <name> [--fields ...], add endpoint <module> <METHOD> <path>, add job <module> <name> [--schedule ...] and add migration <name>; on Convex add resource, add function <feature> <name> --auth <mode> [--kind <kind>], add internal <feature> <name>, add job and add migration; on Supabase add resource, add function <name> --auth <mode>, add rpc <name> --role <role>, add job <name> --schedule <cron> and add migration (each has --help); they never overwrite a file (exit code 4).",
    flags: {
      "--project": { value: "dir", description: "The project folder (default: the current folder or the nearest one above it with praxis.config.json)" },
      "--cloud": { value: "cloud", description: "Cloud for Terraform when the module implies it" },
      "--dry-run": { description: "Show what would change; write nothing" },
      "--no-install": { description: "Skip the install command afterwards" },
      "--json": { description: "Print the result as JSON" },
      "--fields": { value: "fields", description: "add resource: the columns, as name:type,... (title:string,price:int,ownerId:ref(users))" },
      "--schedule": { value: "cron", description: "add job: run the job on this cron schedule (\"0 3 * * *\")" },
      "--auth": { value: "mode", description: "add function: who may call it (Convex: user, webhook, public or operator; Supabase: user, webhook, hook, public or operator)" },
      "--kind": { value: "kind", description: "add function (Convex): query, mutation or action (user), http (webhook, public, operator)" },
      "--role": { value: "role", description: "add rpc (Supabase): authenticated or service_role" },
      "--function": { value: "name", description: "add job (Supabase): call this Edge Function on the schedule" },
    },
    positionals: { min: 1, max: 1 },
  },
  doctor: {
    usage: "praxiflow doctor [dir] [--architecture] [--json] [--strict] [--ignore <pattern>]... [--fix [--force]]",
    examples: [
      "praxiflow doctor                       # drift and known defects",
      "praxiflow doctor --architecture        # also the layer and contract rules",
      "praxiflow doctor --fix                 # apply the known fixes to unedited files",
      "praxiflow doctor --json --strict       # for CI and agents",
    ],
    summary:
      "Check the project against praxis.config.json: module files present, @praxis: anchors intact, config and code agreeing, praxisVersion against this version, and known defects from the module changelog. The fingerprints Praxis records for every file keep the check exact with any Praxis version: your edits, template changes since (upgrades) and real problems are reported apart. Without --fix it writes nothing and lists what --fix would change. --fix applies the module changelog's known fixes to files still as Praxis wrote them (projects from 1.4.4 and earlier included), creates the files today's templates write that the project never had (with the dependencies they need; an existing file is never overwritten, and --ignore keeps out files removed on purpose), and records fingerprints for a project that has none; edited files are left alone unless --force is given. --architecture also checks the code against the rules in praxis.architecture.json: nothing reads the environment outside config, every module has its public entry and a test, imports follow the layers, a module uses the database only in its data-access file, the @praxis: anchors exist, every route is in the OpenAPI contract and every operation there is served, and (as warnings) no source file sits outside the layers, and it notes likely copies of a function; each finding names the file, line, rule and fix. Exits 1 when it finds a problem, so it can run in CI.",
    flags: {
      "--project": { value: "dir", description: "The project folder (same as the dir argument)" },
      "--architecture": { description: "Also check the code against praxis.architecture.json's rules" },
      "--json": { description: "Print the report as JSON" },
      "--strict": { description: "Fail on warnings as well as errors" },
      "--ignore": { value: "pattern", repeat: true, description: "Skip files removed on purpose, this once (gitignore syntax; repeatable); exclude in praxis.config.json skips them always" },
      "--fix": { description: "Apply known fixes to unedited files, add files newer templates write, record fingerprints" },
      "--force": { description: "With --fix: also change files edited since Praxis wrote them" },
    },
    positionals: { min: 0, max: 1 },
  },
  diff: {
    usage: "praxiflow diff [dir] [--stat] [--json] [--exit-code]",
    examples: [
      "praxiflow diff                         # your changes since generation, as patches",
      "praxiflow diff --stat                  # names and line counts only",
      "praxiflow diff --exit-code             # exit 1 when anything changed",
    ],
    summary:
      "Regenerate praxis.config.json into a temporary folder and show what changed in the project relative to that foundation. With the fingerprints Praxis records, only the project's own changes are listed, whatever Praxis version runs it; files that differ only because today's templates changed are listed apart as upgrades. Files the project's .gitignore skips and what a framework rewrites by itself are left out, lockfiles are listed by name, and files holding secrets (.env) are never printed.",
    flags: {
      "--project": { value: "dir", description: "The project folder (same as the dir argument)" },
      "--stat": { description: "List changed files with line counts, without the patches" },
      "--json": { description: "Print the result as JSON" },
      "--exit-code": { description: "Exit 1 when there are changes" },
    },
    positionals: { min: 0, max: 1 },
  },
  upgrade: {
    usage: "praxiflow upgrade [--project <dir>] [--dry-run] [--out <dir>] [--json]",
    examples: [
      "praxiflow upgrade --dry-run            # what this version would change",
      "praxiflow upgrade                      # apply the safe changes, list the rest",
      "praxiflow upgrade --out ../shop-2      # a 1.x layout: a 2.0 project next to it",
    ],
    summary:
      "Move the project onto this Praxis version's foundation. It compares the project with what today's templates write for its praxis.config.json and applies only fingerprint-exact changes: a file still as Praxis wrote it takes the new version, and a file the templates now write that the project never had is added. Everything else (files you edited, deleted or added where the templates now write one, files of unknown origin, files the templates no longer write) is listed for you to review, never changed or deleted. praxis.config.json and the fingerprints record the new version, and a decision record is appended to docs/decisions/. On a project with the Praxis 1.x server layout (Express src/lib/, Gin internal/httpserver/), which 2.0 does not restructure in place, it explains the layout change and lists your files with where each goes; with --out it generates a 2.0 project from the same configuration into a new folder (no install, no git init) and changes nothing in the old one.",
    flags: {
      "--project": { value: "dir", description: "The project folder (default: the current folder or the nearest one above it with praxis.config.json)" },
      "--dry-run": { description: "List what would change; write nothing" },
      "--out": { value: "dir", description: "1.x layout: generate the 2.0 project into this new folder" },
      "--json": { description: "Print the result as JSON (praxiflow schema --output upgrade)" },
    },
    positionals: { min: 0, max: 0 },
  },
  client: {
    usage: "praxiflow client <openapi.json|openapi.yaml> --out <dir> [--force]",
    examples: [
      "praxiflow client backend/openapi/openapi.yaml --out frontend/lib/api",
      "praxiflow client openapi.json --out src/api --force",
    ],
    summary:
      "Generate a typed TypeScript client (index.ts) from an OpenAPI 3.0 or 3.1 description, such as the openapi/openapi.yaml every Praxis server backend (Express, Django or Gin) ships. Reads only the local file; the client needs nothing but fetch.",
    flags: {
      "--out": { value: "dir", description: "Folder to write index.ts to (required)" },
      "--force": { description: "Overwrite an index.ts that praxiflow did not generate" },
    },
    positionals: { min: 1, max: 1 },
  },
  sync: {
    usage: "praxiflow sync [--project <dir>] [--dry-run] [--force] [--json]",
    examples: [
      "praxiflow sync --dry-run               # what would change",
      "praxiflow sync                         # after adding or removing a feature folder",
    ],
    summary:
      "Regenerate the agent files from praxis.architecture.json and the code: the record's features from the feature folders (src/modules/<feature>), then AGENTS.md, ARCHITECTURE.md, CLAUDE.md, the folder notes and the enforcement config (.dependency-cruiser.cjs) from the record. Safe to run any time: a file you edited since Praxis wrote it is left alone unless --force (the recorded fingerprints tell the two apart), and the files it writes get new fingerprints, so doctor and diff stay exact. praxiflow doctor fails while an agent file is stale.",
    flags: {
      "--project": { value: "dir", description: "The project folder (default: the current folder or the nearest one above it with praxis.config.json)" },
      "--dry-run": { description: "List what would change; write nothing" },
      "--force": { description: "Also rewrite agent files edited since Praxis wrote them" },
      "--json": { description: "Print the result as JSON (praxiflow schema --output sync)" },
    },
    positionals: { min: 0, max: 0 },
  },
  explain: {
    usage: "praxiflow explain <path> [--project <dir>] [--json]",
    examples: [
      "praxiflow explain src/modules/orders/repository.ts",
      "praxiflow explain src/platform --json",
    ],
    summary:
      "Say what a file or folder is in this project's architecture: its layer, the rules for it, what it may import, what may import it, the generator to use for new code there and the docs to read. Read from praxis.architecture.json; the path need not exist yet, so it also answers \"where would this go?\". A relative path is taken from the current folder.",
    flags: {
      "--project": { value: "dir", description: "The project folder (default: the one containing the path's folder)" },
      "--json": { description: "Print the explanation as JSON (praxiflow schema --output explain)" },
    },
    positionals: { min: 1, max: 1 },
  },
  status: {
    usage: "praxiflow status [--project <dir>] [--json]",
    examples: [
      "praxiflow                              # inside a project, the same view",
      "praxiflow status --json",
    ],
    summary:
      "The project at a glance, as praxiflow alone prints it inside a project: the architecture, drift (doctor), stale agent files, the modules, capabilities and generators that can be added, an available upgrade and the command to run next. Reads only; exits 0 whatever it finds (doctor is the check that fails).",
    flags: {
      "--project": { value: "dir", description: "The project folder (default: the current folder or the nearest one above it with praxis.config.json)" },
      "--json": { description: "Print the status as JSON (praxiflow schema --output status)" },
    },
    positionals: { min: 0, max: 0 },
  },
  view: {
    usage: "praxiflow view [--project <dir>] [--port <port>] [--no-open]",
    examples: [
      "praxiflow view                         # open the dashboard in the browser",
      "praxiflow view --no-open --port 4800   # print the link only",
    ],
    summary:
      "A read-only dashboard of the project in the browser, for people (agents use the --json commands): the architecture map from praxis.architecture.json with doctor --architecture's findings, the doctor checklist from the fingerprints, the OpenAPI routes, and the environment variables each module needs, marked when .env does not set them (names only, never values). Its one action runs praxiflow verify --fast and streams each step. It serves on 127.0.0.1 only, behind a per-session token in the printed link, writes nothing in the project and stops on Ctrl-C.",
    flags: {
      "--project": { value: "dir", description: "The project folder (default: the current folder or the nearest one above it with praxis.config.json)" },
      "--port": { value: "port", description: "Serve on this port (default: a free one)" },
      "--no-open": { description: "Print the link without opening a browser" },
    },
    positionals: { min: 0, max: 0 },
  },
};

export function formatLifecycleHelp(command: LifecycleCommand): string {
  const spec = SPECS[command];
  const flags = Object.entries(spec.flags).map(([name, flag]) =>
    `  ${`${name}${flag.value ? ` <${flag.value}>` : ""}`.padEnd(24)}${wrapText(flag.description, 54).split("\n").join(`\n${" ".repeat(26)}`)}`);
  return [
    "Examples:",
    ...spec.examples.map((example) => `  ${example}`),
    "",
    "Usage:",
    `  ${spec.usage}`,
    "",
    wrapText(spec.summary, 78),
    "",
    "Options:",
    ...flags,
    `  ${"-h, --help".padEnd(24)}Show this help`,
  ].join("\n");
}

function wrapText(text: string, width: number): string {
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

interface Parsed {
  positionals: string[];
  flags: Record<string, string | boolean | string[]>;
  help: boolean;
}

export function parseLifecycleArgs(command: LifecycleCommand, args: string[]): Parsed {
  const spec = SPECS[command];
  const parsed: Parsed = { positionals: [], flags: {}, help: false };
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === "-h" || argument === "--help") {
      parsed.help = true;
      continue;
    }
    if (argument === "--") {
      parsed.positionals.push(...args.slice(index + 1));
      break;
    }
    if (!argument.startsWith("-") || argument === "-") {
      parsed.positionals.push(argument);
      continue;
    }
    const equals = argument.indexOf("=");
    const name = equals > 0 ? argument.slice(0, equals) : argument;
    const flag = spec.flags[name];
    if (!flag) {
      const nearest = name.startsWith("--") ? nearestValue(name, Object.keys(spec.flags)) : undefined;
      const hint = nearest ? ` Did you mean "${nearest}"?` : "";
      throw new LifecycleUsageError(`Unknown option "${name}" for praxiflow ${command}.${hint} Run "praxiflow ${command} --help".`);
    }
    if (!flag.value) {
      if (equals > 0) throw new LifecycleUsageError(`${name} does not take a value`);
      parsed.flags[name] = true;
      continue;
    }
    let value = equals > 0 ? argument.slice(equals + 1) : args[index + 1];
    if (equals < 0) {
      if (value === undefined || value.startsWith("-")) throw new LifecycleUsageError(`${name} needs a ${flag.value}`);
      index += 1;
    }
    value = value ?? "";
    if (!value) throw new LifecycleUsageError(`${name} needs a ${flag.value}`);
    if (flag.repeat) parsed.flags[name] = [...((parsed.flags[name] as string[] | undefined) ?? []), value];
    else parsed.flags[name] = value;
  }
  if (parsed.help) return parsed;
  // A bare `praxiflow add` lists what the project can add instead of failing.
  if (command === "add" && parsed.positionals.length === 0) return parsed;
  // The feature generators check their own arguments.
  if (command === "add" && isGeneratorKind(parsed.positionals[0])) return parsed;
  if (parsed.positionals.length < spec.positionals.min || parsed.positionals.length > spec.positionals.max) {
    throw new ArgumentCountError(`Usage: ${spec.usage}`, parsed);
  }
  return parsed;
}

/** Runs a lifecycle command and returns its exit code. Errors with an exitCode are thrown to the caller. */
export async function runLifecycleCommand(
  command: LifecycleCommand,
  args: string[],
  io: LifecycleIo,
): Promise<number> {
  let parsed: Parsed;
  try {
    parsed = parseLifecycleArgs(command, args);
  } catch (caught) {
    const error = outsideProject(command, caught, io) ?? caught;
    // With --json, a usage mistake is one JSON document too (exit code 2).
    if (!args.includes("--json") || command === "client") throw error;
    io.write(JSON.stringify(lifecycleErrorDocument(error), null, 2));
    throw new ReportedError(exitCodeFor(error));
  }
  const generator = command === "add" && isGeneratorKind(parsed.positionals[0]) ? parsed.positionals[0] : undefined;
  if (parsed.help) {
    io.write(generator ? (await import("../generators/cli")).formatGeneratorHelp(generator) : formatLifecycleHelp(command));
    return 0;
  }
  if (generator) {
    const { runGeneratorCommand } = await import("../generators/cli");
    return runGeneratorCommand(generator, parsed.positionals.slice(1), parsed.flags, {
      write: io.write,
      writeError: io.writeError,
      cwd: io.cwd,
      options: io.generators,
    });
  }
  const flag = (name: string) => parsed.flags[name];
  const json = flag("--json") === true;
  if (command === "view") {
    const { runViewCommand } = await import("../view/command");
    return runViewCommand(
      { project: flag("--project") as string | undefined, port: flag("--port") as string | undefined, open: flag("--no-open") !== true },
      { write: io.write, cwd: io.cwd, praxisVersion: io.praxisVersion, templatesRoot: io.templatesRoot },
    );
  }
  if (command === "sync" || command === "explain" || command === "status") {
    const projectFolder = flag("--project") as string | undefined;
    return runAgentFoundationCommand(command, parsed, io, projectFolder ? path.resolve(io.cwd ?? process.cwd(), projectFolder) : undefined);
  }
  try {
    return await runProjectCommand(command, parsed, io);
  } catch (error) {
    // With --json every outcome, a failure included, is one JSON document: the one the MCP tool returns.
    if (!json || command === "client" || error instanceof ReportedError) throw error;
    io.write(JSON.stringify(lifecycleErrorDocument(error), null, 2));
    throw new ReportedError(exitCodeFor(error));
  }
}

/** `praxiflow explain` alone, outside a project: the folder is the first thing to fix, not the missing path. */
function outsideProject(command: LifecycleCommand, error: unknown, io: LifecycleIo): ProjectNotFoundError | undefined {
  if (command === "client" || !(error instanceof ArgumentCountError)) return undefined;
  const start = path.resolve(io.cwd ?? process.cwd(), (error.parsed.flags["--project"] as string | undefined) ?? ".");
  return findProjectRoot(start) ? undefined : new ProjectNotFoundError(start);
}

/** add, doctor, diff, upgrade and client. */
async function runProjectCommand(command: Exclude<LifecycleCommand, "sync" | "explain" | "status" | "view">, parsed: Parsed, io: LifecycleIo): Promise<number> {
  const flag = (name: string) => parsed.flags[name];
  const json = flag("--json") === true;
  const takesDir = command === "doctor" || command === "diff";
  if (takesDir && parsed.positionals[0] && flag("--project")) {
    throw new LifecycleUsageError("Pass the project folder once: as the dir argument or with --project.");
  }
  const projectDir = (flag("--project") as string | undefined) ?? (takesDir ? parsed.positionals[0] : undefined);
  const cwd = projectDir ? path.resolve(io.cwd ?? process.cwd(), projectDir) : io.cwd;
  const common = { praxisVersion: io.praxisVersion, templatesRoot: io.templatesRoot };

  if (command === "add" && parsed.positionals.length === 0) {
    io.write(await formatAddableModules(cwd ?? process.cwd(), json));
    return 0;
  }
  if (command === "add") {
    const owners: Record<string, string> = { "--fields": "praxiflow add resource", "--schedule": "praxiflow add job", "--auth": "praxiflow add function", "--kind": "praxiflow add function", "--role": "praxiflow add rpc", "--function": "praxiflow add job" };
    for (const name of Object.keys(owners)) {
      if (flag(name) !== undefined) {
        throw new LifecycleUsageError(`${name} belongs to the feature generators (${owners[name]}), not to adding a module.`);
      }
    }
    const result = await addModule(parsed.positionals[0], {
      ...common,
      cwd,
      cloud: flag("--cloud") as string | undefined,
      dryRun: flag("--dry-run") === true,
      install: flag("--no-install") !== true,
      runCommand: io.runCommand ?? (json ? runCommandToStderr : undefined),
      findExecutable: io.findExecutable ?? (json && !io.runCommand ? (name: string) => findExecutable(name) : undefined),
    });
    io.write(json
      ? JSON.stringify(addResultDocument(result, flag("--no-install") !== true), null, 2)
      : formatAddResult(result, flag("--no-install") === true));
    return result.status === "incomplete" ? 1 : 0;
  }
  if (command === "doctor") {
    if (flag("--force") === true && flag("--fix") !== true) {
      throw new LifecycleUsageError("--force only works with --fix: praxiflow doctor --fix --force.");
    }
    const report = await runDoctor({
      ...common,
      cwd,
      strict: flag("--strict") === true,
      ignore: (flag("--ignore") as string[] | undefined) ?? [],
      fix: flag("--fix") === true,
      force: flag("--force") === true,
      architecture: flag("--architecture") === true,
    });
    io.write(json ? JSON.stringify(report, null, 2) : formatDoctorReport(report, { color: io.color ?? decorationsAllowed() }));
    return report.ok ? 0 : 1;
  }
  if (command === "diff") {
    const stat = flag("--stat") === true;
    const report = await runDiff({ ...common, cwd, stat });
    io.write(json ? JSON.stringify(diffDocument(report), null, 2) : formatDiffReport(report, { stat }));
    return flag("--exit-code") === true && report.entries.length > 0 ? 1 : 0;
  }
  if (command === "upgrade") {
    const { runUpgrade, formatUpgradeReport } = await import("./upgrade");
    const here = io.cwd ?? process.cwd();
    const report = await runUpgrade({
      ...common,
      cwd: cwd ?? here,
      base: here,
      dryRun: flag("--dry-run") === true,
      out: flag("--out") as string | undefined,
    });
    io.write(json ? JSON.stringify(report, null, 2) : formatUpgradeReport(report, { base: here }));
    return 0;
  }
  const out = flag("--out");
  if (typeof out !== "string") throw new LifecycleUsageError(`praxiflow client needs --out <dir>.\nUsage: ${SPECS.client.usage}`);
  const result = await generateClient({ input: parsed.positionals[0], outDir: out, cwd: io.cwd, force: flag("--force") === true });
  io.write(
    `Wrote ${result.file}: ${result.operations.length} operation${result.operations.length === 1 ? "" : "s"}` +
      `${result.schemas.length ? ` and ${result.schemas.length} schema type${result.schemas.length === 1 ? "" : "s"}` : ""}.\n` +
      `Use it with: import { createClient } from "<that folder>"; const api = createClient({ baseUrl: ${JSON.stringify(result.baseUrl ?? "http://localhost:8080")} });`,
  );
  return 0;
}

/**
 * sync, explain and status: with --json every outcome, a failure included, is
 * one JSON document (the one the MCP tools return), and the exit code follows
 * spec 11.5.
 */
async function runAgentFoundationCommand(
  command: "sync" | "explain" | "status",
  parsed: Parsed,
  io: LifecycleIo,
  projectDir: string | undefined,
): Promise<number> {
  const json = parsed.flags["--json"] === true;
  const here = io.cwd ?? process.cwd();
  try {
    if (command === "sync") {
      const report = await runSync({
        cwd: projectDir ?? here,
        dryRun: parsed.flags["--dry-run"] === true,
        force: parsed.flags["--force"] === true,
        praxisVersion: io.praxisVersion,
      });
      io.write(json ? JSON.stringify(report, null, 2) : formatSyncReport(report));
      return 0;
    }
    if (command === "explain") {
      const target = parsed.positionals[0];
      // Without --project, the project is the one that contains the path.
      const report = await runExplain(target, {
        cwd: projectDir ?? nearestExistingFolder(path.resolve(here, target)),
        base: here,
      });
      io.write(json ? JSON.stringify(report, null, 2) : formatExplainReport(report));
      return 0;
    }
    const report = await runStatus({ cwd: projectDir ?? here, praxisVersion: io.praxisVersion, templatesRoot: io.templatesRoot });
    if (json) {
      io.write(JSON.stringify(report, null, 2));
    } else {
      const { useColor } = await import("../verify/format");
      const location = path.relative(here, report.project.root) || ".";
      io.write(formatStatus(report, { color: io.color ?? useColor(), location }));
    }
    return 0;
  } catch (error) {
    if (!json) throw error;
    io.write(JSON.stringify(foundationErrorDocument(error), null, 2));
    throw new ReportedError(exitCodeFor(error));
  }
}

/** The path itself when it is a folder, else its nearest existing parent folder. */
function nearestExistingFolder(target: string): string {
  let current = target;
  for (;;) {
    try {
      if (statSync(current).isDirectory()) return current;
    } catch {
      // Not there (yet): try its parent.
    }
    const parent = path.dirname(current);
    if (parent === current) return current;
    current = parent;
  }
}

/** What `praxiflow add` with no module prints: the modules this project can still add. */
export async function formatAddableModules(cwd: string, json: boolean): Promise<string> {
  const project = await loadProject(cwd);
  const modules = modulesAddableTo(project.config).map((module) => ({ ...module, id: displayModuleId(module.id) }));
  if (json) return JSON.stringify({ project: project.root, addable: modules }, null, 2);
  if (modules.length === 0) return `Nothing left to add to ${project.root}: every module that fits is already part of it.`;
  const lines = [`Modules you can add to ${path.relative(process.cwd(), project.root) || "this project"}:`];
  for (const module of modules) lines.push(`  ${module.id}${module.needsCloud ? "  (needs --cloud aws|azure|gcp)" : ""}`);
  lines.push("", `Add one with: praxiflow add ${modules[0].id}`, "Preview first with --dry-run.");
  return lines.join("\n");
}

export function formatAddResult(result: AddResult, skippedInstall: boolean): string {
  const lines: string[] = [];
  if (result.status === "already-present") {
    lines.push(...result.notes);
    return lines.join("\n");
  }
  const verb = result.status === "dry-run" ? "Would add" : "Added";
  const shown = displayModuleId(result.module);
  const implied = [...new Set(result.addedModules.map(displayModuleId))].filter((module) => module !== shown);
  lines.push(`${verb} ${shown} to ${result.root}${implied.length ? ` (with ${implied.join(", ")})` : ""}.`);
  const symbol = { create: "+", update: "~", delete: "-" } as const;
  for (const change of result.changes) {
    const how = change.method === "anchors" ? " (edited file: wired in at the @praxis: anchors)" : "";
    lines.push(`  ${symbol[change.action]} ${change.path}${how}`);
  }
  for (const note of result.notes) lines.push(`Note: ${note}`);
  if (result.steps.length > 0) {
    lines.push("", result.status === "dry-run" ? "Left for you to do afterwards, in files this project has written in its own words:" : "To do by hand, in files this project has written in its own words:");
    for (const [index, step] of result.steps.entries()) {
      lines.push("", `${index + 1}. ${step.file}`, ...step.do.split("\n").map((line) => `   ${line}`), "", ...step.code.split("\n").map((line) => `   | ${line}`.trimEnd()));
    }
    lines.push("");
  }
  if (result.status === "dry-run") {
    lines.push("Nothing was written (--dry-run).");
    return lines.join("\n");
  }
  if (result.status === "incomplete") lines.push("", `${shown} is not complete until the steps above are done.`);
  const steps: string[] = [];
  if (skippedInstall && result.install) steps.push(`Install the new dependencies: ${result.install}`);
  for (const { file, keys } of result.environment) {
    const env = file.replace(/\.example$/, "");
    steps.push(`Set ${keys.join(", ")} in ${env} (see ${file}).`);
  }
  steps.push("Check the project: praxiflow doctor");
  lines.push("", "Next steps:", ...steps.map((step) => `  - ${step}`));
  return lines.join("\n");
}

/** What praxiflow add --json prints and the MCP tool add_module returns. */
export function addResultDocument(result: AddResult, installed: boolean): Record<string, unknown> {
  const nextSteps = [
    ...(result.steps.length > 0 ? [`Do the ${result.steps.length === 1 ? "step" : `${result.steps.length} steps`} under steps: the module is not complete until then.`] : []),
    ...((result.status === "added" || result.status === "incomplete") && !installed && result.install ? [`Install the new dependencies: ${result.install}`] : []),
    ...result.environment.map(({ file, keys }) => `Set ${keys.join(", ")} in ${file.replace(/\.example$/, "")} (see ${file}).`),
    ...(result.status === "added" || result.status === "incomplete" ? ["Check the project: praxiflow doctor"] : []),
  ];
  return { ok: result.status !== "incomplete", ...result, nextSteps };
}

/** What praxiflow diff --json prints and the MCP tool diff returns. */
export function diffDocument(report: Awaited<ReturnType<typeof runDiff>>): Record<string, unknown> {
  return { ok: true, changed: report.entries.length > 0, ...report };
}
