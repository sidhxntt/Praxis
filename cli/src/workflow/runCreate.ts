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

export interface CreateDependencies {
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
  // pipes and --config runs get plain lines without ANSI codes.
  const framed = context.interactive && command.mode !== "config";
  const reporter = dependencies.reporter ?? (framed ? interactiveReporter() : plainReporter());
  const cwd = path.resolve(dependencies.cwd ?? process.cwd());
  const session: CreateSession = { interactive: context.interactive, reporter, cwd };

  if (framed) await dependencies.showSplash("Welcome to Praxis ⚡️🚀");
  reporter.intro("Praxis Flow composable builder");
  assertDestinationUsable(command, cwd);
  const config = await dependencies.resolveConfig(command, session);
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
    const { config: loaded, notes } = await readConfigFile(command.configPath!);
    for (const message of notes) session.reporter.warn(message);
    return validateConfig({
      ...loaded,
      ...(command.projectName ? { name: command.projectName } : {}),
      ...runTime,
    });
  }

  let name = await askName(command, session);
  if (command.mode === "quick") {
    name = await ensureNameFits(name, nameTargetsFor({ projectType: "fullstack" }), command, session);
    return { ...quickConfig(name), ...runTime };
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
  const result = await p.select({
    message,
    options: options.map(([value, label]) => ({ value, label })),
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
