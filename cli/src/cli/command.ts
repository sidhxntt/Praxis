import { AnswerFlags, hasAnswers, InvalidFlagValueError, parseAnswer } from "./answers";
import { AnswerKey, FEATURE_STACKS, FeatureStack, QUESTIONS } from "./catalog";
import { editDistance, nearestValue, unsupportedValue } from "../config/suggest";
import { UsageError } from "./terminal";
import { parseVerifyArgs, VerifyCommand } from "../verify/cliSpec";
import type { HelpTopic } from "./help";
import { adoptable } from "../adopt/registry";
import type { FrontendFrameworkV4, FrontendLanguage } from "../config/v4";

/**
 * quick: recommended defaults. custom: the interactive builder. config: a
 * configuration file. flags: answer flags (--type, --framework, ...) with
 * defaults for the rest, no prompts.
 */
export type CreateMode = "quick" | "custom" | "config" | "flags";

export interface CreateCommand {
  kind: "create";
  projectName?: string;
  mode: CreateMode;
  configPath?: string;
  /** False with --no-install. A per-run choice; never saved to the config. */
  installDependencies: boolean;
  /** False with --no-git. A per-run choice; never saved to the config. */
  initializeGit: boolean;
  /** --out: the folder to write the project to, instead of ./<name>. */
  outDir?: string;
  /** Answer flags; present only when at least one was given. */
  answers?: AnswerFlags;
  /** --json: print one JSON document (result or error) on stdout. */
  json?: boolean;
  /** --dry-run: resolve and report what would be written, write nothing. */
  dryRun?: boolean;
  /** One line per deprecated 1.x flag or value used (--type pro, --stack python-django, ...). */
  notices?: string[];
}

/** The JSON Schemas praxiflow schema prints: --output <name>; config without it. */
export const SCHEMA_OUTPUTS = [
  "config",
  "create",
  "options",
  "propose",
  "add",
  "doctor",
  "diff",
  "upgrade",
  "verify",
  "add-resource",
  "add-endpoint",
  "add-function",
  "add-internal",
  "add-job",
  "add-migration",
  "add-rpc",
  "sync",
  "explain",
  "status",
  "templates",
  "feature",
  "adopt",
] as const;
export type SchemaOutput = (typeof SCHEMA_OUTPUTS)[number];

/** Shells praxiflow completion writes a script for. */
export const COMPLETION_SHELLS = ["bash", "zsh", "fish"] as const;
export type CompletionShell = (typeof COMPLETION_SHELLS)[number];

export type ParsedCommand =
  | { kind: "help"; topic?: HelpTopic }
  | { kind: "version" }
  | { kind: "schema"; output?: Exclude<SchemaOutput, "config"> }
  | { kind: "mcp" }
  | { kind: "options"; json: boolean }
  | { kind: "propose"; description: string; name?: string; json: boolean }
  | { kind: "completion"; shell?: CompletionShell; help: boolean }
  | TemplatesCommand
  | FeatureCommand
  | AdoptCommand
  | VerifyCommand
  | CreateCommand;

export interface TemplatesCommand {
  kind: "templates";
  framework?: FrontendFrameworkV4;
  language?: FrontendLanguage;
  /** --out: write a frontend-only project with the picked template into this empty folder. */
  outDir?: string;
  timeoutSeconds: number;
  json: boolean;
}

export const TEMPLATE_WAIT_SECONDS = 600;

/** The options of praxiflow templates: its parser, help and completion read these. */
export const TEMPLATES_FLAGS: Readonly<Record<string, { value?: string; description: string }>> = {
  "--framework": { value: "name", description: "List the templates of one framework: next, vite, vue, astro or angular (--out writes next without it)" },
  "--out": { value: "dir", description: "Write a frontend-only project with the pick into this empty folder (no install, no git)" },
  "--language": { value: "language", description: "The language --out writes: typescript (default) or javascript" },
  "--timeout": { value: "seconds", description: `How long to wait for the pick (default ${TEMPLATE_WAIT_SECONDS})` },
  "--json": { description: "One JSON document; the gallery address goes to stderr" },
};

