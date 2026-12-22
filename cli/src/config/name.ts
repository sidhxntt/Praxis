import { ConfigError } from "./errors";

/**
 * Project-name rules.
 *
 * The project name is written into several places that each have their own
 * naming rules: the output directory, the npm package name, the Docker Compose
 * project, the Python distribution name, Kubernetes namespaces and resource
 * names, and Terraform-managed cloud resource names. One permissive regex used
 * to gate all of them, so names such as `My_App.v2` composed fine and broke
 * later. Each target now states its own rule, and only the targets that the
 * selected configuration actually writes are enforced.
 */

export type NameTarget =
  | "directory"
  | "npm"
  | "compose"
  | "python"
  | "kubernetes"
  | "terraform";

interface NameRule {
  /** What the name is used as, for error messages. */
  label: string;
  /** Returns a reason when the name is invalid for this target. */
  check(name: string): string | undefined;
}

/** Room left for suffixes such as `-blackbox-exporter` or `-production`. */
export const MAX_INFRA_NAME_LENGTH = 40;

/** The directory rule's length limit (npm's own limit). */
export const MAX_DIRECTORY_NAME_LENGTH = 214;

/**
 * Each target's character rule. The JSON Schema (cli/jsonSchema.ts) reuses
 * these, with the two length limits above, so the schema and the validator
 * cannot drift apart.
 */
export const NAME_PATTERNS: Readonly<Record<NameTarget, RegExp>> = {
  directory: /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/,
  npm: /^[a-z0-9][a-z0-9._-]*$/,
  compose: /^[a-z0-9][a-z0-9_-]*$/,
  python: /^[A-Za-z0-9]([A-Za-z0-9._-]*[A-Za-z0-9])?$/,
  kubernetes: /^[a-z]([a-z0-9-]*[a-z0-9])?$/,
  terraform: /^[a-z]([a-z0-9-]*[a-z0-9])?$/,
};

const RULES: Record<NameTarget, NameRule> = {
  directory: {
    label: "the project directory",
    check(name) {
      if (name === "." || name === "..") return "it cannot be . or ..";
      if (name.length > MAX_DIRECTORY_NAME_LENGTH) return `it must be at most ${MAX_DIRECTORY_NAME_LENGTH} characters`;
      if (!NAME_PATTERNS.directory.test(name)) {
        return "use letters, digits, dots, hyphens and underscores, starting with a letter or digit";
      }
      return undefined;
    },
  },
  npm: {
    label: "the npm package name",
    check(name) {
      if (/[A-Z]/.test(name)) return "it must be lowercase";
      if (!NAME_PATTERNS.npm.test(name)) {
        return "use lowercase letters, digits, dots, hyphens and underscores";
      }
      return undefined;
    },
  },
  compose: {
    label: "the Docker Compose project name",
    check(name) {
      if (/[A-Z]/.test(name)) return "it must be lowercase";
      if (!NAME_PATTERNS.compose.test(name)) {
        return "use lowercase letters, digits, hyphens and underscores (no dots)";
      }
      return undefined;
    },
  },
  python: {
    label: "the Python package name",
    check(name) {
      if (!NAME_PATTERNS.python.test(name)) {
        return "it must start and end with a letter or digit";
      }
      return undefined;
    },
  },
  kubernetes: {
    label: "the Kubernetes namespace and resource names",
    check: (name) => dnsLabel(name, NAME_PATTERNS.kubernetes),
  },
  terraform: {
    label: "the Terraform cloud resource names",
    check: (name) => dnsLabel(name, NAME_PATTERNS.terraform),
  },
};

function dnsLabel(name: string, pattern: RegExp): string | undefined {
  if (/[A-Z]/.test(name)) return "it must be lowercase";
  if (name.length > MAX_INFRA_NAME_LENGTH) {
    return `it must be at most ${MAX_INFRA_NAME_LENGTH} characters`;
  }
  if (!pattern.test(name)) {
    return "use lowercase letters, digits and hyphens, starting with a letter and ending with a letter or digit";
  }
  return undefined;
}

