import { CURRENT_SCHEMA_VERSION } from "../config/schema";
import {
  isProCapability,
  ProCapability,
  recommendedProCapabilities,
  resolveProCapabilities,
} from "../config/pro";
import { UnsupportedValueError, unsupportedValue } from "../config/suggest";
import { AnswerKey, allowedValues, CLUSTER_ONLY_RECOMMENDED, ProjectKind, questionFor } from "./catalog";
import { UsageError } from "./terminal";

/**
 * Answers given as flags (--type, --framework, ...). Each one answers the
 * builder question of the same name. Values are checked when the flag is
 * parsed; combinations are checked by the configuration validator.
 */
export interface AnswerFlags {
  type?: string;
  language?: string;
  framework?: string;
  styling?: string;
  ui?: string;
  backend?: string;
  database?: string;
  auth?: string;
  cache?: string;
  deploy?: string[];
  packageManager?: string;
  stack?: string;
  capabilities?: string[];
  cloud?: string;
}

const ALIASES: Partial<Record<AnswerKey, Record<string, string>>> = {
  type: { "pro-backend": "pro" },
  language: { ts: "typescript", js: "javascript" },
  framework: { nextjs: "next", "next.js": "next", react: "vite" },
  database: { postgresql: "postgres", pg: "postgres", mongodb: "mongo" },
  stack: { django: "python-django", python: "python-django", gin: "go-gin", go: "go-gin", golang: "go-gin" },
};

/** A flag value that is not allowed; exits with code 2 and lists the valid values. */
export class InvalidFlagValueError extends UsageError {
  constructor(readonly flag: string, readonly cause: UnsupportedValueError) {
    super(cause.message);
    this.name = "InvalidFlagValueError";
  }
  get validValues(): readonly string[] {
    return this.cause.validValues;
  }
  get value(): unknown {
    return this.cause.value;
  }
  get suggestion(): string | undefined {
    return this.cause.suggestion;
  }
}

/** Normalizes and checks one flag value (or each item of a list flag). */
export function parseAnswer(key: AnswerKey, raw: string): string | string[] {
  const question = questionFor(key);
  const allowed = allowedValues(key);
  const one = (value: string): string => {
    const lowered = value.trim().toLowerCase();
    const normalized = ALIASES[key]?.[lowered] ?? lowered;
    if (!allowed.includes(normalized)) {
      throw new InvalidFlagValueError(
        question.flag,
        unsupportedValue(`${question.flag} value is unsupported`, value.trim(), allowed),
      );
    }
    return normalized;
  };
  if (!question.multiple) return one(raw);
  const items = raw.split(",").map((item) => item.trim()).filter(Boolean);
  if (items.length === 0) {
    throw new UsageError(`${question.flag} needs at least one value. Valid values: ${allowed.join(", ")}`);
  }
  return items.map(one);
}

export function hasAnswers(answers: AnswerFlags | undefined): boolean {
  return Boolean(answers) && Object.values(answers!).some((value) => value !== undefined);
}

/** The capabilities the interactive builder pre-ticks for the given selection. */
export function recommendedCapabilities(selection: readonly string[] = []): ProCapability[] {
  const clustered = selection.includes("kubernetes") || selection.includes("terraform");
  return recommendedProCapabilities.filter(
    (capability) => clustered || !CLUSTER_ONLY_RECOMMENDED.includes(capability),
  );
}

/** Expands "recommended" and "none" in a --capabilities list. */
export function expandCapabilities(list: readonly string[]): ProCapability[] {
  if (list.includes("none")) {
    if (list.length > 1) {
      throw new UsageError('--capabilities none cannot be combined with other capabilities');
    }
    return [];
  }
  const explicit = list.filter((item) => item !== "recommended");
  const expanded = list.includes("recommended")
    ? [...recommendedCapabilities(explicit), ...explicit]
    : [...explicit];
  const unique: ProCapability[] = [];
  for (const item of expanded) {
    if (isProCapability(item) && !unique.includes(item)) unique.push(item);
  }
  return unique;
}

type Raw = Record<string, unknown>;

function asObject(value: unknown): Raw | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Raw) : undefined;
}

function kindOf(projectType: unknown): ProjectKind | undefined {
  if (projectType === "pro-backend") return "pro";
  if (projectType === "fullstack" || projectType === "frontend" || projectType === "backend") {
    return projectType;
  }
  return undefined;
}

/**
 * Builds a configuration from answer flags on top of an optional base (a
 * loaded configuration file or preset). A flag always wins over the base; a
 * question neither answers takes the builder's default. The result is not yet
 * validated: validateConfig reports invalid combinations with the valid values.
 */