export interface FeatureCommand {
  kind: "feature";
  feature: string;
  framework?: FrontendFrameworkV4;
  stack?: FeatureStack;
  project?: string;
  outDir?: string;
  json: boolean;
}

/** The options of praxiflow feature: its parser, help and completion read these. */
export const FEATURE_FLAGS: Readonly<Record<string, { value?: string; description: string }>> = {
  "--framework": { value: "name", description: "seo: next, vite, vue, astro or angular (read from package.json without it)" },
  "--stack": { value: "name", description: "Backend features, required: express, django, gin, convex or supabase" },
  "--project": { value: "dir", description: "The project's folder (default: the current one)" },
  "--out": { value: "dir", description: "Write to this new or empty folder instead of the project; required for backend features" },
  "--json": { description: "One JSON document (praxiflow schema --output feature)" },
};

export interface AdoptCommand {
  kind: "adopt";
  check: boolean;
  next: boolean;
  configPath?: string;
  project?: string;
  json: boolean;
}

/** The options of praxiflow adopt: its parser, help and completion read these. */
export const ADOPT_FLAGS: Readonly<Record<string, { value?: string; description: string }>> = {
  "--check": { description: "Report whether the repository can be adopted and what would change; write nothing" },
  "--next": { description: "Check the current stage and, when it passes, go to the next" },
  "--config": { value: "file", description: "Start with this configuration instead of the proposed one" },
  "--project": { value: "dir", description: "The project's folder: the repository's root, or the backend's folder in it, such as server (default: the current one)" },
  "--json": { description: "One JSON document (praxiflow schema --output adopt)" },
};

/**
 * One entry per option. Adding a flag means adding a row here; help text is
 * generated from the same rows.
 */
interface OptionSpec {
  names: readonly string[];
  /** Value placeholder for help text; options without one are switches. */
  value?: string;
  description: string;
  /** Help section. */
  group: "mode" | "answer" | "output" | "run" | "info";
  apply(state: ParseState, value: string | undefined): void;
}

interface ParseState {
  help: boolean;
  version: boolean;
  mode?: Exclude<CreateMode, "flags">;
  configPath?: string;
  installDependencies: boolean;
  initializeGit: boolean;
  outDir?: string;
  answers: AnswerFlags;
  json: boolean;
  dryRun: boolean;
  name?: string;
  notices: string[];
}

function chooseMode(state: ParseState, candidate: Exclude<CreateMode, "flags">): void {
  if (state.mode && state.mode !== candidate) {
    throw new UsageError('Choose only one of "--custom", "--quick", or "--config".');
  }
  state.mode = candidate;
}

function answerOption(key: AnswerKey, names: string[], value: string): OptionSpec {
  const question = QUESTIONS.find((item) => item.key === key)!;
  const shown = question.values.filter((item) => !item.deprecated).map((item) => item.value);
  const list = shown.length > 8 ? `${shown.slice(0, 3).join("|")}|... (see praxiflow options)` : shown.join("|");
  return {
    names,
    value,
    group: "answer",
    description: question.deprecated
      ? `Deprecated: ${question.deprecated}`
      : `${question.question}: ${list}${question.multiple ? ", comma-separated" : ""}`,
    apply(state, raw) {
      const parsed = parseAnswer(key, raw!, state.notices);
      if (question.multiple) {
        // Repeating a list flag adds to it: --deploy docker --deploy vercel.
        const previous = (state.answers[key] as string[] | undefined) ?? [];
        (state.answers as Record<string, unknown>)[key] = [...previous, ...(parsed as string[])];
      } else {
        (state.answers as Record<string, unknown>)[key] = parsed;
      }
    },
  };
}

