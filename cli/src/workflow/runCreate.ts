import * as p from "@clack/prompts";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import pc from "picocolors";
import { AGENT_SETUPS, FIRST_PROMPT_BODY, MCP_CONFIG_FILE, OTHER_AGENTS_SETUP, otherAgentConfigs } from "../agentDocs/agentSetup";
import { commandSuggestion, CreateCommand } from "../cli/command";
import { RunContext } from "../cli/run";
import { readConfigFile } from "../config/load";
import { describeNameProblems, NameTarget, nameTargetsFor, suggestProjectName } from "../config/name";
import { PraxisConfig, quickConfig, validateConfig } from "../config/schema";
import {
  GenerateOptions,
  GenerateProgress,
  generateProject,
  displayStep,
  installCommands,
  PostGenerateError,
  ProjectCommand,
} from "../generator/generate";
import { resolveModules } from "../config/resolver";
import { praxisVersion } from "../config/record";
import { columns, displayPath, formatDuration } from "../cli/text";
import { configToCommand, describeConfig, finishCommand, humanNextSteps, learnMore, wrapCommand } from "./summary";
import { findExecutable, findGitRoot } from "../generator/environment";
import { interactiveReporter, plainReporter, Reporter } from "./reporter";
import { showWelcome } from "./welcome";
import { formatFinishCard } from "./finishCard";
import { decorationsAllowed, unicodeSupported } from "../ui/theme";
import { defaultUiDependencies, resolveUiStyle } from "../ui/resolveUi";
import { applyAnswers, hasAnswers } from "../cli/answers";
import { writeJson } from "../cli/output";
import { createProject, CreateResult, planProject, PlanResult } from "../cli/project";
import { BuilderContext, BuilderDeclinedError, BuilderIO, Planner, runBuilder, templateAvailability, terminalIO } from "./builder";
import { planModel, renderPlan } from "./plan";

export interface CreateDependencies {
  /** Receives the --json document. Defaults to stdout. */
  write?: (text: string) => void;
  showSplash: (message: string) => Promise<void>;
  resolveConfig: (
    command: CreateCommand,
    session: CreateSession,
  ) => Promise<PraxisConfig>;
  generate: (config: PraxisConfig, options: GenerateOptions) => Promise<string>;
  reporter?: Reporter;
  cwd?: string;
  /** Where the interactive builder draws its questions and plan; the terminal by default. */
  builderIO?: BuilderIO;
  /** The builder's plan lines; a dry composition by default. */
  planner?: Planner;
  /** Overrides parts of the builder's context (tool lookup, availability, the template picker). */
  builderContext?: Partial<BuilderContext>;
}

/** What the config resolver needs to know about this run. */
export interface CreateSession {
  interactive: boolean;
  reporter: Reporter;
  cwd: string;
  builderIO?: BuilderIO;
  planner?: Planner;
  builderContext?: Partial<BuilderContext>;
}

const defaultCreateDependencies: CreateDependencies = {
  showSplash: showWelcome,
  resolveConfig: resolveCreateConfig,
  generate: generateProject,
};