export function applyAnswers(
  answers: AnswerFlags = {},
  base: Raw = {},
): Raw {
  const kind = (answers.type as ProjectKind | undefined) ?? kindOf(base.projectType) ?? "fullstack";
  assertAnswersApply(answers, kind);
  const common: Raw = {};
  for (const key of ["$schema", "praxisVersion", "installDependencies", "initializeGit"]) {
    if (base[key] !== undefined) common[key] = base[key];
  }
  const baseKind = kindOf(base.projectType);
  // A changed project type starts its sections from the defaults.
  const sameKind = baseKind === kind;

  if (kind === "pro") {
    const basePro = sameKind ? asObject(base.pro) ?? {} : {};
    const requested = answers.capabilities
      ? expandCapabilities(answers.capabilities)
      : Array.isArray(basePro.requestedCapabilities)
        ? (basePro.requestedCapabilities as ProCapability[])
        : recommendedCapabilities();
    const capabilityList = requested.filter(isProCapability);
    const pro: Raw = {
      stack: answers.stack ?? basePro.stack ?? "python-django",
      requestedCapabilities: requested,
      // Recomputed whenever the request changes, so presets may leave it out.
      resolvedCapabilities:
        answers.capabilities || !Array.isArray(basePro.resolvedCapabilities)
          ? resolveProCapabilities(capabilityList)
          : basePro.resolvedCapabilities,
    };
    const cloud = answers.cloud ?? basePro.cloud;
    if (cloud !== undefined) pro.cloud = cloud;
    return {
      ...common,
      schemaVersion: sameKind && base.schemaVersion !== undefined ? base.schemaVersion : CURRENT_SCHEMA_VERSION,
      ...(base.name !== undefined ? { name: base.name } : {}),
      projectType: "pro-backend",
      pro,
    };
  }

  const keep = <T>(value: T | undefined): T | undefined => (sameKind || baseKind !== "pro" ? value : undefined);
  const baseFrontend = asObject(keep(base.frontend)) ?? {};
  const baseBackend = asObject(keep(base.backend)) ?? {};
  const config: Raw = {
    ...common,
    schemaVersion: keep(base.schemaVersion) ?? CURRENT_SCHEMA_VERSION,
    ...(base.name !== undefined ? { name: base.name } : {}),
    projectType: kind,
    language: answers.language ?? keep(base.language) ?? "typescript",
  };
  if (kind !== "backend") {
    config.frontend = {
      framework: answers.framework ?? baseFrontend.framework ?? "next",
      styling: answers.styling ?? baseFrontend.styling ?? "tailwind-shadcn",
      ui: answers.ui
        ? answers.ui === "starter" ? { mode: "starter" } : { mode: "template", style: answers.ui }
        : baseFrontend.ui ?? { mode: "starter" },
    };
  }
  if (kind !== "frontend") {
    const database = answers.database ?? baseBackend.database ?? "postgres";
    config.backend = {
      framework: answers.backend ?? baseBackend.framework ?? "express",
      database,
      auth: answers.auth ?? baseBackend.auth ?? (database === "none" ? "none" : "self-hosted"),
      cache: answers.cache ?? baseBackend.cache ?? "none",
    };
  }
  config.deployment = answers.deploy
    ? answers.deploy.filter((target) => target !== "none")
    : keep(base.deployment) ?? [];
  config.packageManager = answers.packageManager ?? keep(base.packageManager) ?? "npm";
  // The recorded release belongs to the recorded package manager: keep it only
  // while the package manager stays the same.
  const baseVersion = keep(base.packageManagerVersion);
  if (baseVersion !== undefined && config.packageManager === keep(base.packageManager)) {
    config.packageManagerVersion = baseVersion;
  }
  return config;
}

/** --database on a frontend project, --stack on a Flow project and similar are mistakes; say so. */
function assertAnswersApply(answers: AnswerFlags, kind: ProjectKind): void {
  for (const [key, value] of Object.entries(answers) as Array<[AnswerKey, unknown]>) {
    if (value === undefined) continue;
    const question = questionFor(key);
    if (question.appliesTo.includes(kind)) continue;
    throw new UsageError(
      `${question.flag} applies to ${question.appliesTo.join(", ")} projects, and this project type is ${kind}. Remove ${question.flag} or pass --type ${question.appliesTo[0]}.`,
    );
  }
  if (answers.deploy && answers.deploy.includes("none") && answers.deploy.length > 1) {
    throw new UsageError("--deploy none cannot be combined with other targets");
  }
}