export const OPTIONS: readonly OptionSpec[] = [
  {
    names: ["--custom"],
    group: "mode",
    description: "Use the interactive builder (default)",
    apply: (state) => chooseMode(state, "custom"),
  },
  {
    names: ["--quick"],
    group: "mode",
    description: "Use recommended defaults (answer flags may override them)",
    apply: (state) => chooseMode(state, "quick"),
  },
  {
    names: ["--config"],
    value: "file",
    group: "mode",
    description: "Load configuration from a file or team preset (also --config=<file>)",
    apply: (state, value) => {
      chooseMode(state, "config");
      state.configPath = value;
    },
  },
  answerOption("type", ["--type"], "type"),
  answerOption("architecture", ["--architecture"], "kind"),
  answerOption("stack", ["--stack"], "stack"),
  answerOption("platform", ["--platform"], "name"),
  answerOption("language", ["--language"], "language"),
  answerOption("framework", ["--framework"], "name"),
  answerOption("styling", ["--styling"], "name"),
  answerOption("ui", ["--ui"], "style"),
  answerOption("backend", ["--backend"], "name"),
  answerOption("database", ["--database"], "name"),
  answerOption("auth", ["--auth"], "provider"),
  answerOption("authOptions", ["--auth-options"], "list"),
  answerOption("cache", ["--cache"], "provider"),
  answerOption("capabilities", ["--capabilities"], "list"),
  answerOption("infrastructure", ["--infrastructure"], "level"),
  answerOption("cloud", ["--cloud"], "provider"),
  answerOption("environments", ["--environments"], "list"),
  answerOption("deploy", ["--deploy"], "targets"),
  answerOption("packageManager", ["--package-manager", "--pm"], "name"),
  {
    names: ["--out"],
    value: "dir",
    group: "run",
    description: "Write the project to this folder instead of ./<name>",
    apply: (state, value) => {
      state.outDir = value;
    },
  },
  {
    names: ["--no-install"],
    group: "run",
    description: "Skip dependency installation",
    apply: (state) => {
      state.installDependencies = false;
    },
  },
  {
    names: ["--no-git"],
    group: "run",
    description: "Skip git init",
    apply: (state) => {
      state.initializeGit = false;
    },
  },
  {
    names: ["--dry-run"],
    group: "output",
    description: "Resolve and report what would be written; write nothing",
    apply: (state) => {
      state.dryRun = true;
    },
  },
  {
    names: ["--json"],
    group: "output",
    description: "Print one JSON document: the result, or the error with valid values",
    apply: (state) => {
      state.json = true;
    },
  },
  {
    names: ["--name"],
    value: "name",
    group: "run",
    description: "Project name for praxiflow propose (create takes it as the first argument)",
    apply: (state, value) => {
      state.name = value;
    },
  },
  {
    names: ["-v", "--version"],
    group: "info",
    description: "Print the Praxis version",
    apply: (state) => {
      state.version = true;
    },
  },
  {
    names: ["-h", "--help"],
    group: "info",
    description: "Show this help",
    apply: (state) => {
      state.help = true;
    },
  },
];

function findOption(name: string): OptionSpec | undefined {
  return OPTIONS.find((option) => option.names.includes(name));
}

const SUBCOMMANDS = ["schema", "mcp", "options", "propose"] as const;

/** The options each of SUBCOMMANDS accepts (parseSubcommand and parseSchemaArgs enforce them). */
export const SUBCOMMAND_FLAGS: Readonly<Record<(typeof SUBCOMMANDS)[number], readonly string[]>> = {
  schema: ["--output", "--json"],
  mcp: [],
  options: ["--json"],
  propose: ["--name", "--json"],
};

/** Every command name, for "did you mean" when a project name looks like a mistyped one. */
export const COMMAND_NAMES = [
  "create", "help", ...SUBCOMMANDS, "add", "doctor", "diff", "upgrade", "client", "verify", "completion", "sync", "explain", "status", "view",
  "templates", "feature", "adopt",
] as const;
export type CommandName = (typeof COMMAND_NAMES)[number];

