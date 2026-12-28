import { existsSync } from "node:fs";
import path from "node:path";
import type { Writable } from "node:stream";
import pc from "picocolors";
import { truncate as truncateText } from "../cli/text";
import { CAPABILITY_DETAILS, CAPABILITY_GROUPS, CONSTRAINTS, OptionValue, questionFor, AnswerKey } from "../cli/catalog";
import { recommendedCapabilities } from "../cli/answers";
import {
  Capability,
  CLOUD_PROVIDERS,
  REQUESTABLE_CAPABILITIES,
  resolveCapabilities,
  serverlessRefusal,
  ServerlessPlatform,
} from "../config/capabilities";
import { describeNameProblems, nameTargetsFor, suggestProjectName } from "../config/name";
import { PraxisConfig } from "../config/schema";
import {
  BackendKind,
  defaultTemplatesRoot,
  NotAvailableYetError,
  pendingEntry,
  resolveTemplate,
} from "../config/transition";
import { supportsUiTemplate, supportsUiTemplates, UI_STYLES, UiStyleId, unsupportedUiTemplateMessage } from "../ui/catalog";
import {
  answersToConfig,
  BuilderAnswers,
  frontendDeployment,
  hasBackend,
  hasFrontend,
  hasNodeParts,
  isServer,
  isServerless,
  needsCloud,
  RunChoices,
  serverResolved,
  sharesDocker,
} from "./answers";
import {
  ask,
  Choice,
  PromptCancelledError,
  PromptStreams,
  renderFixed,
  renderSection,
  renderWarning,
  Screen,
  SYMBOLS,
} from "./prompts";

/*
 * The interactive builder as a state machine over the answers (spec 4.1 and
 * 11.2). Each question is a step that knows when it applies and what it
 * offers given the answers so far. The machine always asks the first step
 * that applies and has no answer, or whose answer the other answers have made
 * invalid; an invalid answer is asked again with a note saying why. When no
 * step needs anything, the plan is shown, and any step can be changed from
 * there: later answers that are still valid are kept.
 *
 * Options the current answers rule out are shown disabled with the reason,
 * including the configurations this build cannot compose yet (the PENDING
 * list in config/transition.ts), instead of being offered and refused later.
 */

export type StepId = keyof BuilderAnswers | "database";

export interface BuilderContext {
  cwd: string;
  outDir?: string;
  run: RunChoices;
  /** The destination is inside a Git repository, so git init is skipped and not asked. */
  insideRepository: boolean;
  /** Whether a tool is on PATH, for the "not installed" hints. */
  hasTool(name: string): boolean;
  /** Why a module cannot be composed on a backend in this build, or undefined. */
  unavailable(moduleId: string, backend: BackendKind): string | undefined;
  /** Picks a landing-page template that ships for the framework (the gallery, or the terminal list). */
  chooseUiStyle(framework: string): Promise<UiStyleId>;
  /** --dry-run: the last question offers the dry run instead of creating. */
  dryRun?: boolean;
  /** Turns the answers into the configuration; validateConfig by default (throws for pending modules). */
  toConfig?(answers: BuilderAnswers, run: RunChoices): PraxisConfig;
}

/** Availability from the transition table: what resolveTemplate would refuse. */
export function templateAvailability(templatesRoot = defaultTemplatesRoot()): BuilderContext["unavailable"] {
  return (moduleId, backend) => {
    try {
      resolveTemplate(moduleId, backend, templatesRoot);
      return undefined;
    } catch (error) {
      if (error instanceof NotAvailableYetError) return pendingEntry(moduleId, backend)?.reason ?? error.message;
      throw error;
    }
  };
}

interface Step {
  id: StepId;
  /** The question's short name, used in "Change: <title>" and in notes. */
  title: string;
  applies(answers: BuilderAnswers, context: BuilderContext): boolean;
  /** What the question offers; `initial` is filled in by the machine unless set. */
  screen?(answers: BuilderAnswers, context: BuilderContext): Screen;
  /** A step without a question: the fixed value it shows. */
  fixed?(answers: BuilderAnswers): string;
  /** The option an answer corresponds to, when they differ (a template's style is the "template" option). */
  toChoice?(value: unknown, answers: BuilderAnswers): unknown;
  /** Turns the chosen option into the answer (the "template" option opens the gallery). */
  fromChoice?(choice: unknown, answers: BuilderAnswers, context: BuilderContext): Promise<unknown>;
  /** The answer as text, when the screen's labels do not say it. */
  describe?(answers: BuilderAnswers): string;
}

/* ---------------------------------------------------------------------------
 * Option helpers
 * ------------------------------------------------------------------------- */

function catalogValue(key: AnswerKey, value: string): OptionValue | undefined {
  return questionFor(key).values.find((item) => item.value === value);
}

