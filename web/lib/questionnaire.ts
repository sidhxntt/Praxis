/**
 * The website's questionnaire, built from the CLI's own catalog.
 *
 * `cli-options.json` is exactly the output of `praxiflow options --json`
 * (schema version 4; regenerate it with `npm run build:cli && npm run
 * web:options`). Questions, values, labels, descriptions, capability groups,
 * implications, platform refusals and the "not available yet" list all come
 * from it. The steps follow the builder's question flow (spec 4.1): what you
 * are building, the architecture, the server stack or serverless platform,
 * authentication, capabilities, infrastructure and cloud, environments, the
 * frontend, deploy targets and the package manager. The command they produce
 * uses the 2.0 flags only.
 *
 * One rule exists in the catalog only as prose (`rules`); it is written out
 * once below, in PROSE_RULES, next to the sentence it comes from.
 * cli/tests/cli/webQuestionnaire.test.ts fails when the file differs from
 * the CLI or when one of those sentences changes, checks that every command
 * the steps can produce is one the CLI accepts with the same choices (in
 * process, and through the built CLI's `--dry-run --json`), and that every
 * choice they disable is one the CLI rejects.
 */
import options from "./cli-options.json";

interface CatalogValue {
  value: string;
  label: string;
  description: string;
  deprecated?: string;
  /** A landing-page template: the frameworks it ships for. */
  frameworks?: string[];
}

interface CatalogQuestion {
  key: string;
  flag: string;
  configPath: string;
  question: string;
  appliesTo: string[];
  architectures?: string[];
  multiple: boolean;
  default: string;
  deprecated?: string;
  values: CatalogValue[];
}

interface CapabilityGroup {
  id: string;
  question: string;
  capabilities: string[];
  offeredWhen?: { selected: string; notSelected?: string[] };
}

interface Constraints {
  typescriptOnlyFrameworks: string[];
  heroFrameworks: string[];
  deployRequires: Record<string, string>;
  serverDeployTargets: string[];
  cloudRequiredBy: string;
  capabilityImplications: Record<string, string[]>;
  authCapabilities: Record<string, string>;
  infrastructureCapabilities: string[];
  authProviders: { server: string[]; serverless: string[] };
  clerkOnServerless: Record<string, { frameworks: string[]; includesSocial: boolean; refusals: Record<string, string> }>;
  recommendedCapabilities: string[];
  clusterOnlyRecommended: string[];
  serverlessRefusals: Record<string, Record<string, string>>;
  notAvailableYet: Array<{ module: string; on?: string[]; reason: string }>;
}

export interface Catalog {
  schemaVersion: number;
  questions: CatalogQuestion[];
  rules: string[];
  constraints: Constraints;
  capabilityGroups: CapabilityGroup[];
}

export const catalog = options as unknown as Catalog;
const C = catalog.constraints;

/**
 * The one rule the catalog states only in prose, with the sentence it comes
 * from. The test checks that the sentence is still one of the CLI's rules,
 * and that the CLI accepts and rejects what this allows and disables.
 */
export const PROSE_RULES = {
  /** Node parts: a frontend, a serverless backend or Express. Django or Gin on its own has none. */
  nodeStacks: {
    stacks: ["express"],
    source: "Railway needs Node parts for its project file (.railway/railway.ts), so a Django or Gin backend on its own takes Render or Docker.",
  },
} as const;

export interface Choice {
  value: string;
  label: string;
  description: string;
  /** Why the CLI would reject this choice given the earlier answers. */
  disabled?: string;
  /** The builder's recommended answer (spec 4.1: Enter through the builder gives a sound project). */
  isDefault?: boolean;
}

export interface Step {
  id: string;
  question: string;
  multiple: boolean;
  choices: Choice[];
  /** Multi-select values the builder pre-ticks. */
  preselected?: string[];
  /** Multi-select values that are always part of the answer (dev and prod environments). */
  locked?: string[];
  /** One line under the question: what is fixed or why the options are what they are. */
  note?: string;
}

/** Answers by step id: one value, or a list for multi-select steps. */
export type Answers = Record<string, string | string[] | undefined>;

