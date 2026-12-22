/**
 * The website's questionnaire, built only from the CLI's own catalog.
 *
 * `cli-options.json` is the output of `praxiflow options --json` (regenerate it
 * with `npm run build:cli && npm run web:options`). Questions, values, labels,
 * descriptions, combination rules, capability groups and implications all come
 * from it; nothing here restates a rule. cli/tests/cli/webQuestionnaire.test.ts
 * fails when the file differs from the CLI, and walks these steps to check that
 * every command they can produce is one the CLI accepts and that every choice
 * they disable is one the CLI rejects.
 */
import options from "./cli-options.json";

/**
 * The two question paths of the catalog projection (scripts/export-cli-options.mjs):
 * "flow" for frontends and Express, "pro" for a Django or Gin backend ("Django or Go
 * backend" in the type question, `--type pro` in the command it produces). They are
 * internal names of the projection's 1.x shape, not products: the site shows one
 * questionnaire (`questionnaireSteps`, `questionnaireCommand`).
 */
export type Product = "flow" | "pro";
export type ProjectKind = "fullstack" | "frontend" | "backend" | "pro";

interface CatalogValue {
  value: string;
  label: string;
  description: string;
}

interface CatalogQuestion {
  key: string;
  flag: string;
  configPath: string;
  question: string;
  appliesTo: string[];
  multiple: boolean;
  default: string;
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
  authRequiresDatabase: string[];
  deployRequires: Record<string, string>;
  cloudRequiredBy: string;
  capabilityImplications: Record<string, string[]>;
  recommendedCapabilities: string[];
  clusterOnlyRecommended: string[];
}

export interface Catalog {
  questions: CatalogQuestion[];
  rules: string[];
  constraints: Constraints;
  capabilityGroups: CapabilityGroup[];
}

export const catalog = options as unknown as Catalog;
const C = catalog.constraints;

export interface Choice {
  value: string;
  label: string;
  description: string;
  /** Why the CLI would reject this choice given the earlier answers. */
  disabled?: string;
  /** The value the CLI uses when the question is not answered. */
  isDefault?: boolean;
}

export interface Step {
  id: string;
  question: string;
  multiple: boolean;
  choices: Choice[];
  /** Multi-select values the CLI's builder pre-ticks. */
  preselected?: string[];
}

/** Answers by step id: one value, or a list for multi-select steps. */
export type Answers = Record<string, string | string[] | undefined>;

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

function step(key: string, disable?: (value: CatalogValue) => string | undefined): Step {
  const q = question(key);
  const values = q.multiple ? q.values.filter((value) => value.value !== "none") : q.values;
  return {
    id: key,
    question: q.question,
    multiple: q.multiple,
    choices: values.map((value) => ({
      ...value,
      disabled: disable?.(value),
      isDefault: value.value === q.default,
    })),
  };
}

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

function list(value: string | string[] | undefined): string[] {
  if (value === undefined) return [];
  return Array.isArray(value) ? value : [value];
}

/** The project parts a project type has, read from which questions apply to it. */
function parts(kind: string): Set<string> {
  const result = new Set<string>();
  if (question("framework").appliesTo.includes(kind)) result.add("frontend");
  if (question("backend").appliesTo.includes(kind)) result.add("backend");
  return result;
}

/**
 * Frontends and Express: the questions for fullstack, frontend and backend projects, in
 * the catalog's order. Questions with a single possible value (styling,
 * backend framework) take it without being asked, as in the CLI.
 */
export function flowSteps(answers: Answers): Step[] {
  const steps: Step[] = [step("type")];
  const kind = first(answers.type);
  if (!kind || kind === "pro") return steps;
  const has = parts(kind);
  const language = first(answers.language);
  const framework = first(answers.framework);
  const database = first(answers.database);

  for (const q of catalog.questions) {
    if (q.key === "type" || !q.appliesTo.includes(kind)) continue;
    if (q.values.length < 2) continue;
    if (q.key === "ui" && !(framework && C.heroFrameworks.includes(framework))) continue;
    steps.push(
      step(q.key, (value) => {
        if (q.key === "framework" && language && C.typescriptOnlyFrameworks.includes(value.value) && language !== "typescript") {
          return `${value.label} requires TypeScript.`;
        }
        if (q.key === "auth" && database === "none" && C.authRequiresDatabase.includes(value.value)) {
          return `${value.label} needs a database.`;
        }
        if (q.key === "deploy") {
          const needs = C.deployRequires[value.value];
          if (needs && !has.has(needs)) return `${value.label} needs a ${needs}.`;
        }
        return undefined;
      }),
    );
  }
  return [...steps, ...RUN_STEPS];
}

/** Canonical capability order: the order of the CLI's capability values. */
const CAPABILITY_ORDER = question("capabilities")
  .values.map((value) => value.value)
  .filter((value) => value !== "recommended" && value !== "none");

/** Requested capabilities plus everything they imply, in canonical order (as backend.capabilities.resolved). */
export function resolveCapabilities(requested: readonly string[]): string[] {
  const resolved = new Set<string>();
  const add = (capability: string) => {
    if (resolved.has(capability)) return;
    resolved.add(capability);
    for (const implied of C.capabilityImplications[capability] ?? []) add(implied);
  };
  requested.forEach(add);
  return CAPABILITY_ORDER.filter((capability) => resolved.has(capability));
}