/** A choice labelled and described from the options catalog (praxiflow options). */
function option(key: AnswerKey, value: string, extra: Partial<Choice> = {}): Choice {
  const found = catalogValue(key, value);
  return { value, label: found?.label ?? value, ...(found?.description ? { hint: found.description } : {}), ...extra };
}

function notAvailable(reason: string | undefined): string | undefined {
  return reason ? `Not available yet: ${reason}.` : undefined;
}

/** The backend modules are composed for, as far as the answers say. */
function backendKindOf(answers: BuilderAnswers): BackendKind {
  if (isServer(answers) && answers.stack) return answers.stack;
  if (isServerless(answers) && answers.platform) return answers.platform;
  return "none";
}

function firstUnavailable(context: BuilderContext, modules: readonly string[], backend: BackendKind): string | undefined {
  for (const id of modules) {
    const reason = context.unavailable(id, backend);
    if (reason) return reason;
  }
  return undefined;
}

/** The module a capability is composed as (spec 4.3). */
function capabilityModule(capability: Capability, answers: BuilderAnswers): string {
  switch (capability) {
    case "jwt-auth":
      return "auth.jwt";
    case "social-auth":
      return "auth.social";
    case "fine-grained-auth":
      return "auth.fine-grained";
    case "kubernetes":
      return "infra.kubernetes";
    case "terraform":
      return `infra.terraform.${answers.cloud ?? "aws"}`;
    default:
      return `capability.${capability}`;
  }
}

/** Every module a capability brings in, with what it implies. */
function capabilityModules(capability: Capability, answers: BuilderAnswers): string[] {
  const platform = isServerless(answers) ? answers.platform : undefined;
  const keep = platform ? (implied: Capability) => !serverlessRefusal(implied, platform) : undefined;
  const modules = resolveCapabilities([capability], keep).map((item) => capabilityModule(item, answers));
  if (modules.some((id) => id.startsWith("infra.terraform."))) modules.unshift("infra.terraform.shared");
  return modules;
}

function toolHint(context: BuilderContext, tool: string, description?: string): string | undefined {
  if (!context.hasTool(tool)) return `${tool} is not installed; install it, or skip installing dependencies (--no-install)`;
  return description;
}

/** The capability's description without the sentence about which flag chooses it. */
function capabilityHint(capability: Capability): string {
  return CAPABILITY_DETAILS[capability][1].replace(/\s*Chosen with [^.]*\.$/, "").replace(/\.$/, "");
}

const PLATFORM_LABELS: Record<ServerlessPlatform, string> = { convex: "Convex", supabase: "Supabase" };

/** A refusal reason from the catalog as a sentence: capitalised, ending in a full stop. */
function sentence(reason: string): string {
  const text = `${reason.charAt(0).toUpperCase()}${reason.slice(1)}`;
  return text.endsWith(".") ? text : `${text}.`;
}

interface ClerkOnPlatform {
  platform: ServerlessPlatform;
  frameworks: readonly string[];
  includesSocial: boolean;
  refusals: Partial<Record<Capability, string>>;
}

/**
 * What Clerk on the chosen serverless platform refuses, from the catalog's
 * constraints.clerkOnServerless (the validator's rules as data), or
 * undefined when the answers are not Clerk on a platform.
 */
function clerkOnPlatform(answers: BuilderAnswers): ClerkOnPlatform | undefined {
  if (!isServerless(answers) || answers.auth !== "clerk") return undefined;
  const platform = answers.platform ?? "convex";
  const rule = CONSTRAINTS.clerkOnServerless[platform] as Omit<ClerkOnPlatform, "platform">;
  return { platform, ...rule };
}

/** Why a framework cannot be used with Clerk on the chosen platform, or undefined. */
function clerkFrameworkRefusal(answers: BuilderAnswers, framework: string): string | undefined {
  const clerk = clerkOnPlatform(answers);
  if (!clerk || clerk.frameworks.includes(framework)) return undefined;
  const names = clerk.frameworks.map((item) => catalogValue("framework", item)?.label ?? item);
  return `Clerk on ${PLATFORM_LABELS[clerk.platform]} needs a frontend whose Clerk SDK hands its session to the ${PLATFORM_LABELS[clerk.platform]} client: ${names.join(" or ")}. Choose one, or ${PLATFORM_LABELS[clerk.platform]} Auth.`;
}

/* ---------------------------------------------------------------------------
 * The steps, in the order spec 4.1 asks them
 * ------------------------------------------------------------------------- */

function nameTargets(answers: BuilderAnswers) {
  const backend = isServer(answers)
    ? { architecture: "server", stack: answers.stack, capabilities: { resolved: serverResolved(answers) } }
    : isServerless(answers) ? { architecture: "serverless" } : undefined;
  return nameTargetsFor({
    shape: answers.shape ?? "frontend",
    ...(backend ? { backend } : {}),
    ...(hasFrontend(answers) ? { frontend: {} } : {}),
  } as never);
}