export async function runCreate(
  command: CreateCommand,
  context: RunContext = { interactive: true },
  overrides: Partial<CreateDependencies> = {},
): Promise<void> {
  const dependencies = { ...defaultCreateDependencies, ...overrides };
  // The frame, splash and spinner are for a person at a terminal. CI, agents,
  // pipes, --config and answer-flag runs get plain lines without ANSI codes.
  // --json gets nothing but its one document on stdout; notes become warnings.
  const framed = context.interactive && command.mode !== "config" && command.mode !== "flags" && !command.json;
  const warnings: string[] = [];
  const reporter = dependencies.reporter
    ?? (command.json ? collectingReporter(warnings) : framed ? interactiveReporter() : plainReporter());
  const cwd = path.resolve(dependencies.cwd ?? process.cwd());
  const session: CreateSession = {
    interactive: context.interactive && !command.json,
    reporter,
    cwd,
    builderIO: dependencies.builderIO,
    planner: dependencies.planner,
    builderContext: dependencies.builderContext,
  };

  if (framed) await dependencies.showSplash("Praxis: the architecture foundation for agentic development");
  reporter.intro(`Praxis ${praxisVersion()}`);
  if (command.mode === "custom" && !command.json) {
    const typo = commandSuggestion(command.projectName);
    if (typo) {
      reporter.warn(
        `"${command.projectName}" is not a command, so it is taken as the project name. ` +
          `Did you mean "praxiflow ${typo}"? Press Ctrl-C to stop.`,
      );
    }
    if (framed) {
      reporter.message?.(["Answer a few questions; the defaults are a good start. Ctrl-C stops at any time.", `Next time, skip them: npx praxiflow ${command.projectName ?? "<name>"} --quick`], { dim: true });
    }
  }
  assertDestinationUsable(command, cwd);
  const config = await dependencies.resolveConfig(command, session);
  // Combination rules (a deploy target without the app it hosts, auth without
  // a database) are checked before anything starts, not halfway through.
  resolveModules(config);
  // The builder has already shown the plan and asked before anything is written.
  const planShown = command.mode === "custom";
  if (command.dryRun || command.json) {
    await reportForAgents(command, config, cwd, reporter, warnings, dependencies.write, planShown);
    return;
  }

  if (!planShown) reporter.note(planLines(config, command, cwd).join("\n"), "Creating");

  const startedAt = Date.now();
  let stepStartedAt = startedAt;
  let composedAt = "";
  // The command running now and every one after it, for the finish command.
  let running: { step: ProjectCommand; remaining: readonly ProjectCommand[] } | undefined;
  const since = (time: number) => formatDuration(Date.now() - time);
  // Ctrl-C during an install leaves a usable project: say where, and how to
  // finish. The tool gets the same Ctrl-C and may exit first, so a failure
  // caused by the signal ends here too, with one message.
  const interrupted = () => {
    process.off("SIGINT", interrupted);
    if (running) {
      reporter.fail?.(`Stopped while running ${commandText(running.step)}`, since(stepStartedAt));
      reporter.warn(
        `The project is kept in ${displayPath(composedAt, cwd)}. To finish setting it up, run:\n` +
          `  ${finishCommand(composedAt, running.remaining, cwd)}`,
      );
    }
    process.exit(130);
  };
  const progress: GenerateProgress = {
    composing() {
      stepStartedAt = Date.now();
      reporter.start(`Generating ${config.name}`);
    },
    composed(destination) {
      composedAt = destination;
      const count = countFiles(destination);
      reporter.stop(`Generated ${count} file${count === 1 ? "" : "s"} in ${displayPath(destination, cwd)}`, since(stepStartedAt));
    },
    commandStarted(step, remaining) {
      stepStartedAt = Date.now();
      running = { step, remaining };
      if (!process.listeners("SIGINT").includes(interrupted)) process.on("SIGINT", interrupted);
      reporter.start(`${STEP_LABELS[stepKind(step)].running} (${commandText(step)})`);
    },
    commandOutput: (line) => reporter.update?.(line),
    commandFinished(step) {
      const label = STEP_LABELS[stepKind(step)].done;
      reporter.stop(`${label} (${commandText(step)})`, since(stepStartedAt));
    },
    // A failed command is reported in the catch below, once it is known
    // whether Ctrl-C caused it.
  };
  let destination: string;
  try {
    destination = await dependencies.generate(config, {
      cwd,
      outDir: command.outDir,
      onNote: (message) => reporter.info(message),
      progress,
      captureOutput: framed,
    });
  } catch (error) {
    if (error instanceof PostGenerateError && stoppedByInterrupt(error)) interrupted();
    process.off("SIGINT", interrupted);
    if (error instanceof PostGenerateError) {
      reporter.fail?.(`${commandText(error.failed)} failed`, `after ${since(stepStartedAt)}`);
      if (error.output.length) {
        reporter.message?.([`Last lines from ${commandText(error.failed)}:`, ...error.output.slice(-15)], { dim: true });
      }
    } else {
      reporter.fail?.("Generation failed");
    }
    throw error;
  }
  process.off("SIGINT", interrupted);
  reporter.outro(
    framed
      ? `${config.name} is ready (${since(startedAt)}). Happy building ✨`
      : `${config.name} is ready (${since(startedAt)}).`,
  );
  const print = reporter.print ?? ((text: string) => reporter.note(text, ""));
  print(formatNextSteps(config, destination, cwd, framed, command.mode === "custom"));
}