/** One line per command, for shell completion. */
export const COMMAND_SUMMARIES: Readonly<Record<CommandName, string>> = {
  create: "Create a project (same as praxiflow <name>)",
  help: "Show help",
  schema: "Print a JSON Schema (praxis.config.json, or --output verify|add-<generator>)",
  mcp: "Start the MCP server on stdio, for AI agents",
  options: "List every builder question, value and rule",
  propose: "Propose a configuration for a description",
  add: "Add a module to the project",
  doctor: "Check the project against praxis.config.json",
  diff: "Show changes since generation",
  upgrade: "Move the project onto this Praxis version's foundation",
  client: "Generate a typed TypeScript API client",
  verify: "Check the project: static checks, tests and runtime",
  completion: "Print a shell completion script (bash, zsh or fish)",
  sync: "Regenerate the agent files from praxis.architecture.json and the code",
  explain: "Explain a path: its layer, rules, imports and generator",
  status: "The project at a glance and the command to run next",
  view: "Open a read-only dashboard of the project in the browser",
  templates: "Pick a landing-page template in the browser",
  feature: "Get one Praxis feature for a project Praxis did not generate",
  adopt: `Bring an existing ${adoptable("or")} backend onto the Praxis architecture`,
};

/**
 * The command a first argument was probably meant to be ("doctr" -> "doctor"),
 * or undefined. Only a near miss of four letters or more counts, so common
 * project names ("app", "api", "clients") are not flagged.
 */
export function commandSuggestion(argument: string | undefined): string | undefined {
  if (!argument || argument.length < 4) return undefined;
  const lowered = argument.toLowerCase();
  if ((COMMAND_NAMES as readonly string[]).includes(argument)) return undefined;
  let best: string | undefined;
  let bestScore = Number.POSITIVE_INFINITY;
  for (const name of COMMAND_NAMES) {
    const score = editDistance(lowered, name);
    if (score < bestScore) {
      best = name;
      bestScore = score;
    }
  }
  if (!best) return undefined;
  if (lowered === best) return best;
  // One edit for short names; two for longer ones (propose, options).
  const tolerance = best.length >= 6 ? 2 : 1;
  // A plural or a longer word that starts with the command is a real name.
  if (lowered.startsWith(best)) return undefined;
  return bestScore <= tolerance ? best : undefined;
}

function requirement(option: OptionSpec, name: string): string {
  const what = option.value === "file" ? "a file path" : option.value === "dir" ? "a folder path" : "a value";
  return `${name} requires ${what}`;
}

/** True when the arguments ask for JSON output, even if they fail to parse. */
export function wantsJson(args: readonly string[]): boolean {
  return args.includes("--json");
}

