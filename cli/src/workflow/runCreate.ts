import * as p from "@clack/prompts";
import { existsSync } from "node:fs";
import path from "node:path";
import { CreateCommand } from "../cli/command";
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
import { generateProject, GenerateOptions } from "../generator/generate";
import { findGitRoot } from "../generator/environment";
import { answersToConfig, proAnswersToConfig } from "./answers";
import { proNextSteps } from "./proNextSteps";
import { interactiveReporter, plainReporter, Reporter } from "./reporter";
import { showWelcome } from "./welcome";
import { resolveUiStyle } from "../ui/resolveUi";
import { supportsUiTemplates, UI_STYLES } from "../ui/catalog";
import { applyAnswers, hasAnswers } from "../cli/answers";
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
  reporter.intro("Praxis Flow composable builder");
  assertDestinationUsable(command, cwd);
  const config = await dependencies.resolveConfig(command, session);
  if (command.dryRun || command.json) {
    await reportForAgents(command, config, cwd, reporter, warnings, dependencies.write);
    return;
  }
  reporter.start(`Generating ${config.name}`);
  try {
    const destination = await dependencies.generate(config, {
      cwd,
      outDir: command.outDir,
      onNote: (message) => reporter.info(message),
    });
    reporter.stop("Project generated");
    reporter.note(nextSteps(config, destination), "Next steps");
    reporter.outro("Happy building ✨");
  } catch (error) {
    reporter.stop(
      error instanceof Error && error.name === "PostGenerateError"
        ? "Project generated, but setup did not finish"
        : "Generation failed",
    );
    throw error;
  }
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
    ["fullstack", "Fullstack"],
    ["frontend", "Frontend"],
    ["backend", "Backend"],
    ["pro-backend", "Production Backend (Pro)"],
  ]);
  if (projectType === "pro-backend") {
    return resolveProAnswers(name, command, session);
  }
  name = await ensureNameFits(name, nameTargetsFor({ projectType }), command, session);
  let language = await select<Language>("Language", [
    ["typescript", "TypeScript"],
    ["javascript", "JavaScript"],
  ]);
  let frontendFramework: FrontendFramework | undefined;
  if (projectType !== "backend") {
    while (!frontendFramework) {
      const candidate = await select<FrontendFramework>("Frontend framework", [
        ["next", "Next.js"],
        ["vite", "Vite (React)"],
        ["vue", "Vue"],
        ["astro", "Astro"],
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
  const database = projectType === "frontend"
    ? undefined
    : await select<Database>("Database", [
        ["postgres", "PostgreSQL"],
        ["mongo", "MongoDB"],
        ["none", "None"],
      ]);
  const authOptions: Array<[AuthProvider, string]> = [
    ...(database === "none" ? [] : [["self-hosted", "Self-hosted"]] as Array<[AuthProvider, string]>),
    ["clerk", "Clerk"],
    ["supabase", "Supabase Auth"],
    ["none", "None"],
  ];
  const auth = projectType === "frontend"
    ? undefined
    : await select<AuthProvider>("Authentication", authOptions);
  const cache = projectType === "frontend"
    ? undefined
    : await select<CacheProvider>("Cache", [
        ["redis", "Redis"],
        ["memcached", "Memcached"],
        ["none", "None"],
      ]);
  const deployment = await selectDeployments(projectType);
  const packageManager = await select<PackageManager>("Package manager", [
    ["npm", "npm"],
    ["pnpm", "pnpm"],
    ["yarn", "Yarn"],
    ["bun", "Bun"],
  ]);
  const installDependencies = command.installDependencies
    ? await confirm("Install dependencies?", true)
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
    ["python-django", "Python + Django/DRF"],
    ["go-gin", "Go + Gin"],
  ]);
  const authentication = await selectCapabilities(
    "Authentication and access",
    [
      ["jwt-auth", "JWT authentication"],
      ["social-auth", "Social authentication"],
      ["fine-grained-auth", "Fine-grained authorization"],
    ],
  );
  const application = await selectCapabilities("Application services", [
    ["redis-cache", "Redis caching"],
    ["background-jobs", "Background jobs"],
    ["scheduled-jobs", "Scheduled jobs"],
    ["email-tasks", "Asynchronous email"],
    ["object-storage", "Object storage"],
    ["search", "Elasticsearch search"],
    ["realtime", "Realtime WebSockets"],
    ["kafka", "Kafka event streaming"],
    ["feature-flags", "Feature flags"],
    ["seed-data", "Development seed data"],
  ]);
  const observability = await selectCapabilities(
    "Observability and operations",
    [
      ["sentry", "Sentry error monitoring"],
      ["prometheus", "Prometheus metrics"],
      ["opentelemetry", "OpenTelemetry tracing"],
      ["elk", "ELK log aggregation"],
      ["synthetic-monitoring", "Synthetic uptime checks"],
      ["load-testing", "Load testing"],
      ["compliance-audit", "Compliance audit controls"],
    ],
  );
  const deployment = await selectCapabilities("Deployment and reliability", [
    ["nginx", "Nginx reverse proxy"],
    ["kubernetes", "Kubernetes"],
    [
      "terraform",
      "Terraform managed cloud (adds Kubernetes, autoscaling, high availability, cloud secrets, edge protection, database resilience)",
    ],
  ]);
  // Reliability capabilities are offered only where they write something: Kubernetes ones once
  // Kubernetes is chosen, and cloud disaster recovery once Terraform is chosen.
  const reliability = deployment.includes("terraform")
    ? await selectCapabilities("Cloud reliability", [
        ["disaster-recovery", "Multi-region disaster recovery (backup and image replication)"],
      ])
    : deployment.includes("kubernetes")
      ? await selectCapabilities("Kubernetes reliability", [
          ["autoscaling", "Autoscaling (HorizontalPodAutoscaler)"],
          ["high-availability", "High availability (replicas, zone spread, disruption budget)"],
          ["cloud-secrets", "Cloud secrets (External Secrets Operator)"],
        ])
      : [];
  const capabilities = [
    ...authentication,
    ...application,
    ...observability,
    ...deployment,
    ...reliability,
  ];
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
    ? await confirm("Install dependencies?", true)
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

async function select<T extends string>(
  message: string,
  options: Array<[T, string]>,
): Promise<T> {
  const result = await p.select<T>({
    message,
    // @clack/prompts types each option with a conditional type that
    // TypeScript cannot resolve for a generic T, so the cast is needed.
    options: options.map(([value, label]) => ({ value, label })) as never,
  });
  return cancelled(result) as T;
}

async function selectCapabilities(
  message: string,
  options: Array<[ProCapability, string]>,
): Promise<ProCapability[]> {
  const result = await p.multiselect({
    message,
    options: options.map(([value, label]) => ({ value, label })) as never,
    initialValues: options
      .map(([value]) => value)
      .filter((value) => recommendedProCapabilities.includes(value)),
    required: false,
  });
  return cancelled(result) as ProCapability[];
}

async function selectDeployments(projectType: ProjectType): Promise<DeploymentTarget[]> {
  const options: Array<{ value: DeploymentTarget; label: string }> = [];
  if (projectType !== "backend") options.push({ value: "vercel", label: "Vercel" });
  if (projectType !== "frontend") {
    options.push({ value: "railway", label: "Railway" });
    options.push({ value: "render", label: "Render" });
  }
  options.push({ value: "docker", label: "Docker" });
  const result = await p.multiselect({
    message: "Deployment targets",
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

function nextSteps(config: PraxisConfig, destination: string): string {
  const relative = path.relative(process.cwd(), destination);
  const commands = [`cd ${relative}`];
  if (config.projectType === "pro-backend") {
    return [...commands, ...proNextSteps(config)].join("\n");
  }
  return [...commands, ...flowSteps(config, destination)].join("\n");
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
  if (config.backend) {
    copyEnv(backendDir);
    if (config.backend.auth === "self-hosted") {
      steps.push(`# set JWT_SECRET in ${backendDir === "." ? "" : "backend/"}.env (32+ random characters)`);
    }
  }
  if (!config.installDependencies) steps.push(`${pm} install`);
  const database = config.backend?.database;
  if (database && database !== "none") {
    const script = database === "postgres" ? "db:migrate" : "db:push";
    steps.push(
      backendDir === "."
        ? `${pm} run ${script}`
        : `cd backend && ${pm} run ${script} && cd ..`,
    );
  }
  // In a fullstack workspace the root `dev` script starts the backend and the frontend together.
  steps.push(`${pm} run dev`);
  return steps;
}