export interface NameProblem {
  target: NameTarget;
  label: string;
  reason: string;
}

/** The shape needed to know where a name will be written: a 1.x record or a version 4 one. */
export interface NameTargetSource {
  projectType?: string;
  pro?: { stack?: string; resolvedCapabilities?: readonly string[] };
  shape?: string;
  frontend?: unknown;
  backend?: unknown;
}

interface BackendTargets {
  architecture?: string;
  stack?: string;
  capabilities?: { resolved?: readonly string[] };
}

/** Targets the given configuration writes the project name into. */
export function nameTargetsFor(config: NameTargetSource): NameTarget[] {
  if (config.shape !== undefined && config.projectType === undefined) {
    const backend = config.backend as BackendTargets | undefined;
    const capabilities = backend?.capabilities?.resolved ?? [];
    const nodeParts = config.frontend !== undefined
      || backend?.architecture === "serverless"
      || backend?.stack === "express";
    // Django and Gin write the name into the Compose project (infra.compose);
    // Express joins them when its Compose template arrives.
    const compose = backend?.stack === "django" || backend?.stack === "gin";
    return [
      "directory",
      ...(nodeParts ? ["npm" as const] : []),
      ...(compose ? ["compose" as const] : []),
      ...(backend?.stack === "django" ? ["python" as const] : []),
      ...(capabilities.includes("kubernetes") ? ["kubernetes" as const] : []),
      ...(capabilities.includes("terraform") ? ["terraform" as const] : []),
    ];
  }
  if (config.projectType === "pro-backend") {
    const capabilities = config.pro?.resolvedCapabilities ?? [];
    return [
      "directory",
      // The engine view of a Django or Gin backend beside a frontend has Node parts.
      ...(config.frontend !== undefined ? ["npm" as const] : []),
      "compose",
      ...(config.pro?.stack === "python-django" ? ["python" as const] : []),
      ...(capabilities.includes("kubernetes") ? ["kubernetes" as const] : []),
      ...(capabilities.includes("terraform") ? ["terraform" as const] : []),
    ];
  }
  if (config.projectType === undefined) return ["directory"];
  return ["directory", "npm"];
}

export function projectNameProblems(
  name: string,
  targets: readonly NameTarget[],
): NameProblem[] {
  const problems: NameProblem[] = [];
  for (const target of targets) {
    const reason = RULES[target].check(name);
    if (reason) problems.push({ target, label: RULES[target].label, reason });
  }
  return problems;
}

/**
 * A name that satisfies every target: lowercase letters, digits and hyphens,
 * starting with a letter. Used as the suggestion in error messages.
 */
export function suggestProjectName(name: string): string {
  let slug = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  if (!slug) return "my-app";
  if (!/^[a-z]/.test(slug)) slug = `app-${slug}`;
  slug = slug.slice(0, MAX_INFRA_NAME_LENGTH).replace(/-+$/g, "");
  return slug;
}

/** A one-line explanation, or undefined when the name fits every target. */
export function describeNameProblems(
  name: unknown,
  targets: readonly NameTarget[],
): string | undefined {
  if (typeof name !== "string" || name.length === 0) {
    return "name must be a safe directory name: it is required";
  }
  const problems = projectNameProblems(name, targets);
  if (problems.length === 0) return undefined;
  const details = problems.map((problem) => `${problem.label}: ${problem.reason}`);
  const prefix = problems.some((problem) => problem.target === "directory")
    ? "name must be a safe directory name"
    : `project name "${name}" cannot be used`;
  return `${prefix} (${details.join("; ")}). Try "${suggestProjectName(name)}".`;
}

export function assertValidProjectName(
  name: unknown,
  targets: readonly NameTarget[],
): void {
  const message = describeNameProblems(name, targets);
  if (message) throw new ConfigError(message);
}