export function parseCommand(args: string[]): ParsedCommand {
  // Commands with options of their own.
  if (args[0] === "verify") return parseVerifyArgs(args.slice(1));
  if (args[0] === "completion") return parseCompletionArgs(args.slice(1));
  if (args[0] === "templates") return parseTemplatesArgs(args.slice(1));
  if (args[0] === "feature") return parseFeatureArgs(args.slice(1));
  if (args[0] === "adopt") return parseAdoptArgs(args.slice(1));
  if (args[0] === "schema" && args.slice(1).some((arg) => arg === "--output" || arg.startsWith("--output="))) {
    return parseSchemaArgs(args.slice(1));
  }
  const subcommand = (SUBCOMMANDS as readonly string[]).includes(args[0])
    ? (args[0] as (typeof SUBCOMMANDS)[number])
    : undefined;
  const createArguments = subcommand ? args.slice(1) : args[0] === "create" ? args.slice(1) : args;

  if (!subcommand && createArguments[0] === "help") {
    if (createArguments.length > 1 && !isHelpFlag(createArguments[1])) {
      throw new UsageError(
        `Unexpected argument "${createArguments[1]}". Run "praxiflow help" for usage.`,
      );
    }
    return args[0] === "create" ? { kind: "help", topic: "create" } : { kind: "help" };
  }

  if (["legacy", "destroy"].includes(args[0])) {
    throw new UsageError(
      `Unknown command "${args[0]}". Run "praxiflow help" for usage.`,
    );
  }

  const state: ParseState = {
    help: false,
    version: false,
    installDependencies: true,
    initializeGit: true,
    answers: {},
    json: false,
    dryRun: false,
    notices: [],
  };
  const positionals: string[] = [];
  const errors: Error[] = [];

  for (let index = 0; index < createArguments.length; index += 1) {
    const argument = createArguments[index];
    if (!argument.startsWith("-") || argument === "-") {
      positionals.push(argument);
      continue;
    }

    const equals = argument.indexOf("=");
    const name = argument.startsWith("--") && equals > 0 ? argument.slice(0, equals) : argument;
    const inlineValue = name === argument ? undefined : argument.slice(equals + 1);
    const option = findOption(name);
    if (!option) {
      const known = OPTIONS.flatMap((item) => item.names).filter((item) => item.startsWith("--"));
      const nearest = name.startsWith("--") ? nearestValue(name, known) : undefined;
      const hint = nearest ? ` Did you mean "${nearest}"?` : "";
      errors.push(new UsageError(`Unknown option "${name}".${hint} Run "praxiflow help" for usage.`));
      continue;
    }

    let value: string | undefined;
    if (option.value) {
      value = inlineValue ?? createArguments[index + 1];
      if (inlineValue === undefined) {
        if (value === undefined || value.startsWith("-")) {
          errors.push(new UsageError(requirement(option, name)));
          continue;
        }
        index += 1;
      } else if (value === "") {
        errors.push(new UsageError(requirement(option, name)));
        continue;
      }
    } else if (inlineValue !== undefined) {
      errors.push(new UsageError(`${name} does not take a value`));
      continue;
    }

    try {
      option.apply(state, value);
    } catch (error) {
      errors.push(error as Error);
    }
  }

  // --help and --version win wherever they appear, so `praxiflow my-app --help`
  // prints help instead of failing on the name.
  if (state.help) return subcommand ? { kind: "help", topic: subcommand } : args[0] === "create" ? { kind: "help", topic: "create" } : { kind: "help" };
  if (state.version) return { kind: "version" };
  if (errors.length > 0) throw errors[0];

  if (subcommand) return parseSubcommand(subcommand, positionals, state);

  if (state.name !== undefined) {
    throw new UsageError('--name is for "praxiflow propose"; give the project name as the first argument instead.');
  }
  if (positionals.length > 1) {
    throw new UsageError(`Unexpected argument "${positionals[1]}". Run "praxiflow help" for usage.`);
  }
  const answers = hasAnswers(state.answers) ? state.answers : undefined;
  if (answers && state.mode === "custom") {
    throw new UsageError(
      "Answer flags (--type, --framework, ...) skip the interactive builder, so they cannot be combined with --custom.",
    );
  }
  return {
    kind: "create",
    projectName: positionals[0],
    mode: state.mode ?? (answers ? "flags" : "custom"),
    configPath: state.configPath,
    installDependencies: state.installDependencies,
    initializeGit: state.initializeGit,
    outDir: state.outDir,
    ...(answers ? { answers } : {}),
    ...(state.json ? { json: true } : {}),
    ...(state.dryRun ? { dryRun: true } : {}),
    ...(state.notices.length ? { notices: state.notices } : {}),
  };
}