export function nameProblem(name: string, answers: BuilderAnswers, context: BuilderContext): string | undefined {
  if (!name) return "Project name is required";
  // The npm, Compose, Python, Kubernetes and Terraform rules apply once the answers bring them in.
  const problem = describeNameProblems(name, answers.shape ? nameTargets(answers) : ["directory"]);
  if (problem) return problem;
  // With --out the folder is fixed and was checked before the first question.
  if (context.outDir !== undefined) return undefined;
  if (existsSync(path.join(context.cwd, name))) {
    return `A folder named ${name} already exists here. Choose another name, or pass --out <folder>.`;
  }
  return undefined;
}

const CAPABILITY_GROUP_TITLES: ReadonlyArray<{ title: string; capabilities: readonly Capability[] }> = [
  ...CAPABILITY_GROUPS
    .filter((group) => group.id === "application" || group.id === "observability")
    .map((group) => ({ title: group.question, capabilities: group.capabilities })),
  {
    // Kubernetes and Terraform are the infrastructure question; what runs on them is listed here.
    title: "Deployment and reliability",
    capabilities: ["nginx", "autoscaling", "high-availability", "cloud-secrets", "edge-protection", "database-resilience", "disaster-recovery"],
  },
];

export const STEPS: readonly Step[] = [
  {
    id: "name",
    title: "Project name",
    applies: () => true,
    screen: (answers, context) => {
      const current = answers.name;
      const invalid = current !== undefined && nameProblem(current, answers, context) !== undefined;
      return {
        kind: "text",
        message: "Project name",
        placeholder: "my-app",
        ...(current ? { initial: invalid ? suggestProjectName(current) : current } : {}),
        validate: (value) => nameProblem(value, answers, context),
      };
    },
  },
  {
    id: "shape",
    title: "What you are building",
    applies: () => true,
    screen: () => ({
      kind: "select",
      message: "What are you building?",
      choices: [
        option("type", "fullstack", { recommended: true }),
        option("type", "backend", { label: "Backend only" }),
        option("type", "frontend", { label: "Frontend only" }),
      ],
    }),
  },
  {
    id: "architecture",
    title: "Architecture",
    applies: hasBackend,
    screen: (answers, context) => {
      const platformReasons = (["convex", "supabase"] as const).map((platform) =>
        firstUnavailable(context, [
          `serverless.${platform}`,
          ...(answers.shape === "fullstack" ? ["workspace.fullstack"] : []),
        ], platform));
      return {
        kind: "select",
        message: "Architecture",
        choices: [
          option("architecture", "server", { recommended: true }),
          option("architecture", "serverless", {
            disabled: platformReasons.every(Boolean) ? notAvailable(platformReasons[0]) : undefined,
          }),
        ],
      };
    },
  },
  {
    id: "stack",
    title: "Language and framework",
    applies: isServer,
    screen: (answers, context) => ({
      kind: "select",
      message: "Language and framework",
      choices: (["express", "django", "gin"] as const).map((stack) =>
        option("stack", stack, {
          recommended: stack === "express",
          disabled: notAvailable(firstUnavailable(context, [
            `server.${stack}`,
            ...(answers.shape === "fullstack" ? ["workspace.fullstack"] : []),
          ], stack)),
        })),
    }),
  },
  {
    id: "database",
    title: "Database",
    applies: isServer,
    fixed: () => "PostgreSQL (the only server database)",
  },
  {
    id: "platform",
    title: "Platform",
    applies: isServerless,
    screen: (answers, context) => ({
      kind: "select",
      message: "Serverless platform",
      choices: (["convex", "supabase"] as const).map((platform) =>
        option("platform", platform, {
          recommended: platform === "convex",
          disabled: notAvailable(firstUnavailable(context, [
            `serverless.${platform}`,
            ...(answers.shape === "fullstack" ? ["workspace.fullstack"] : []),
          ], platform)),
        })),
    }),
  },
  {
    id: "auth",
    title: "Authentication",
    applies: (answers) => isServer(answers) || isServerless(answers),
    screen: (answers, context) => {
      const backend = backendKindOf(answers);
      if (isServerless(answers)) {
        const platform = answers.platform ?? "convex";
        return {
          kind: "select",
          message: "Authentication",
          choices: CONSTRAINTS.authProviders.serverless.map((provider) =>
            provider === "platform"
              ? option("auth", provider, {
                label: `${PLATFORM_LABELS[platform]} Auth`,
                hint: `Sign-in from the platform itself (${PLATFORM_LABELS[platform]} Auth).`,
                recommended: true,
              })
              : option("auth", provider, { disabled: notAvailable(context.unavailable(`auth.${provider}`, backend)) })),
        };
      }
      const modules: Record<string, string | undefined> = { jwt: "auth.jwt", clerk: "auth.clerk", supabase: "auth.supabase" };
      return {
        kind: "select",
        message: "Authentication",
        choices: CONSTRAINTS.authProviders.server.map((provider) =>
          option("auth", provider, {
            ...(provider === "jwt" ? { recommended: true, hint: "Email and password accounts in your database, with JWT tokens." } : {}),
            ...(provider === "supabase" ? { hint: "Hosted sign-in from Supabase; needs a Supabase project." } : {}),
            disabled: modules[provider] ? notAvailable(context.unavailable(modules[provider]!, backend)) : undefined,
          })),
      };
    },
  },
  {
    id: "authOptions",
    title: "Authentication options",
    applies: (answers) => isServer(answers) || isServerless(answers),
    screen: (answers, context) => {
      const backend = backendKindOf(answers);
      const clerk = clerkOnPlatform(answers);
      const hosted = (isServer(answers) && (answers.auth === "clerk" || answers.auth === "supabase"))
        || Boolean(clerk?.includesSocial);
      const hostedName = answers.auth === "clerk" ? "Clerk" : "Supabase Auth";
      const fineGrainedRefusal = clerk?.refusals["fine-grained-auth"];
      return {
        kind: "checklist",
        message: "Authentication options",
        initial: [],
        choices: [
          option("authOptions", "social", {
            hint: "Google, GitHub and other OAuth providers.",
            disabled: hosted
              ? `${hostedName} includes social sign-in${clerk ? ": turn on the connections in the Clerk dashboard" : ""}.`
              : notAvailable(context.unavailable("auth.social", backend)),
          }),
          option("authOptions", "fine-grained", {
            hint: "Roles and per-object permissions.",
            disabled: isServer(answers) && answers.auth !== "jwt"
              ? "Fine-grained permissions build on the built-in JWT accounts: choose JWT (built-in) authentication."
              : fineGrainedRefusal
                ? sentence(fineGrainedRefusal)
                : notAvailable(context.unavailable("auth.fine-grained", backend)),
          }),
        ],
      };
    },
  },
  {
    id: "capabilities",
    title: "Capabilities",
    applies: (answers) => isServer(answers) || isServerless(answers),
    screen: (answers, context) => {
      const backend = backendKindOf(answers);
      const platform = isServerless(answers) ? answers.platform : undefined;
      const clerk = clerkOnPlatform(answers);
      const choices: Choice[] = [];
      for (const group of CAPABILITY_GROUP_TITLES) {
        for (const capability of group.capabilities) {
          if (!REQUESTABLE_CAPABILITIES.includes(capability)) continue;
          const refusal = (platform ? serverlessRefusal(capability, platform) : undefined) ?? clerk?.refusals[capability];
          choices.push({
            value: capability,
            label: CAPABILITY_DETAILS[capability][0],
            hint: capabilityHint(capability),
            group: group.title,
            recommended: !platform && recommendedCapabilities().includes(capability),
            disabled: refusal
              ? sentence(refusal)
              : notAvailable(firstUnavailable(context, capabilityModules(capability, answers), backend)),
          });
        }
      }
      return { kind: "checklist", message: "Capabilities", choices, initial: [] };
    },
  },
  {
    id: "infrastructure",
    title: "Infrastructure",
    applies: isServer,
    screen: (answers, context) => {
      const backend = backendKindOf(answers);
      return {
        kind: "select",
        message: "Infrastructure",
        choices: [
          option("infrastructure", "compose", { recommended: true, label: "Docker Compose" }),
          option("infrastructure", "kubernetes", {
            disabled: notAvailable(context.unavailable("infra.kubernetes", backend)),
          }),
          option("infrastructure", "terraform", {
            hint: "A managed cluster and database through Terraform, with its Kubernetes manifests; asks for a cloud next.",
            disabled: notAvailable(firstUnavailable(context, capabilityModules("terraform", answers), backend)),
          }),
        ],
      };
    },
  },
  {
    id: "cloud",
    title: "Terraform cloud",
    applies: needsCloud,
    screen: (answers, context) => ({
      kind: "select",
      message: "Terraform cloud",
      choices: CLOUD_PROVIDERS.map((cloud) =>
        option("cloud", cloud, {
          disabled: notAvailable(context.unavailable(`infra.terraform.${cloud}`, backendKindOf(answers))),
        })),
    }),
  },
  {
    id: "environments",
    title: "Environments",
    applies: isServerless,
    screen: () => ({
      kind: "checklist",
      message: "Environments",
      initial: [],
      choices: [
        option("environments", "dev", { locked: true, hint: "Local and shared development." }),
        option("environments", "prod", { locked: true, hint: "Production." }),
        option("environments", "preview", { hint: "Per-branch preview deployments." }),
      ],
    }),
  },
  {
    id: "backendDeploy",
    title: "Backend deploy targets",
    applies: isServer,
    screen: (answers, context) => ({
      kind: "checklist",
      message: "Backend deploy targets",
      initial: [],
      choices: (["docker", "railway", "render"] as const).map((target) =>
        option("deploy", target, {
          recommended: target === "docker",
          hint: {
            docker: "A production image and Compose file for any host.",
            railway: "Railway config: migrations before each deploy, readiness check.",
            render: "A Render blueprint: migrations before each deploy, readiness check.",
          }[target],
          disabled: target === "railway" && !hasFrontend(answers) && (answers.stack === "django" || answers.stack === "gin")
            ? "Railway's project file (.railway/railway.ts) runs on Node, which a Django or Gin backend on its own does not have; choose Render or Docker, or a full-stack project."
            : notAvailable(context.unavailable(`deployment.${target}`, backendKindOf(answers))),
        })),
    }),
  },
  {
    id: "framework",
    title: "Frontend framework",
    applies: hasFrontend,
    screen: (answers, context) => ({
      kind: "select",
      message: "Frontend framework",
      choices: (["next", "vite", "vue", "astro", "angular"] as const).map((framework) =>
        option("framework", framework, {
          recommended: framework === "next",
          disabled: clerkFrameworkRefusal(answers, framework)
            ?? notAvailable(context.unavailable(`frontend.${framework}`, backendKindOf(answers))),
        })),
    }),
  },
  {
    id: "language",
    title: "Frontend language",
    applies: hasFrontend,
    screen: (answers) => ({
      kind: "select",
      message: "Frontend language",
      choices: [
        option("language", "typescript", { recommended: true }),
        option("language", "javascript", {
          hint: "Plain JavaScript, no type checking.",
          disabled: answers.framework === "angular" ? "Angular is TypeScript only." : undefined,
        }),
      ],
    }),
  },
  {
    id: "design",
    title: "Design",
    applies: (answers) => hasFrontend(answers) && supportsUiTemplates(answers.framework),
    screen: (answers) => ({
      kind: "select",
      message: "Design",
      choices: [
        { value: "starter", label: "Starter page", hint: "A plain Tailwind + shadcn/ui page to build on.", recommended: true },
        { value: "template", label: "Landing-page template", hint: "Choose one in the browser gallery or here.", tagged: true },
        // A template chosen for another framework: shown disabled, so the question is asked again with the reason.
        ...(templateElsewhere(answers)
          ? [{ value: "elsewhere", label: `${UI_STYLES.find((style) => style.id === answers.design)?.label ?? answers.design} template`, disabled: `${unsupportedUiTemplateMessage(String(answers.design), answers.framework)}.` }]
          : []),
      ],
    }),
    toChoice: (value, answers) => (value === undefined || value === "starter" ? value : templateElsewhere(answers) ? "elsewhere" : "template"),
    fromChoice: async (choice, answers, context) => (choice === "template" ? context.chooseUiStyle(answers.framework ?? "") : "starter"),
    describe: (answers) =>
      answers.design && answers.design !== "starter"
        ? `${UI_STYLES.find((style) => style.id === answers.design)?.label ?? answers.design} template`
        : "Starter page",
  },
  {
    id: "frontendDeploy",
    title: "Frontend deploy targets",
    applies: hasFrontend,
    screen: (answers, context) => ({
      kind: "checklist",
      message: "Frontend deploy targets",
      initial: [],
      choices: (["vercel", "netlify", "docker"] as const).map((target) => {
        const pending = notAvailable(context.unavailable(`deployment.${target}`, backendKindOf(answers)));
        if (target === "docker" && !pending && sharesDocker(answers)) {
          // One Docker choice covers both sides of a full-stack server project.
          return answers.backendDeploy?.includes("docker")
            ? option("deploy", target, { locked: true, hint: "Written for both sides; chosen under Backend deploy targets." })
            : option("deploy", target, {
                disabled: "Docker images cover both sides of a full-stack project in this build: choose Docker under Backend deploy targets.",
              });
        }
        return option("deploy", target, {
          recommended: target === "docker",
          hint: {
            vercel: "Vercel project configuration.",
            netlify: "Netlify build configuration.",
            docker: "A production image for the frontend.",
          }[target],
          disabled: pending,
        });
      }),
    }),
    // Docker on a full-stack server project is the backend answer's, not this one's.
    fromChoice: async (choice, answers) =>
      sharesDocker(answers) ? (choice as string[]).filter((target) => target !== "docker") : choice,
    describe: (answers) => {
      const targets = frontendDeployment(answers);
      const labels = targets.map((target) => catalogValue("deploy", target)?.label ?? target);
      return labels.length ? labels.join(", ") : "none";
    },
  },
  {
    id: "packageManager",
    title: "Package manager",
    applies: hasNodeParts,
    screen: (_answers, context) => ({
      kind: "select",
      message: "Package manager",
      choices: [
        option("packageManager", "npm", { recommended: true, hint: toolHint(context, "npm", "Ships with Node.js.") }),
        option("packageManager", "pnpm", { hint: toolHint(context, "pnpm", "Fast and disk-efficient.") }),
        option("packageManager", "yarn", { hint: toolHint(context, "yarn", "Yarn 1 (classic) only.") }),
        option("packageManager", "bun", { hint: toolHint(context, "bun", "The Bun runtime's package manager.") }),
      ],
    }),
  },
  {
    id: "install",
    title: "Install dependencies",
    applies: (answers, context) => context.run.installDependencies,
    screen: (answers) => ({ kind: "confirm", message: `Install dependencies? (${installCommandText(answers)})`, initial: true }),
  },
  {
    id: "git",
    title: "Git repository",
    applies: (answers, context) => context.run.initializeGit && !context.insideRepository,
    screen: () => ({ kind: "confirm", message: "Initialize a Git repository?", initial: true }),
  },
];

