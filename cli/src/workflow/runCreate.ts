import * as p from "@clack/prompts";
import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import pc from "picocolors";
import { commandSuggestion, CreateCommand } from "../cli/command";
import { RunContext } from "../cli/run";
import { readConfigFile } from "../config/load";
import { describeNameProblems, NameTarget, nameTargetsFor, suggestProjectName } from "../config/name";
import {
  AuthProvider,
  CacheProvider,
  Database,
  DeploymentTarget,
  FrontendFramework,
  Language,
  PackageManager,
  PraxisConfig,
  ProjectType,
  quickConfig,
  validateConfig,
} from "../config/schema";
import {
  CloudProvider,
  ProCapability,
  ProStack,
  recommendedProCapabilities,
  resolveProCapabilities,
} from "../config/pro";
import {
  GenerateOptions,
  GenerateProgress,
  generateProject,
  installCommand,
  PostGenerateError,
  ProjectCommand,
} from "../generator/generate";
import { resolveModules } from "../config/resolver";
import { praxisVersion } from "../config/record";
import { columns, displayPath, formatDuration } from "../cli/text";
import { configToCommand, describeConfig, finishCommand, humanNextSteps, learnMore, wrapCommand } from "./summary";
import { findExecutable, findGitRoot } from "../generator/environment";
import { answersToConfig, proAnswersToConfig } from "./answers";
import { interactiveReporter, plainReporter, Reporter } from "./reporter";
import { showWelcome } from "./welcome";
import { resolveUiStyle } from "../ui/resolveUi";
import { supportsUiTemplates, UI_STYLES } from "../ui/catalog";
import { applyAnswers, hasAnswers } from "../cli/answers";
import { PRO_CAPABILITY_DETAILS, PRO_CAPABILITY_GROUPS } from "../cli/catalog";
import { writeJson } from "../cli/output";
import { createProject, CreateResult, planProject, PlanResult } from "../cli/project";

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
  /** Asks whether to write the project, after the plan is shown (interactive builder only). */
  confirmCreate?: () => Promise<boolean>;
}

/** What the config resolver needs to know about this run. */
export interface CreateSession {
  interactive: boolean;
  reporter: Reporter;
  cwd: string;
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
  const session: CreateSession = { interactive: context.interactive && !command.json, reporter, cwd };

  if (framed) await dependencies.showSplash("Welcome to Praxis ⚡️🚀");
  reporter.intro(`Praxis Flow ${praxisVersion()}`);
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
  if (command.dryRun || command.json) {
    await reportForAgents(command, config, cwd, reporter, warnings, dependencies.write);
    return;
  }