function parseSubcommand(
  subcommand: (typeof SUBCOMMANDS)[number],
  positionals: string[],
  state: ParseState,
): ParsedCommand {
  const createOnly =
    state.mode !== undefined || hasAnswers(state.answers) || state.outDir !== undefined ||
    state.dryRun || !state.installDependencies || !state.initializeGit;
  const reject = (allowed: string) =>
    new UsageError(`praxiflow ${subcommand} takes ${allowed}. Run "praxiflow help" for usage.`);
  if (subcommand === "propose") {
    if (createOnly) throw reject('a description, --name and --json only');
    const description = positionals.join(" ").trim();
    if (!description) {
      throw new UsageError('praxiflow propose needs a description, for example: praxiflow propose "a booking site for my yoga studio"');
    }
    return { kind: "propose", description, name: state.name, json: state.json };
  }
  if (createOnly || positionals.length > 0 || state.name !== undefined) {
    throw reject(subcommand === "options" ? "only --json" : "no arguments");
  }
  if (subcommand === "options") return { kind: "options", json: state.json };
  // The schema is JSON already, so --json is accepted and changes nothing.
  if (subcommand === "mcp" && state.json) throw reject("no arguments");
  return { kind: subcommand };
}

function isHelpFlag(argument: string): boolean {
  return argument === "-h" || argument === "--help";
}

function parseTemplatesArgs(args: readonly string[]): ParsedCommand {
  if (args.some(isHelpFlag)) return { kind: "help", topic: "templates" };
  const command: TemplatesCommand = { kind: "templates", timeoutSeconds: TEMPLATE_WAIT_SECONDS, json: false };
  for (let index = 0; index < args.length; index += 1) {
    const [name, ...rest] = args[index].split("=");
    const option = TEMPLATES_FLAGS[name];
    if (!option || (!option.value && rest.length)) {
      throw new UsageError(`praxiflow templates takes only ${Object.keys(TEMPLATES_FLAGS).join(", ")}, not "${args[index]}".`);
    }
    if (!option.value) {
      command.json = true;
      continue;
    }
    const value = rest.length ? rest.join("=") : args[++index];
    if (!value || value.startsWith("-")) throw new UsageError(`${name} requires ${option.value === "dir" ? "a folder path" : "a value"}`);
    if (name === "--framework") command.framework = parseAnswer("framework", value) as FrontendFrameworkV4;
    else if (name === "--language") command.language = parseAnswer("language", value) as FrontendLanguage;
    else if (name === "--out") command.outDir = value;
    else {
      command.timeoutSeconds = Number(value);
      if (!Number.isInteger(command.timeoutSeconds) || command.timeoutSeconds < 1 || command.timeoutSeconds > 86_400) {
        throw new UsageError(`--timeout takes whole seconds from 1 to 86400, not "${value}".`);
      }
    }
  }
  return command;
}

function parseFeatureArgs(args: readonly string[]): ParsedCommand {
  if (args.some(isHelpFlag)) return { kind: "help", topic: "feature" };
  const command: FeatureCommand = { kind: "feature", feature: "", json: false };
  for (let index = 0; index < args.length; index += 1) {
    if (!args[index].startsWith("-")) {
      if (command.feature) throw new UsageError(`praxiflow feature takes one feature, not "${args[index]}" as well.`);
      command.feature = args[index];
      continue;
    }
    const [name, ...rest] = args[index].split("=");
    const option = FEATURE_FLAGS[name];
    if (!option || (!option.value && rest.length)) {
      throw new UsageError(`praxiflow feature takes only ${Object.keys(FEATURE_FLAGS).join(", ")}, not "${args[index]}".`);
    }
    if (!option.value) {
      command.json = true;
      continue;
    }
    const value = rest.length ? rest.join("=") : args[++index];
    if (!value || value.startsWith("-")) throw new UsageError(`${name} requires ${option.value === "dir" ? "a folder path" : "a value"}`);
    if (name === "--framework") command.framework = parseAnswer("framework", value) as FrontendFrameworkV4;
    else if (name === "--stack") command.stack = parseFeatureStack(value);
    else if (name === "--project") command.project = value;
    else command.outDir = value;
  }
  if (!command.feature) {
    throw new UsageError('praxiflow feature needs a feature, for example: praxiflow feature seo. "praxiflow feature --help" lists them.');
  }
  return command;
}