/** A command that ended because of Ctrl-C: killed by SIGINT, or exited 130. */
function stoppedByInterrupt(error: PostGenerateError): boolean {
  const detail = error.cause instanceof Error ? error.cause.message : String(error.cause);
  return /stopped by SIGINT|exited with code 130$/.test(detail);
}

const STEP_LABELS = {
  install: { running: "Installing dependencies", done: "Installed dependencies" },
  media: { running: "Downloading the landing page's film", done: "Checked the landing page's film" },
  git: { running: "Initializing a Git repository", done: "Initialized a Git repository" },
} as const;

function stepKind(step: ProjectCommand): keyof typeof STEP_LABELS {
  if (step.command === "git") return "git";
  return step.args[0] === "scripts/fetch-media.mjs" ? "media" : "install";
}

function commandText(step: ProjectCommand): string {
  return displayStep(step);
}


/** The plan shown before anything is written. */
export function planLines(config: PraxisConfig, command: Pick<CreateCommand, "outDir">, cwd: string): string[] {
  const destination = command.outDir !== undefined ? path.resolve(cwd, command.outDir) : path.join(cwd, config.name);
  const then: string[] = [];
  if (config.installDependencies !== false) then.push(...installCommands(config).map(displayStep));
  if (config.initializeGit !== false) then.push("git init");
  return [
    ...columns([
      ...describeConfig(config),
      ["Folder", `${displayPath(destination, cwd)}${path.sep}`],
      ["Then runs", then.length ? then.join(", ") : "nothing (no install, no git init)"],
    ], 2, terminalWidth() - 6),
  ];
}

function terminalWidth(): number {
  return process.stdout.columns || 80;
}

/** Next steps and where to read more, as plain text after the frame. */
export function formatNextSteps(
  config: PraxisConfig,
  destination: string,
  cwd: string,
  framed: boolean,
  showCommand = false,
): string {
  // At a terminal: the finish card, in colour unless NO_COLOR asked for none.
  if (framed) {
    return formatFinishCard(config, destination, cwd, {
      color: decorationsAllowed(),
      showCommand,
      width: terminalWidth(),
      unicode: unicodeSupported(),
    });
  }
  const heading = (text: string) => (framed ? pc.bold(text) : `${text}:`);
  const learn = learnMore(config, destination, cwd);
  // After the builder, the answers as flags: the same project again, or in CI.
  const again = showCommand
    ? ["", heading("Same project without questions"), ...wrapCommand(configToCommand(config), Math.min(terminalWidth(), 100) - 2).map((line) => `  ${line}`)]
    : [];
  return [
    // The interactive outro already ends with a blank line.
    ...(framed ? [] : [""]),
    heading("Next steps"),
    ...humanNextSteps(config, destination, cwd).map((step) => `  ${step.startsWith("#") && framed ? pc.dim(step) : step}`),
    "",
    heading(`Connect your agent (inside the project folder; ${MCP_CONFIG_FILE} already lists both)`),
    ...AGENT_SETUPS.flatMap(({ agent, commands }) => [`  # ${agent}`, ...commands.map((command) => `  ${command}`)]),
    `  # ${otherAgentConfigs()} list them too.`,
    `  # ${OTHER_AGENTS_SETUP}`,
    "",
    heading("First prompt"),
    // Not indented, so a selection copies it exactly.
    ...FIRST_PROMPT_BODY.split("\n"),
    "",
    heading("Learn more"),
    ...columns(learn).map((line) => `  ${line}`),
    ...again,
  ].join("\n");
}