  reporter.note(planLines(config, command, cwd).join("\n"), command.mode === "custom" ? "Ready to create" : "Creating");
  if (framed && command.mode === "custom" && !(await (dependencies.confirmCreate ?? confirmCreate)())) {
    p.cancel("Nothing was written.");
    throw new Error("Operation cancelled");
  }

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
      reporter.start(`${STEP_LABELS[step.command === "git" ? "git" : "install"].running} (${commandText(step)})`);
    },
    commandOutput: (line) => reporter.update?.(line),
    commandFinished(step) {
      const label = STEP_LABELS[step.command === "git" ? "git" : "install"].done;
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

/** Asks once, after the plan is shown, before anything is written. */
async function confirmCreate(): Promise<boolean> {
  return confirm("Create this project?", true);
}

const STEP_LABELS = {
  install: { running: "Installing dependencies", done: "Installed dependencies" },
  git: { running: "Initializing a Git repository", done: "Initialized a Git repository" },
} as const;

function commandText(step: ProjectCommand): string {
  return [step.command, ...step.args].join(" ");
}


/** The plan shown before anything is written. */
export function planLines(config: PraxisConfig, command: Pick<CreateCommand, "outDir">, cwd: string): string[] {
  const destination = command.outDir !== undefined ? path.resolve(cwd, command.outDir) : path.join(cwd, config.name);
  const then: string[] = [];
  if (config.installDependencies !== false) then.push(commandText(installCommand(config)));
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
  // A human-readable dry run.
  for (const warning of result.warnings) reporter.warn(warning);
  reporter.note(
    [
      `Destination: ${result.destination}`,
      `Modules: ${result.modules.join(", ")}`,
      `Files (${result.files.length}):`,
      ...result.files.map((file) => `  ${file}`),
      ...(result.commands.length
        ? ["Then runs:", ...result.commands.map((step) => `  ${[step.command, ...step.args].join(" ")}`)]
        : []),
    ].join("\n"),
    "Dry run: nothing was written",
  );
  reporter.note(result.nextSteps.join("\n"), "Next steps after a real run");
  reporter.outro("Dry run complete");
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

  let name = await askName(command, session);
  if (command.mode === "quick" || command.mode === "flags") {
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

  const projectType = await select<ProjectType | "pro-backend">("Project type", [
    ["fullstack", "Fullstack", "a web frontend and an Express API in one workspace"],
    ["frontend", "Frontend", "a website or web app with no server of its own"],
    ["backend", "Backend", "an Express API"],
    ["pro-backend", "Production Backend (Pro)", "a Django or Go API with Compose and CI; optional Kubernetes and Terraform"],
  ]);
  if (projectType === "pro-backend") {
    return resolveProAnswers(name, command, session);
  }
  name = await ensureNameFits(name, nameTargetsFor({ projectType }), command, session);
  // Server backends are TypeScript only (F1): the language question is the frontend's.
  let language: Language = projectType === "backend"
    ? "typescript"
    : await select<Language>("Language", [
        ["typescript", "TypeScript", "recommended"],
        ["javascript", "JavaScript"],
      ]);
  let frontendFramework: FrontendFramework | undefined;
  if (projectType !== "backend") {
    while (!frontendFramework) {
      const candidate = await select<FrontendFramework>("Frontend framework", [
        ["next", "Next.js", "React with routing and server rendering; offers landing-page templates"],
        ["vite", "Vite (React)", "a single-page React app; offers landing-page templates"],
        ["vue", "Vue", "a Vue 3 single-page app"],
        ["astro", "Astro", "content sites such as blogs and docs"],
        ["angular", "Angular (TypeScript only)"],
      ]);
      if (candidate === "angular" && language === "javascript") {
        const resolution = await select<"typescript" | "reselect">(
          "Angular requires TypeScript",
          [
            ["typescript", "Continue with TypeScript"],
            ["reselect", "Choose another framework"],
          ],
        );
        if (resolution === "reselect") continue;
        language = "typescript";
      }
      frontendFramework = candidate;
    }
  }
  const uiMode = projectType === "backend"
    ? undefined
    : !supportsUiTemplates(frontendFramework)
    ? "starter"
    : await select<"template" | "starter">("Use a landing page template?", [
        ["template", `Yes — browse ${UI_STYLES.length} visual styles`],
        ["starter", "No — plain Tailwind + shadcn starter"],
      ]);
  const frontendUi = uiMode === "template"
    ? { mode: "template" as const, style: await resolveUiStyle() }
    : projectType === "backend" ? undefined : { mode: "starter" as const };
  // PostgreSQL is the only server database (F2), so it is not a question.
  const database: Database | undefined = projectType === "frontend" ? undefined : "postgres";
  const authOptions: Array<Choice<AuthProvider>> = [
    ["self-hosted", "Self-hosted", "email and password accounts in your database"],
    ["clerk", "Clerk", "hosted sign-in; needs a Clerk account"],
    ["supabase", "Supabase Auth", "hosted sign-in; needs a Supabase project"],
    ["none", "None"],
  ];
  const auth = projectType === "frontend"
    ? undefined
    : await select<AuthProvider>("Authentication", authOptions);
  const cache = projectType === "frontend"
    ? undefined
    : await select<CacheProvider>("Cache", [
        ["redis", "Redis"],
        ["none", "None", "add one later with praxiflow add"],
      ]);
  const deployment = await selectDeployments(projectType);
  const packageManager = await select<PackageManager>("Package manager", [
    ["npm", "npm", toolHint("npm", "ships with Node.js")],
    ["pnpm", "pnpm", toolHint("pnpm")],
    ["yarn", "Yarn", toolHint("yarn", "Yarn 1 (classic) only")],
    ["bun", "Bun", toolHint("bun")],
  ]);
  const installDependencies = command.installDependencies
    ? await confirm(`Install dependencies? (${packageManager === "yarn" ? "yarn" : `${packageManager} install`})`, true)
    : false;
  const initializeGit = await askInitializeGit(command, session);

  return answersToConfig({
    name,
    projectType,
    language,
    frontendFramework,
    frontendUi,
    database,
    auth,
    cache,
    deployment,
    packageManager,
    installDependencies,
    initializeGit,
  });
}

async function resolveProAnswers(
  initialName: string,
  command: CreateCommand,
  session: CreateSession,
): Promise<PraxisConfig> {
  const stack = await select<ProStack>("Backend stack", [
    ["python-django", "Python + Django/DRF", toolHint("pdm", "quick to build with; uses pdm")],
    ["go-gin", "Go + Gin", toolHint("go", "small, fast images")],
  ]);
  // The groups and their order are shared with `praxiflow options --json` and the website.
  // Reliability capabilities are offered only where they write something: Kubernetes ones once
  // Kubernetes is chosen, and cloud disaster recovery once Terraform is chosen.
  const capabilities: ProCapability[] = [];
  for (const group of PRO_CAPABILITY_GROUPS) {
    const when = group.offeredWhen;
    if (
      when &&
      (!capabilities.includes(when.selected) ||
        (when.notSelected ?? []).some((capability) => capabilities.includes(capability)))
    ) {
      continue;
    }
    capabilities.push(
      ...(await selectCapabilities(
        group.question,
        group.capabilities.map(capabilityChoice),
      )),
    );
  }
  const cloud = capabilities.includes("terraform")
    ? await select<CloudProvider>("Terraform cloud", [
        ["aws", "AWS"],
        ["azure", "Azure"],
        ["gcp", "GCP"],
      ])
    : undefined;
  const name = await ensureNameFits(
    initialName,
    nameTargetsFor({
      projectType: "pro-backend",
      pro: { stack, resolvedCapabilities: resolveProCapabilities(capabilities) },
    }),
    command,
    session,
  );
  const installDependencies = command.installDependencies
    ? await confirm(`Install dependencies? (${stack === "python-django" ? "pdm install" : "go mod tidy"})`, true)
    : false;
  const initializeGit = await askInitializeGit(command, session);
  return proAnswersToConfig({
    name,
    stack,
    capabilities,
    cloud,
    installDependencies,
    initializeGit,
  });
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
 * The project name is checked where it is typed: the characters every target
 * accepts, and whether the destination folder is free. Rules that depend on
 * later answers (npm, Kubernetes, Terraform) are checked by ensureNameFits as
 * soon as those answers are known.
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
  return (cancelled(result) ?? "").trim();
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

/** Inside an existing repository git init is skipped, so there is nothing to ask. */
async function askInitializeGit(
  command: CreateCommand,
  session: CreateSession,
): Promise<boolean> {
  if (!command.initializeGit) return false;
  const parent = command.outDir !== undefined
    ? path.dirname(path.resolve(session.cwd, command.outDir))
    : session.cwd;
  if (findGitRoot(parent)) return true;
  return confirm("Initialize a Git repository?", true);
}

/** A choice: value, label, and an optional hint shown next to the highlighted option. */
type Choice<T extends string> = [value: T, label: string, hint?: string];

async function select<T extends string>(
  message: string,
  options: Array<Choice<T>>,
): Promise<T> {
  const result = await p.select<T>({
    message,
    // @clack/prompts types each option with a conditional type that
    // TypeScript cannot resolve for a generic T, so the cast is needed.
    options: options.map(([value, label, hint]) => ({ value, label, ...(hint ? { hint } : {}) })) as never,
  });
  return cancelled(result) as T;
}

/** Said on every multiple-choice question: Enter alone selects nothing. */
export const MULTISELECT_KEYS = "(space to select, enter to confirm)";

function multiselectMessage(message: string): string {
  return `${message} ${pc.dim(MULTISELECT_KEYS)}`;
}

/**
 * The hint for a tool choice: the description, or that the tool is not on
 * PATH, which would stop the install (the run can still go on without it).
 */
function toolHint(tool: string, description?: string): string | undefined {
  if (!findExecutable(tool)) return `${tool} is not installed; install it, or skip installing dependencies`;
  return description;
}

/** The highlighted option's hint: what the capability writes, from the catalog. */
function capabilityChoice(capability: ProCapability): Choice<ProCapability> {
  const [label, description] = PRO_CAPABILITY_DETAILS[capability] ?? [capability, ""];
  return [capability, label, description.replace(/\.$/, "")];
}

async function selectCapabilities(
  message: string,
  options: Array<Choice<ProCapability>>,
): Promise<ProCapability[]> {
  const result = await p.multiselect({
    message: multiselectMessage(message),
    options: options.map(([value, label, hint]) => ({ value, label, ...(hint ? { hint } : {}) })) as never,
    initialValues: options
      .map(([value]) => value)
      .filter((value) => recommendedProCapabilities.includes(value)),
    required: false,
  });
  return cancelled(result) as ProCapability[];
}

async function selectDeployments(projectType: ProjectType): Promise<DeploymentTarget[]> {
  const options: Array<{ value: DeploymentTarget; label: string }> = [];
  if (projectType !== "backend") {
    options.push({ value: "vercel", label: "Vercel" });
    options.push({ value: "netlify", label: "Netlify" });
  }
  if (projectType !== "frontend") {
    options.push({ value: "railway", label: "Railway" });
    options.push({ value: "render", label: "Render" });
  }
  options.push({ value: "docker", label: "Docker" });
  const result = await p.multiselect({
    message: multiselectMessage("Deployment targets"),
    options,
    required: false,
  });
  return cancelled(result) as DeploymentTarget[];
}

async function confirm(message: string, initialValue: boolean): Promise<boolean> {
  return cancelled(await p.confirm({ message, initialValue })) as boolean;
}

function cancelled<T>(value: T | symbol): T {
  if (p.isCancel(value)) {
    p.cancel("Operation cancelled");
    throw new Error("Operation cancelled");
  }
  return value as T;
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