function parseAdoptArgs(args: readonly string[]): ParsedCommand {
  if (args.some(isHelpFlag)) return { kind: "help", topic: "adopt" };
  const command: AdoptCommand = { kind: "adopt", check: false, next: false, json: false };
  for (let index = 0; index < args.length; index += 1) {
    const [name, ...rest] = args[index].split("=");
    const option = ADOPT_FLAGS[name];
    if (!option || (!option.value && rest.length)) {
      throw new UsageError(`praxiflow adopt takes only ${Object.keys(ADOPT_FLAGS).join(", ")}, not "${args[index]}".`);
    }
    if (!option.value) {
      if (name === "--check") command.check = true;
      else if (name === "--next") command.next = true;
      else command.json = true;
      continue;
    }
    const value = rest.length ? rest.join("=") : args[++index];
    if (!value || value.startsWith("-")) throw new UsageError(`${name} requires a ${option.value === "dir" ? "folder" : "file"} path`);
    if (name === "--config") command.configPath = value;
    else command.project = value;
  }
  return command;
}

/** --stack here also takes the serverless platforms, which create takes as --platform. */
function parseFeatureStack(value: string): FeatureStack {
  const stack = FEATURE_STACKS.find((item) => item === value.trim().toLowerCase());
  if (!stack) throw new InvalidFlagValueError("--stack", unsupportedValue("--stack value is unsupported", value, FEATURE_STACKS));
  return stack;
}

export const COMPLETION_USAGE = "praxiflow completion <bash|zsh|fish>";

function parseCompletionArgs(args: readonly string[]): ParsedCommand {
  if (args.some(isHelpFlag)) return { kind: "completion", help: true };
  const option = args.find((arg) => arg.startsWith("-"));
  if (option) throw new UsageError(`Unknown option "${option}" for praxiflow completion. Usage: ${COMPLETION_USAGE}`);
  if (args.length !== 1) {
    throw new UsageError(`praxiflow completion needs one shell: bash, zsh or fish. Usage: ${COMPLETION_USAGE}`);
  }
  const shell = args[0];
  if (!(COMPLETION_SHELLS as readonly string[]).includes(shell)) {
    const nearest = nearestValue(shell, COMPLETION_SHELLS);
    throw new UsageError(
      `"${shell}" is not a supported shell.${nearest ? ` Did you mean "${nearest}"?` : ""} Usage: ${COMPLETION_USAGE}`,
    );
  }
  return { kind: "completion", shell: shell as CompletionShell, help: false };
}

function parseSchemaArgs(args: readonly string[]): ParsedCommand {
  if (args.some(isHelpFlag)) return { kind: "help", topic: "schema" };
  let output: SchemaOutput | undefined;
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (isHelpFlag(argument)) return { kind: "help", topic: "schema" };
    // The schema is JSON already, so --json is accepted and changes nothing.
    if (argument === "--json") continue;
    let value: string | undefined;
    if (argument.startsWith("--output=")) value = argument.slice("--output=".length);
    else if (argument === "--output") {
      value = args[index + 1];
      if (value === undefined || value.startsWith("-")) throw new UsageError(`--output requires a value: ${SCHEMA_OUTPUTS.join(", ")}`);
      index += 1;
    } else {
      throw new UsageError(`praxiflow schema takes only --output <${SCHEMA_OUTPUTS.join("|")}>. Run "praxiflow help" for usage.`);
    }
    if (output !== undefined) throw new UsageError("Pass --output once.");
    if (!(SCHEMA_OUTPUTS as readonly string[]).includes(value)) {
      const nearest = nearestValue(value, SCHEMA_OUTPUTS);
      throw new UsageError(
        `praxiflow schema has no output "${value}".${nearest ? ` Did you mean "${nearest}"?` : ""} Choose one of: ${SCHEMA_OUTPUTS.join(", ")}.`,
      );
    }
    output = value as SchemaOutput;
  }
  return output === undefined || output === "config" ? { kind: "schema" } : { kind: "schema", output };
}