/** Files in a freshly composed project; nothing is installed yet. */
function countFiles(root: string): number {
  let count = 0;
  const walk = (directory: string) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.name === "node_modules" || entry.name === ".git") continue;
      if (entry.isDirectory()) walk(path.join(directory, entry.name));
      else count += 1;
    }
  };
  try {
    walk(root);
  } catch {
    // A custom generator may report a folder that does not exist.
  }
  return count;
}

/** Notes and warnings go into the --json document instead of the terminal. */
function collectingReporter(warnings: string[]): Reporter {
  const ignore = () => undefined;
  return {
    intro: ignore,
    start: ignore,
    stop: ignore,
    info: (message) => warnings.push(message),
    warn: (message) => warnings.push(message),
    error: (message) => warnings.push(message),
    note: ignore,
    outro: ignore,
  };
}

/** --dry-run and --json: the resolved plan or result, as text or one JSON document. */
async function reportForAgents(
  command: CreateCommand,
  config: PraxisConfig,
  cwd: string,
  reporter: Reporter,
  warnings: string[],
  write: (text: string) => void = (text) => process.stdout.write(`${text}\n`),
  planShown = false,
): Promise<void> {
  const location = { cwd, outDir: command.outDir };
  let result: PlanResult | CreateResult;
  if (command.dryRun) {
    result = await planProject(config, location);
  } else {
    reporter.start(`Generating ${config.name}`);
    result = await createProject(config, {
      ...location,
      childOutput: command.json ? "stderr" : "inherit",
      onNote: (message) => reporter.info(message),
    });
    reporter.stop("Project generated");
  }
  if (command.json) {
    const { warnings: resultWarnings, ...rest } = result;
    const allWarnings = [...warnings, ...resultWarnings.filter((item) => !warnings.includes(item))];
    writeJson({ ok: true, dryRun: Boolean(command.dryRun), ...rest, warnings: allWarnings }, write);
    return;
  }
  // A human-readable dry run: the builder's plan screen (spec 11.2), unless
  // the builder has just shown it.
  if (!planShown) {
    const { warnings: notes, ...rest } = planModel(result as PlanResult, cwd);
    reporter.note(renderPlan({ ...rest, warnings: [] }, terminalWidth() - 6).join("\n"), "Plan (dry run: nothing was written)");
    for (const note of notes) reporter.warn(note);
  }
  reporter.note(result.nextSteps.join("\n"), "Next steps after a real run");
  reporter.outro("Dry run complete: nothing was written.");
}

/**
 * Running inside a generated project would nest my-app/my-app. Fail before
 * any question is asked; --out names an explicit new folder instead.
 */
function assertDestinationUsable(command: CreateCommand, cwd: string): void {
  if (command.outDir !== undefined) {
    if (existsSync(path.resolve(cwd, command.outDir))) {
      throw new Error(
        `--out ${command.outDir} already exists. Choose a folder that does not exist yet; Praxis never writes into an existing folder.`,
      );
    }
    return;
  }
  if (!existsSync(path.join(cwd, "praxis.config.json"))) return;
  throw new Error(
    "This folder is already a Praxis project (it has praxis.config.json), so a new project would be nested inside it. " +
      `To regenerate it into a new folder, pass --out, for example: praxiflow --config ${command.configPath ?? "praxis.config.json"} --out ../${path.basename(cwd)}-regenerated`,
  );
}