/** The command the install step runs, for the install question. */
export function installCommandText(answers: BuilderAnswers): string {
  if (!hasNodeParts(answers)) return answers.stack === "django" ? "pdm install" : "go mod tidy";
  const pm = answers.packageManager ?? "npm";
  return pm === "yarn" ? "yarn" : `${pm} install`;
}

/* ---------------------------------------------------------------------------
 * The machine
 * ------------------------------------------------------------------------- */

function answerOf(answers: BuilderAnswers, id: StepId): unknown {
  return (answers as Record<string, unknown>)[id];
}

function setAnswer(answers: BuilderAnswers, id: StepId, value: unknown): void {
  (answers as Record<string, unknown>)[id] = value;
}

function listText(labels: readonly string[]): string {
  if (labels.length <= 1) return labels.join("");
  return `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
}

/** A template answer that does not ship for the framework now chosen. */
function templateElsewhere(answers: BuilderAnswers): boolean {
  return typeof answers.design === "string" && answers.design !== "starter" && !supportsUiTemplate(answers.design, answers.framework);
}

/** Why the step's answer is no longer valid with the other answers, as a note; undefined when it is. */
export function invalidReason(
  step: Step,
  answers: BuilderAnswers,
  context: BuilderContext,
  /** Labels of options seen earlier, for an answer the screen no longer lists. */
  seen: ReadonlyMap<string, string> = new Map(),
): string | undefined {
  if (!step.screen) return undefined;
  const value = answerOf(answers, step.id);
  if (value === undefined) return undefined;
  const screen = step.screen(answers, context);
  const shown = step.toChoice ? step.toChoice(value, answers) : value;
  switch (screen.kind) {
    case "text": {
      const problem = screen.validate(String(shown));
      return problem ? `${step.title}: asked again. ${problem}` : undefined;
    }
    case "confirm":
      return undefined;
    case "select": {
      const choice = screen.choices.find((item) => item.value === shown);
      if (choice && !choice.disabled) return undefined;
      return `${step.title}: asked again because ${choice?.label ?? seen.get(`${step.id}:${String(shown)}`) ?? String(shown)} is no longer available. ${choice?.disabled ?? ""}`.trim();
    }
    case "checklist": {
      const values = Array.isArray(shown) ? (shown as string[]) : [];
      const bad = values
        .map((item) => ({ item, choice: screen.choices.find((choice) => choice.value === item) }))
        .filter(({ choice }) => !choice || choice.disabled);
      if (bad.length === 0) return undefined;
      const labels = bad.map(({ item, choice }) => choice?.label ?? seen.get(`${step.id}:${item}`) ?? item);
      const reason = bad.find(({ choice }) => choice?.disabled)?.choice?.disabled ?? "";
      return `${step.title}: asked again because ${listText(labels)} ${labels.length === 1 ? "is" : "are"} no longer available. ${reason}`.trim();
    }
  }
}

/** The screen as asked, with the starting answer: the current one where valid, else the recommended one. */
function screenToAsk(step: Step, answers: BuilderAnswers, context: BuilderContext): Screen {
  const screen = step.screen!(answers, context);
  const value = answerOf(answers, step.id);
  const current = step.toChoice ? step.toChoice(value, answers) : value;
  switch (screen.kind) {
    case "select": {
      const enabled = screen.choices.filter((choice) => !choice.disabled);
      const initial = enabled.find((choice) => choice.value === current)?.value
        ?? enabled.find((choice) => choice.recommended)?.value
        ?? enabled[0]?.value;
      return { ...screen, ...(initial !== undefined ? { initial } : {}) };
    }
    case "checklist": {
      const enabled = screen.choices.filter((choice) => !choice.disabled);
      const initial = Array.isArray(current)
        ? (current as string[]).filter((item) => enabled.some((choice) => choice.value === item))
        : enabled.filter((choice) => choice.recommended).map((choice) => choice.value);
      return { ...screen, initial };
    }
    case "confirm":
      return { ...screen, initial: typeof current === "boolean" ? current : screen.initial };
    case "text":
      return screen;
  }
}

/** The answer as text, for the "Change" menu. */
export function describeAnswer(step: Step, answers: BuilderAnswers, context: BuilderContext): string {
  if (step.describe) return step.describe(answers);
  const value = answerOf(answers, step.id);
  if (!step.screen) return step.fixed?.(answers) ?? "";
  const screen = step.screen(answers, context);
  switch (screen.kind) {
    case "text":
      return String(value ?? "");
    case "confirm":
      return value ? "Yes" : "No";
    case "select":
      return screen.choices.find((choice) => choice.value === value)?.label ?? String(value ?? "");
    case "checklist": {
      const values = Array.isArray(value) ? (value as string[]) : [];
      const labels = screen.choices.filter((choice) => values.includes(choice.value)).map((choice) => choice.label);
      return labels.length ? labels.join(", ") : "none";
    }
  }
}

/** Where the builder shows its questions and the plan. */
export interface BuilderIO {
  /** Asks one question; throws PromptCancelledError when the person cancels. `rail` places it among the questions. */
  ask(screen: Screen, step: StepId | "action", rail?: StepRail): Promise<unknown>;
  /** A step that needs no answer (Database: PostgreSQL). */
  fixed(title: string, value: string): void;
  /** A note, such as why a question is asked again. */
  warn(message: string): void;
  /** A titled block: the plan. */
  show(title: string, lines: readonly string[]): void;
  /** Closes the frame when the run stops at the plan ("Nothing was written."). */
  cancel?(message: string): void;
}

/**
 * Where a question stands among the questions of the whole run, projected by
 * taking each question still to come at its starting answer. The total can
 * change when an answer opens or closes questions.
 */
export interface StepRail {
  /** 1-based position of this question. */
  index: number;
  total: number;
  title: string;
  /** The next question's title, if any. */
  next?: string;
}

/** The questions that apply now, in order: what the rail counts. */
export function stepRail(id: StepId, answers: BuilderAnswers, context: BuilderContext): StepRail | undefined {
  const asked = projectedSteps(answers, context);
  const position = asked.findIndex((step) => step.id === id);
  if (position < 0) return undefined;
  return { index: position + 1, total: asked.length, title: asked[position].title, next: asked[position + 1]?.title };
}

/** The questions the run asks if every open one keeps its starting answer. */
function projectedSteps(answers: BuilderAnswers, context: BuilderContext): Step[] {
  const projected: BuilderAnswers = { ...answers };
  try {
    for (let round = 0; round < STEPS.length; round += 1) {
      const open = STEPS.find((step) => step.screen && step.applies(projected, context) && answerOf(projected, step.id) === undefined);
      if (!open) break;
      const screen = screenToAsk(open, projected, context);
      const initial = screen.kind === "text" ? screen.initial ?? "" : screen.initial;
      setAnswer(projected, open.id, initial ?? (screen.kind === "checklist" ? [] : ""));
    }
  } catch {
    // A projection the screens cannot describe: count what applies now.
    return STEPS.filter((step) => step.screen && step.applies(answers, context));
  }
  return STEPS.filter((step) => step.screen && step.applies(projected, context));
}

/** The rail as one line: "Step 3 of 9 · Architecture · next: Language and framework". */
export function formatStepRail(rail: StepRail): string {
  return `Step ${rail.index} of ${rail.total} · ${rail.title}${rail.next ? ` · next: ${rail.next}` : ""}`;
}

/** The person chose not to create the project at the plan screen. */
export class BuilderDeclinedError extends Error {
  constructor() {
    super("Operation cancelled");
    this.name = "BuilderDeclinedError";
  }
}

export interface BuilderResult {
  answers: BuilderAnswers;
  config: PraxisConfig;
}

/** Plan lines for a configuration (a dry composition); throws when it cannot be composed. */
export type Planner = (config: PraxisConfig) => Promise<readonly string[]>;

function stepById(id: string): Step {
  const step = STEPS.find((item) => item.id === id);
  if (!step) throw new Error(`unknown builder step ${id}`);
  return step;
}

/** The plan screen's question: create, change any answer, or stop. */
export function actionScreen(answers: BuilderAnswers, context: BuilderContext, canCreate: boolean): Screen {
  const changes: Choice[] = STEPS
    .filter((step) => step.screen && step.applies(answers, context) && answerOf(answers, step.id) !== undefined)
    .map((step) => ({ value: `change:${step.id}`, label: `Change: ${step.title}`, hint: describeAnswer(step, answers, context) }));
  return {
    kind: "select",
    message: context.dryRun ? "Finish the dry run?" : "Create this project?",
    inline: true,
    initial: canCreate ? "create" : changes[0]?.value ?? "cancel",
    choices: [
      {
        value: "create",
        label: context.dryRun ? "Yes, show the dry run (nothing is written)" : "Yes, create it",
        recommended: true,
        ...(canCreate ? {} : { disabled: "Change an answer first: this combination cannot be created." }),
      },
      ...changes,
      { value: "cancel", label: "No, stop here", hint: "nothing is written" },
    ],
  };
}

/**
 * Runs the builder until the person creates the project (or the dry run)
 * from the plan screen. `initial` holds answers given up front (the project
 * name from the command line); they are checked like any other answer.
 */
export async function runBuilder(
  initial: BuilderAnswers,
  context: BuilderContext,
  io: BuilderIO,
  planner: Planner,
): Promise<BuilderResult> {
  const answers: BuilderAnswers = { ...initial };
  const shown = new Set<StepId>();

  const seen = new Map<string, string>();
  const askStep = async (step: Step, withRail = false) => {
    const screen = screenToAsk(step, answers, context);
    if (screen.kind === "select" || screen.kind === "checklist") {
      for (const item of screen.choices) seen.set(`${step.id}:${item.value}`, item.label);
    }
    const rail = withRail ? stepRail(step.id, answers, context) : undefined;
    const choice = rail ? await io.ask(screen, step.id, rail) : await io.ask(screen, step.id);
    setAnswer(answers, step.id, step.fromChoice ? await step.fromChoice(choice, answers, context) : choice);
  };

  // Ask the first step that applies and needs an answer, until none does.
  const fill = async () => {
    for (;;) {
      let next: { step: Step; note?: string } | undefined;
      for (const step of STEPS) {
        if (!step.applies(answers, context)) {
          shown.delete(step.id);
          continue;
        }
        if (step.fixed) {
          if (!shown.has(step.id)) {
            next = { step };
            break;
          }
          continue;
        }
        if (answerOf(answers, step.id) === undefined) {
          next = { step };
          break;
        }
        const note = invalidReason(step, answers, context, seen);
        if (note) {
          next = { step, note };
          break;
        }
      }
      if (!next) return;
      if (next.step.fixed) {
        io.fixed(next.step.title, next.step.fixed(answers));
        shown.add(next.step.id);
        continue;
      }
      if (next.note) io.warn(next.note);
      await askStep(next.step, true);
    }
  };

  for (;;) {
    await fill();
    let config: PraxisConfig | undefined;
    try {
      config = (context.toConfig ?? answersToConfig)(answers, context.run);
      io.show("Plan", await planner(config));
    } catch (error) {
      if (error instanceof PromptCancelledError) throw error;
      config = undefined;
      io.warn(`This project cannot be created as answered: ${error instanceof Error ? error.message : String(error)}`);
    }
    const action = String(await io.ask(actionScreen(answers, context, config !== undefined), "action"));
    if (action === "create" && config) return { answers, config };
    if (action === "cancel") throw new BuilderDeclinedError();
    await askStep(stepById(action.replace(/^change:/, "")));
  }
}

/** The builder at a terminal: questions, notes and the plan drawn in the @clack/prompts frame. */
export function terminalIO(streams: PromptStreams = {}): BuilderIO {
  const output: Writable = streams.output ?? process.stdout;
  const width = streams.width ?? Math.min(process.stdout.columns || 80, 100);
  return {
    async ask(screen, _step, rail) {
      if (rail) output.write(`${pc.gray(SYMBOLS.bar)}\n${pc.gray(SYMBOLS.bar)}  ${pc.dim(truncateText(formatStepRail(rail), width - 3))}\n`);
      try {
        return await ask(screen, streams);
      } catch (error) {
        if (error instanceof PromptCancelledError) output.write(`${pc.gray(SYMBOLS.barEnd)}  ${pc.red("Operation cancelled")}\n\n`);
        throw error;
      }
    },
    fixed: (title, value) => output.write(renderFixed(title, value)),
    warn: (message) => output.write(renderWarning(message, width)),
    show: (title, lines) => output.write(renderSection(title, lines)),
    cancel: (message) => output.write(`${pc.gray(SYMBOLS.barEnd)}  ${pc.red(message)}\n\n`),
  };
}