/** The builder's recommended answers (spec 4.1 and cli/src/workflow/builder.ts). */
const RECOMMENDED: Record<string, string> = {
  type: "fullstack",
  architecture: "server",
  stack: "express",
  platform: "convex",
  infrastructure: "compose",
  framework: "next",
  language: "typescript",
  ui: "starter",
  packageManager: "npm",
};

/** Run options: flags of the run, not answers recorded in praxis.config.json. */
const RUN_STEPS: Step[] = [
  {
    id: "install",
    question: "Install dependencies?",
    multiple: false,
    choices: [
      { value: "yes", label: "Yes", description: "Install packages after the project is written.", isDefault: true },
      { value: "no", label: "No", description: "Write the source only (--no-install)." },
    ],
  },
  {
    id: "git",
    question: "Initialize a Git repository?",
    multiple: false,
    choices: [
      { value: "yes", label: "Yes", description: "Run git init (skipped inside an existing repository).", isDefault: true },
      { value: "no", label: "No", description: "Leave version control alone (--no-git)." },
    ],
  },
];

export function question(key: string): CatalogQuestion {
  const found = catalog.questions.find((item) => item.key === key);
  if (!found) throw new Error(`The CLI catalog has no question "${key}".`);
  return found;
}

/** The values the CLI offers today: never a deprecated 1.x spelling, never the "none" of a list flag. */
function current(key: string): CatalogValue[] {
  const q = question(key);
  return q.values.filter((value) => !value.deprecated && !(q.multiple && value.value === "none"));
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function list(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

/** A reason from the catalog as a sentence: a leading capability ID becomes its label ("Redis caching is ..."). */
function sentence(text: string): string {
  let trimmed = text.trim().replace(/\.$/, "");
  const id = /^[a-z][a-z-]*/.exec(trimmed)?.[0];
  const label = id ? question("capabilities").values.find((value) => value.value === id)?.label : undefined;
  if (id && label) trimmed = `${label}${trimmed.slice(id.length)}`;
  return `${trimmed.charAt(0).toUpperCase()}${trimmed.slice(1)}.`;
}

/** Why a module cannot be composed on a backend in this build, from constraints.notAvailableYet. */
export function notAvailable(module: string, backend: string): string | undefined {
  // A family entry (capability.* on Supabase) only covers the capabilities
  // the platform refuses, which serverlessRefusals already names one by one.
  const entry = C.notAvailableYet.find(
    (item) => !item.module.endsWith(".*") && item.module === module && (!item.on || item.on.includes(backend)),
  );
  return entry ? `Not available yet: ${entry.reason.trim().replace(/\.$/, "")}.` : undefined;
}

function choicesFrom(key: string, values: CatalogValue[], disable?: (value: string) => string | undefined): Choice[] {
  return values.map(({ value, label, description }) => ({
    value,
    label,
    description,
    ...(disable?.(value) ? { disabled: disable(value) } : {}),
    ...(RECOMMENDED[key] === value ? { isDefault: true } : {}),
  }));
}

function select(key: string, disable?: (value: string) => string | undefined, values = current(key)): Step {
  const q = question(key);
  return { id: key, question: q.question, multiple: q.multiple, choices: choicesFrom(key, values, disable) };
}

/* ---------------------------------------------------------------------------
 * What the answers so far say about the project
 * ------------------------------------------------------------------------- */

export function shapeOf(answers: Answers): string | undefined {
  return first(answers.type);
}

export function hasFrontend(answers: Answers): boolean {
  const shape = shapeOf(answers);
  return shape !== undefined && question("framework").appliesTo.includes(shape);
}

export function hasBackend(answers: Answers): boolean {
  const shape = shapeOf(answers);
  return shape !== undefined && question("architecture").appliesTo.includes(shape);
}

export function isServer(answers: Answers): boolean {
  return hasBackend(answers) && first(answers.architecture) === "server";
}

export function isServerless(answers: Answers): boolean {
  return hasBackend(answers) && first(answers.architecture) === "serverless";
}

/** The backend modules are composed for: a stack, a platform, or "none" for a frontend. */
export function backendKind(answers: Answers): string {
  if (isServer(answers)) return first(answers.stack) ?? "none";
  if (isServerless(answers)) return first(answers.platform) ?? "none";
  return "none";
}

export function hasNodeParts(answers: Answers): boolean {
  if (hasFrontend(answers) || isServerless(answers)) return true;
  const stack = first(answers.stack);
  return isServer(answers) && stack !== undefined && (PROSE_RULES.nodeStacks.stacks as readonly string[]).includes(stack);
}

/** The infrastructure capability the infrastructure answer chooses, if any. */
function infrastructureCapability(answers: Answers): string[] {
  const choice = first(answers.infrastructure);
  return choice && C.infrastructureCapabilities.includes(choice) ? [choice] : [];
}

/** The authentication capabilities the auth answers choose. */
function authCapabilityRoots(answers: Answers): string[] {
  const roots: string[] = [];
  if (isServer(answers) && first(answers.auth) === "jwt") roots.push("jwt-auth");
  const extras = list(answers.authOptions);
  if (extras.includes("social")) roots.push("social-auth");
  if (extras.includes("fine-grained")) roots.push("fine-grained-auth");
  return roots;
}

/* ---------------------------------------------------------------------------
 * Capabilities
 * ------------------------------------------------------------------------- */

/** Canonical capability order: the order of the CLI's capability values. */
const CAPABILITY_ORDER = current("capabilities")
  .map((value) => value.value)
  .filter((value) => value !== "recommended");

function refusal(capability: string, platform: string | undefined): string | undefined {
  return platform ? C.serverlessRefusals[platform]?.[capability] : undefined;
}

/**
 * Requested capabilities plus everything they imply, in canonical order (as
 * backend.capabilities.resolved). On a serverless platform an implied
 * capability the platform manages itself is left out, as the CLI does.
 */
export function resolveCapabilities(requested: readonly string[], platform?: string): string[] {
  const resolved = new Set<string>();
  const add = (capability: string) => {
    if (resolved.has(capability)) return;
    resolved.add(capability);
    for (const implied of C.capabilityImplications[capability] ?? []) {
      if (!refusal(implied, platform)) add(implied);
    }
  };
  requested.forEach(add);
  return CAPABILITY_ORDER.filter((capability) => resolved.has(capability));
}

/** Which requested capability first pulled in each implied one. */
export function impliedBy(requested: readonly string[], platform?: string): Array<{ capability: string; by: string }> {
  const result: Array<{ capability: string; by: string }> = [];
  const seen = new Set(requested);
  for (const origin of requested) {
    for (const capability of resolveCapabilities([origin], platform)) {
      if (seen.has(capability)) continue;
      seen.add(capability);
      result.push({ capability, by: origin });
    }
  }
  return result;
}

export function capabilityLabel(capability: string): string {
  return question("capabilities").values.find((value) => value.value === capability)?.label ?? capability;
}

/** The capability's description without the sentence about which flag chooses it. */
function capabilityDescription(capability: string): string {
  const description = question("capabilities").values.find((value) => value.value === capability)?.description ?? "";
  return description.replace(/\s*Chosen with [^.]*\.$/, "");
}

/** The groups the capability steps ask: authentication is the auth question, Kubernetes and Terraform the infrastructure one. */
const ASKED_GROUPS = catalog.capabilityGroups
  .map((group) => ({
    ...group,
    capabilities: group.capabilities.filter(
      (capability) => !(capability in C.authCapabilities) && !C.infrastructureCapabilities.includes(capability),
    ),
  }))
  .filter((group) => group.capabilities.length > 0);

const groupStepId = (group: CapabilityGroup) => `capabilities:${group.id}`;

/** The capabilities answered so far, across the group steps (backend.capabilities.requested). */
export function requestedCapabilities(answers: Answers): string[] {
  return ASKED_GROUPS.flatMap((group) => list(answers[groupStepId(group)]));
}

/** Every capability the answers choose: the requested ones, auth's and infrastructure's. */
export function chosenCapabilities(answers: Answers): string[] {
  return [...authCapabilityRoots(answers), ...requestedCapabilities(answers), ...infrastructureCapability(answers)];
}

/** What backend.capabilities.resolved will be. */
export function resolvedCapabilities(answers: Answers): string[] {
  return resolveCapabilities(chosenCapabilities(answers), isServerless(answers) ? first(answers.platform) : undefined);
}

/** Clerk on a serverless platform: the frontends it needs and what it refuses (constraints.clerkOnServerless). */
function clerkOnPlatform(answers: Answers) {
  if (!isServerless(answers) || first(answers.auth) !== "clerk") return undefined;
  return C.clerkOnServerless[first(answers.platform) ?? ""];
}

function platformLabel(answers: Answers): string {
  const platform = first(answers.platform);
  return question("platform").values.find((value) => value.value === platform)?.label ?? platform ?? "the platform";
}

function capabilityStep(group: CapabilityGroup, answers: Answers, clustered: boolean): Step | undefined {
  const platform = isServerless(answers) ? first(answers.platform) : undefined;
  const backend = backendKind(answers);
  const clerk = clerkOnPlatform(answers);
  const choices: Choice[] = group.capabilities.map((capability) => {
    const reason = refusal(capability, platform)
      ?? resolveCapabilities([capability], platform).map((item) => clerk?.refusals[item]).find(Boolean);
    const disabled = reason ? sentence(reason) : notAvailable(`capability.${capability}`, backend);
    return {
      value: capability,
      label: capabilityLabel(capability),
      description: capabilityDescription(capability),
      ...(disabled ? { disabled } : {}),
    };
  });
  // A group the platform manages entirely (nginx on Convex and Supabase) is not asked.
  if (choices.every((choice) => choice.disabled)) return undefined;
  const preselected = platform
    ? []
    : group.capabilities.filter(
        (capability) =>
          C.recommendedCapabilities.includes(capability) && (clustered || !C.clusterOnlyRecommended.includes(capability)),
      );
  return {
    id: groupStepId(group),
    question: group.question,
    multiple: true,
    choices,
    preselected,
    ...(platform ? { note: "Only the capabilities that apply on the platform can be chosen; the others say why." } : {}),
  };
}

/* ---------------------------------------------------------------------------
 * The steps
 * ------------------------------------------------------------------------- */

/** dev and prod: the environments every serverless project has (the --environments default). */
function alwaysEnvironments(): string[] {
  const values = current("environments").map((value) => value.value);
  return question("environments").default.split(",").map((value) => value.trim()).filter((value) => values.includes(value));
}

/** The providers the architecture takes (constraints.authProviders); the recommended one is the first the builder offers. */
function authStep(answers: Answers): Step {
  const backend = backendKind(answers);
  const serverless = isServerless(answers);
  const providers = serverless ? C.authProviders.serverless : C.authProviders.server;
  const label = platformLabel(answers);
  // In the order the architecture lists its providers: platform auth first on a serverless backend.
  const values = providers
    .map((provider) => current("auth").find((value) => value.value === provider))
    .filter((value): value is CatalogValue => value !== undefined)
    .map((value) => (value.value === "platform"
      ? { ...value, label: `${label} Auth`, description: `Sign-in from the platform itself (${label} Auth).` }
      : value));
  const step = select("auth", (value) => notAvailable(`auth.${value}`, backend), values);
  const recommended = serverless ? "platform" : "jwt";
  step.choices = step.choices.map((choice) => (choice.value === recommended ? { ...choice, isDefault: true } : choice));
  return step;
}

function authOptionsStep(answers: Answers): Step {
  const backend = backendKind(answers);
  const provider = first(answers.auth);
  const providerLabel = question("auth").values.find((value) => value.value === provider)?.label ?? provider;
  const clerk = clerkOnPlatform(answers);
  const hosted = isServer(answers) ? provider === "clerk" || provider === "supabase" : clerk?.includesSocial === true;
  return select("authOptions", (value) => {
    if (value === "social" && hosted) return `${providerLabel} includes social sign-in: configure the connections in its dashboard.`;
    if (value === "fine-grained" && isServer(answers) && provider !== "jwt") {
      return "Fine-grained permissions build on the built-in JWT accounts: choose JWT (built-in) authentication.";
    }
    const refused = value === "fine-grained" ? clerk?.refusals["fine-grained-auth"] : undefined;
    return refused ? sentence(refused) : notAvailable(`auth.${value}`, backend);
  });
}

function deployStep(answers: Answers): Step | undefined {
  const frontend = hasFrontend(answers);
  const server = isServer(answers);
  const offered = current("deploy").filter((target) => {
    const side = C.deployRequires[target.value];
    if (side === "frontend") return frontend;
    if (side === "backend") return server && C.serverDeployTargets.includes(target.value);
    return frontend || server;
  });
  // A serverless backend on its own deploys with its platform.
  if (offered.length === 0) return undefined;
  const backend = backendKind(answers);
  const step = select("deploy", (target) => {
    if (target === "railway" && !hasNodeParts(answers)) {
      return "Railway's project file (.railway/railway.ts) runs on Node, which a Django or Gin backend on its own does not have: choose Render or Docker, or a full-stack project.";
    }
    return notAvailable(`deployment.${target}`, backend);
  }, offered);
  if (isServerless(answers)) step.note = "The platform deploys the backend; these targets host the frontend.";
  return step;
}

/** The questions for the answers so far, in the builder's order (spec 4.1). */
export function questionnaireSteps(answers: Answers): Step[] {
  const steps: Step[] = [select("type")];
  if (!shapeOf(answers)) return steps;

  if (hasBackend(answers)) {
    steps.push(select("architecture"));
    if (isServer(answers)) {
      steps.push({ ...select("stack"), note: `Database: ${current("database").map((value) => value.label).join(", ")} (the only server database).` });
    } else if (isServerless(answers)) {
      steps.push(select("platform"));
    }
    if (backendKind(answers) !== "none") {
      steps.push(authStep(answers), authOptionsStep(answers));
      const clustered = infrastructureCapability(answers).length > 0;
      for (const group of ASKED_GROUPS.filter((item) => !item.offeredWhen)) {
        const step = capabilityStep(group, answers, clustered);
        if (step) steps.push(step);
      }
      if (isServer(answers)) {
        const backend = backendKind(answers);
        steps.push(select("infrastructure", (value) => notAvailable(value === "compose" ? "infra.compose" : `infra.${value}`, backend)));
        // The reliability groups: only once Kubernetes or Terraform is part of the project.
        const chosen = [...requestedCapabilities(answers), ...infrastructureCapability(answers)];
        if (answers.infrastructure !== undefined) {
          for (const group of ASKED_GROUPS.filter((item) => item.offeredWhen)) {
            const when = group.offeredWhen!;
            if (!chosen.includes(when.selected) || (when.notSelected ?? []).some((item) => chosen.includes(item))) continue;
            const step = capabilityStep(group, answers, clustered);
            if (step) steps.push(step);
          }
        }
        if (resolvedCapabilities(answers).includes(C.cloudRequiredBy)) {
          steps.push(select("cloud", (value) => notAvailable(`infra.terraform.${value}`, backend)));
        }
      } else {
        // The default environments are always part of the project; preview is the choice.
        const locked = alwaysEnvironments();
        steps.push({ ...select("environments"), locked, preselected: locked });
      }
    }
  }

  if (hasFrontend(answers) && (!hasBackend(answers) || backendKind(answers) !== "none")) {
    const clerk = clerkOnPlatform(answers);
    const frameworkLabel = (value: string) => question("framework").values.find((item) => item.value === value)?.label ?? value;
    steps.push(select("framework", (value) =>
      clerk && !clerk.frameworks.includes(value)
        ? `Clerk on ${platformLabel(answers)} needs ${clerk.frameworks.map(frameworkLabel).join(" or ")} in this build: choose one of them, or ${platformLabel(answers)} Auth.`
        : notAvailable(`frontend.${value}`, backendKind(answers))));
    const framework = first(answers.framework);
    steps.push(select("language", (value) =>
      value !== "typescript" && framework && C.typescriptOnlyFrameworks.includes(framework)
        ? `${question("framework").values.find((item) => item.value === framework)?.label ?? framework} requires TypeScript.`
        : undefined));
    if (framework && C.heroFrameworks.includes(framework)) {
      steps.push(select("ui", (value) => {
        const template = question("ui").values.find((item) => item.value === value);
        return template?.frameworks && !template.frameworks.includes(framework)
          ? `${template.label} ships for ${template.frameworks.join(", ")}, not ${frameworkLabel(framework)}.`
          : undefined;
      }));
    }
  }

  const ready = hasBackend(answers) ? backendKind(answers) !== "none" : true;
  if (!ready) return steps;
  const deploy = deployStep(answers);
  if (deploy) steps.push(deploy);
  if (hasNodeParts(answers)) steps.push(select("packageManager"));
  return [...steps, ...RUN_STEPS];
}

/** The id of the first question the answers leave open, or undefined when they are complete. */
export function nextStep(answers: Answers): Step | undefined {
  return questionnaireSteps(answers).find((step) => answers[step.id] === undefined);
}

/**
 * The non-interactive command that creates the answered project, with the
 * Praxis 2.0 flags only: `npx praxiflow my-app --type ... --architecture ...`.
 * Every answered question is written out, so the command does not depend on
 * the CLI's defaults.
 */
export function questionnaireCommand(answers: Answers, name = "my-app"): string[] {
  const args = ["npx", "praxiflow", name];
  const steps = questionnaireSteps(answers);
  const asked = new Set(steps.map((step) => step.id));
  const flag = (key: string) => question(key).flag;
  const one = (key: string) => {
    const value = first(answers[key]);
    if (asked.has(key) && value !== undefined) args.push(flag(key), value);
  };
  const many = (key: string, values: string[]) => {
    if (asked.has(key) && answers[key] !== undefined) args.push(flag(key), values.length ? values.join(",") : "none");
  };

  one("type");
  if (hasBackend(answers)) {
    one("architecture");
    one("stack");
    one("platform");
    one("auth");
    many("authOptions", list(answers.authOptions));
    const groupIds = ASKED_GROUPS.map(groupStepId);
    if (groupIds.some((id) => asked.has(id) && answers[id] !== undefined)) {
      args.push(flag("capabilities"), requestedCapabilities(answers).join(",") || "none");
    }
    one("infrastructure");
    one("cloud");
    if (answers.environments !== undefined) {
      const environments = new Set([...alwaysEnvironments(), ...list(answers.environments)]);
      many("environments", current("environments").map((value) => value.value).filter((value) => environments.has(value)));
    }
  }
  one("framework");
  one("language");
  one("ui");
  many("deploy", list(answers.deploy));
  one("packageManager");
  if (first(answers.install) === "no") args.push("--no-install");
  if (first(answers.git) === "no") args.push("--no-git");
  return args;
}

/** Notes on what the resolved capabilities need: Kubernetes, Terraform and a cloud. */
export function infrastructureNotes(answers: Answers): string[] {
  if (isServerless(answers)) {
    const platform = question("platform").values.find((value) => value.value === first(answers.platform))?.label ?? "The platform";
    return [`${platform} hosts and scales the backend: no Kubernetes or Terraform is written.`];
  }
  if (!isServer(answers)) return [];
  const chosen = chosenCapabilities(answers);
  const resolved = resolveCapabilities(chosen);
  const added = impliedBy(chosen);
  const addedBy = (capability: string) => added.find((item) => item.capability === capability)?.by;
  const cloud = first(answers.cloud);
  if (resolved.includes("terraform")) {
    const by = addedBy("terraform");
    return [
      `Terraform${by ? ` (added by ${capabilityLabel(by)})` : ""} provisions a managed cluster and database on ${cloud ? cloud.toUpperCase() : "the cloud you choose"}, and adds Kubernetes.`,
    ];
  }
  if (resolved.includes("kubernetes")) {
    const by = addedBy("kubernetes");
    return [`Kubernetes manifests are written${by ? ` because ${capabilityLabel(by)} runs on Kubernetes` : ""}, beside Docker Compose.`];
  }
  return ["Docker Compose only: no Kubernetes or Terraform is written."];
}