async function resolveCreateConfig(
  command: CreateCommand,
  session: CreateSession,
): Promise<PraxisConfig> {
  const runTime = {
    installDependencies: command.installDependencies,
    initializeGit: command.initializeGit,
  };
  if (command.mode === "config") {
    // Answer flags and the positional name are laid over the file (and any
    // presets it extends) before validation, so a partial team preset works.
    const { config: loaded, notes } = await readConfigFile(path.resolve(session.cwd, command.configPath!), undefined, {
      prepare: (raw) => {
        const answered = hasAnswers(command.answers) ? applyAnswers(command.answers, raw) : raw;
        if (command.projectName) return { ...answered, name: command.projectName };
        if (answered.name === undefined) {
          throw new Error(
            `the file sets no "name" (a team preset); give the project a name: praxiflow <project-name> --config ${command.configPath}`,
          );
        }
        return answered;
      },
    });
    for (const message of notes) session.reporter.warn(message);
    return validateConfig({ ...loaded, ...runTime });
  }

  if (command.mode === "quick" || command.mode === "flags") {
    let name = await askName(command, session);
    // Without flags this is exactly quickConfig; flags override single answers
    // and every question they leave open keeps the builder's default.
    const draft = hasAnswers(command.answers)
      ? validateDraft(applyAnswers(command.answers, { name }))
      : quickConfig(name);
    const targets = draft.projectType === "pro-backend"
      ? nameTargetsFor({ projectType: "pro-backend", pro: draft.pro })
      : nameTargetsFor({ projectType: draft.projectType });
    name = await ensureNameFits(name, targets, command, session);
    return validateConfig({ ...draft, name, ...runTime });
  }

  return runInteractiveBuilder(command, session);
}

/**
 * The interactive builder (spec 4.1, 11.2): one question at a time, the plan,
 * then create, change any answer, or stop. Declining at the plan writes
 * nothing and exits like a cancelled question (code 130).
 */
async function runInteractiveBuilder(command: CreateCommand, session: CreateSession): Promise<PraxisConfig> {
  const parent = command.outDir !== undefined ? path.dirname(path.resolve(session.cwd, command.outDir)) : session.cwd;
  const context: BuilderContext = {
    cwd: session.cwd,
    outDir: command.outDir,
    run: { installDependencies: command.installDependencies, initializeGit: command.initializeGit },
    insideRepository: findGitRoot(parent) !== undefined,
    hasTool: (name) => Boolean(findExecutable(name)),
    unavailable: templateAvailability(),
    chooseUiStyle: (framework) => resolveUiStyle({ ...defaultUiDependencies, framework }),
    dryRun: command.dryRun,
    ...session.builderContext,
  };
  const io = session.builderIO ?? terminalIO();
  const planner: Planner = session.planner ?? (async (config) => {
    const result = await planProject(config, { cwd: session.cwd, outDir: command.outDir });
    return renderPlan(planModel(result, session.cwd), terminalWidth() - 4);
  });
  try {
    const initial = command.projectName !== undefined ? { name: command.projectName } : {};
    const { config } = await runBuilder(initial, context, io, planner);
    return config;
  } catch (error) {
    if (error instanceof BuilderDeclinedError) {
      io.cancel?.("Nothing was written.");
      throw new Error("Operation cancelled");
    }
    throw error;
  }
}

/**
 * Validates a configuration built from answer flags. The name was already
 * checked for the directory; per-target name rules are checked (and, in a
 * terminal, re-asked) by ensureNameFits afterwards, so they are skipped here.
 */
function validateDraft(raw: Record<string, unknown>): PraxisConfig {
  return validateConfig({ ...raw, name: "praxis-name-check" });
}

/**
 * The project name for --quick and answer flags: the positional name, checked
 * for the characters every target accepts and a free destination folder, or
 * (at a terminal) asked for. Rules that depend on the answers (npm,
 * Kubernetes, Terraform) are checked by ensureNameFits afterwards.
 */
async function askName(command: CreateCommand, session: CreateSession): Promise<string> {
  const check = (value: string) => nameProblem(value, ["directory"], command, session.cwd);
  if (command.projectName !== undefined) {
    const problem = check(command.projectName);
    if (!problem) return command.projectName;
    if (!session.interactive) throw new Error(problem);
    session.reporter.warn(problem);
  }
  return promptForName(check, command.projectName ? suggestProjectName(command.projectName) : undefined);
}