/** Which requested capability first pulled in each implied one. */
export function impliedBy(requested: readonly string[]): Array<{ capability: string; by: string }> {
  const result: Array<{ capability: string; by: string }> = [];
  const seen = new Set(requested);
  for (const origin of requested) {
    for (const capability of resolveCapabilities([origin])) {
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

/** The capabilities answered so far, across the group steps. */
export function requestedCapabilities(answers: Answers): string[] {
  return catalog.capabilityGroups.flatMap((group) => list(answers[`capabilities:${group.id}`]));
}

/**
 * Django and Gin: the stack, the capability groups in the builder's order (the
 * reliability groups only once Kubernetes or Terraform is chosen), then the
 * cloud when Terraform is part of the resolved set.
 */
export function proSteps(answers: Answers): Step[] {
  const steps: Step[] = [step("stack")];
  const chosen: string[] = [];
  const capabilities = question("capabilities");
  for (const group of catalog.capabilityGroups) {
    const when = group.offeredWhen;
    if (when && (!chosen.includes(when.selected) || (when.notSelected ?? []).some((item) => chosen.includes(item)))) {
      continue;
    }
    const id = `capabilities:${group.id}`;
    steps.push({
      id,
      question: group.question,
      multiple: true,
      choices: group.capabilities.map((capability) => {
        const value = capabilities.values.find((item) => item.value === capability);
        return { value: capability, label: value?.label ?? capability, description: value?.description ?? "" };
      }),
      preselected: group.capabilities.filter((capability) => C.recommendedCapabilities.includes(capability)),
    });
    const picked = answers[id];
    if (picked === undefined) break;
    chosen.push(...list(picked));
  }
  if (resolveCapabilities(chosen).includes(C.cloudRequiredBy)) steps.push(step("cloud"));
  return [...steps, ...RUN_STEPS];
}

export function stepsFor(product: Product, answers: Answers): Step[] {
  return product === "flow" ? flowSteps(answers) : proSteps(answers);
}

/** Whether the answers so far take the Django or Gin path of the projection. */
export function isServerStackPath(answers: Answers): boolean {
  return first(answers.type) === "pro";
}

/**
 * The site's one questionnaire: "What are you building?" first, then the questions
 * for the chosen path (frontends and Express, or a Django or Gin backend).
 */
export function questionnaireSteps(answers: Answers): Step[] {
  if (!isServerStackPath(answers)) return flowSteps(answers);
  return [step("type"), ...proSteps(answers)];
}

/** The command the site's questionnaire produces for the answers. */
export function questionnaireCommand(answers: Answers): string[] {
  return isServerStackPath(answers) ? commandFor("pro", answers) : commandFor("flow", answers);
}

/** The non-interactive command that creates the answered project: `npx praxiflow <name> --type ...`. */
export function commandFor(product: Product, answers: Answers, name = product === "flow" ? "my-app" : "my-api"): string[] {
  const args = ["npx", "praxiflow", name];
  const run: string[] = [];
  if (first(answers.install) === "no") run.push("--no-install");
  if (first(answers.git) === "no") run.push("--no-git");

  if (product === "pro") {
    args.push("--type", "pro", question("stack").flag, first(answers.stack) ?? question("stack").default);
    const requested = requestedCapabilities(answers);
    args.push(question("capabilities").flag, requested.length ? requested.join(",") : "none");
    const cloud = first(answers.cloud);
    if (cloud) args.push(question("cloud").flag, cloud);
    return [...args, ...run];
  }

  for (const s of flowSteps(answers)) {
    if (RUN_STEPS.some((runStep) => runStep.id === s.id)) continue;
    const q = question(s.id);
    if (q.multiple) {
      const values = list(answers[s.id]);
      args.push(q.flag, values.length ? values.join(",") : "none");
    } else {
      const value = first(answers[s.id]);
      if (value !== undefined) args.push(q.flag, value);
    }
  }
  return [...args, ...run];
}

/** Notes on what the resolved capabilities need: Kubernetes, Terraform and a cloud. */
export function infrastructureNotes(requested: readonly string[], cloud?: string): string[] {
  const resolved = resolveCapabilities(requested);
  const notes: string[] = [];
  const added = impliedBy(requested);
  const addedBy = (capability: string) => added.find((item) => item.capability === capability)?.by;
  if (resolved.includes("terraform")) {
    const by = addedBy("terraform");
    notes.push(
      `Terraform${by ? ` (added by ${capabilityLabel(by)})` : ""} provisions a managed cluster and database on ${cloud ? cloud.toUpperCase() : "the cloud you choose"}, and adds Kubernetes.`,
    );
  } else if (resolved.includes("kubernetes")) {
    const by = addedBy("kubernetes");
    notes.push(`Kubernetes manifests are written${by ? ` because ${capabilityLabel(by)} runs on Kubernetes` : ""}.`);
  } else {
    notes.push("Docker Compose only: no Kubernetes or Terraform is written.");
  }
  return notes;
}