async function ensureNameFits(
  name: string,
  targets: NameTarget[],
  command: CreateCommand,
  session: CreateSession,
): Promise<string> {
  const check = (value: string) => nameProblem(value, targets, command, session.cwd);
  const problem = check(name);
  if (!problem) return name;
  if (!session.interactive) throw new Error(problem);
  session.reporter.warn(problem);
  return promptForName(check, suggestProjectName(name));
}

async function promptForName(
  check: (value: string) => string | undefined,
  initialValue?: string,
): Promise<string> {
  const result = await p.text({
    message: "Project name",
    placeholder: "my-app",
    ...(initialValue ? { initialValue } : {}),
    // @clack/prompts passes undefined for an empty answer.
    validate: (value) => check((value ?? "").trim()),
  });
  if (p.isCancel(result)) {
    p.cancel("Operation cancelled");
    throw new Error("Operation cancelled");
  }
  return (result ?? "").trim();
}

function nameProblem(
  name: string,
  targets: NameTarget[],
  command: CreateCommand,
  cwd: string,
): string | undefined {
  if (!name) return "Project name is required";
  const problem = describeNameProblems(name, targets);
  if (problem) return problem;
  // With --out the folder is fixed and was checked before the first question.
  if (command.outDir !== undefined) return undefined;
  if (existsSync(path.join(cwd, name))) {
    return `A folder named ${name} already exists here. Choose another name, or pass --out <folder>.`;
  }
  return undefined;
}

export function flowSteps(
  config: Exclude<PraxisConfig, { projectType: "pro-backend" }>,
  destination: string,
  exists: (file: string) => boolean = existsSync,
): string[] {
  const pm = config.packageManager;
  const backendDir = config.projectType === "fullstack" ? "backend" : ".";
  const steps: string[] = [];
  const copyEnv = (directory: string) => {
    const relative = directory === "." ? "" : `${directory}/`;
    if (exists(path.join(destination, directory, ".env.example"))) {
      steps.push(`cp ${relative}.env.example ${relative}.env`);
    }
  };
  if (config.projectType === "fullstack") copyEnv("frontend");
  if (config.projectType === "frontend") copyEnv(".");
  if (config.serverless) return [...steps, ...serverlessSteps(config.serverless.platform, pm, config.installDependencies)];
  if (config.backend) {
    copyEnv(backendDir);
    const envFile = backendDir === "." ? ".env" : "backend/.env";
    // The Compose PostgreSQL started below; .env.example's URL is a placeholder on purpose.
    steps.push(`# in ${envFile}, set DATABASE_URL=postgresql://app:app@localhost:5432/app`);
    if (config.backend.auth === "self-hosted") {
      steps.push(`# in ${envFile}, set JWT_SIGNING_KEY to 32+ random characters`);
    }
  }
  if (!config.installDependencies) steps.push(`${pm} install`);
  if (config.backend) {
    // Applies the committed migrations (prisma migrate deploy); the API never migrates at start.
    steps.push(backendDir === "." ? `${pm} run migrate` : `cd backend && ${pm} run migrate && cd ..`);
  }
  // In a fullstack workspace the root `dev` script starts the backend and the frontend together.
  steps.push(`${pm} run dev`);
  return steps;
}

/**
 * A serverless backend's first run: its env file (one per deployment, never
 * committed), the install, then `dev`, which starts the platform's local
 * stack (and the frontend beside it in a full-stack project).
 */
function serverlessSteps(platform: "convex" | "supabase", pm: string, installed: boolean | undefined): string[] {
  const install = installed ? [] : [`${pm} install`];
  if (platform === "supabase") {
    return [
      "cp supabase/.env.example supabase/.env.development.local",
      "# fill in every value supabase/.env.development.local lists (the file says how to mint each)",
      ...install,
      "# dev runs supabase start, which needs Docker running",
      `${pm} run dev`,
    ];
  }
  return [
    "cp .env.example .env.development.local",
    "# fill in every value .env.development.local lists (the file says what each one is)",
    ...install,
    "# dev runs convex dev: a local backend without an account, or your dev deployment",
    `${pm} run dev`,
    `# then, in a second terminal: ${pm} run env:push:dev`,
  ];
}
