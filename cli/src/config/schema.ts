import {
  cloudProviders,
  isProCapability,
  proCapabilities,
  ProConfig,
  proStacks,
  resolveProCapabilities,
} from "./pro";
import {
  isUiStyleId,
  supportsUiTemplates,
  UI_STYLE_IDS,
  UiStyleId,
} from "../ui/catalog";
import { assertValidProjectName, nameTargetsFor } from "./name";
import { REMOVED_UI_STYLES, unsupportedValue } from "./suggest";

export type ProjectType = "frontend" | "backend" | "fullstack";
export type Language = "typescript" | "javascript";
export type FrontendFramework = "next" | "vite" | "vue" | "astro" | "angular";
export type FrontendUi =
  | { mode: "starter" }
  | { mode: "template"; style: UiStyleId };
export type Database = "postgres" | "mongo" | "none";
export type AuthProvider = "self-hosted" | "clerk" | "supabase" | "none";
export type CacheProvider = "redis" | "memcached" | "none";
export type DeploymentTarget = "vercel" | "railway" | "render" | "docker";
export type PackageManager = "npm" | "pnpm" | "yarn" | "bun";

/**
 * Schema version of the record Praxis writes today, for Flow and Pro alike.
 * Version 3 removed the 40 brand-named UI styles of Praxis 1.4.x and dropped
 * the run-time flags (installDependencies, initializeGit) from the record.
 * Flow version 1 and Pro version 2 are still read.
 */
export const CURRENT_SCHEMA_VERSION = 3;
export const FLOW_SCHEMA_VERSIONS = [1, CURRENT_SCHEMA_VERSION] as const;
export const PRO_SCHEMA_VERSIONS = [2, CURRENT_SCHEMA_VERSION] as const;

/**
 * Keys that describe one run of the CLI, not the project. They may be set on
 * the in-memory configuration, but are never written to praxis.config.json and
 * are ignored when a configuration file is loaded.
 */
export const RUN_TIME_KEYS = ["installDependencies", "initializeGit"] as const;

interface RunTimeOptions {
  /** Run-time only; never persisted. Defaults to true. */
  installDependencies?: boolean;
  /** Run-time only; never persisted. Defaults to true. */
  initializeGit?: boolean;
  /** Version of Praxis that wrote the record. */
  praxisVersion?: string;
  /**
   * Provenance: the modules that version resolved, in composition order.
   * Written for information; the modules are always resolved again.
   */
  modules?: string[];
}

export interface LegacyPraxisConfig extends RunTimeOptions {
  schemaVersion: (typeof FLOW_SCHEMA_VERSIONS)[number];
  name: string;
  projectType: ProjectType;
  language: Language;
  frontend?: {
    framework: FrontendFramework;
    styling: "tailwind-shadcn";
    ui?: FrontendUi;
  };
  backend?: {
    framework: "express";
    database: Database;
    auth: AuthProvider;
    cache: CacheProvider;
  };
  deployment: DeploymentTarget[];
  packageManager: PackageManager;
}

export interface ProPraxisConfig extends RunTimeOptions {
  schemaVersion: (typeof PRO_SCHEMA_VERSIONS)[number];
  name: string;
  projectType: "pro-backend";
  pro: ProConfig;
}

export type PraxisConfig = LegacyPraxisConfig | ProPraxisConfig;

const topLevelKeys = new Set([
  "schemaVersion",
  "name",
  "projectType",
  "language",
  "frontend",
  "backend",
  "deployment",
  "packageManager",
  "installDependencies",
  "initializeGit",
  "praxisVersion",
  "modules",
]);

export function quickConfig(name: string): LegacyPraxisConfig {
  return {
    schemaVersion: 1,
    name,
    projectType: "fullstack",
    language: "typescript",
    frontend: {
      framework: "next",
      styling: "tailwind-shadcn",
      ui: { mode: "starter" },
    },
    backend: {
      framework: "express",
      database: "postgres",
      auth: "self-hosted",
      cache: "none",
    },
    // Deployment files are opt-in: quick mode must not write Vercel, Railway
    // or Docker configuration nobody asked for.
    deployment: [],
    packageManager: "npm",
    installDependencies: true,
    initializeGit: true,
  };
}

export function validateConfig(input: unknown): PraxisConfig {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new Error("configuration must be an object");
  }

  const value = input as Record<string, unknown>;
  if (value.projectType === "pro-backend") {
    return validateProConfig(value);
  }
  for (const key of Object.keys(value)) {
    if (!topLevelKeys.has(key)) {
      throw new Error(`unknown configuration key "${key}"`);
    }
  }

  if (!(FLOW_SCHEMA_VERSIONS as readonly unknown[]).includes(value.schemaVersion)) {
    throw schemaVersionError(value.schemaVersion, FLOW_SCHEMA_VERSIONS);
  }
  assertValidProjectName(value.name, ["directory"]);

  const projectTypes: ProjectType[] = ["frontend", "backend", "fullstack"];
  if (!projectTypes.includes(value.projectType as ProjectType)) {
    throw new Error("projectType must be frontend, backend, or fullstack");
  }
  const projectType = value.projectType as ProjectType;

  if (projectType !== "backend" && !value.frontend) {
    throw new Error("frontend configuration is required");
  }
  if (projectType === "backend" && value.frontend) {
    throw new Error("frontend configuration is not allowed");
  }
  if (projectType !== "frontend" && !value.backend) {
    throw new Error("backend configuration is required");
  }
  if (projectType === "frontend" && value.backend) {
    throw new Error("backend configuration is not allowed");
  }

  const languages: Language[] = ["typescript", "javascript"];
  if (!languages.includes(value.language as Language)) {
    throw new Error("language must be typescript or javascript");
  }

  validateFrontend(value.frontend, value.language as Language);
  validateBackend(value.backend);

  const deployments: DeploymentTarget[] = [
    "vercel",
    "railway",
    "render",
    "docker",
  ];
  if (!Array.isArray(value.deployment)) {
    throw new Error("deployment must be a list of targets");
  }
  const unsupportedTarget = value.deployment.find((item) => !deployments.includes(item));
  if (unsupportedTarget !== undefined) {
    throw unsupportedValue("deployment contains an unsupported target", unsupportedTarget, deployments);
  }
  if (new Set(value.deployment).size !== value.deployment.length) {
    throw new Error("deployment targets must be unique");
  }

  const packageManagers: PackageManager[] = ["npm", "pnpm", "yarn", "bun"];
  if (!packageManagers.includes(value.packageManager as PackageManager)) {
    throw unsupportedValue("packageManager is unsupported", value.packageManager, packageManagers);
  }
  validateCommonOptionalKeys(value);
  assertValidProjectName(value.name, nameTargetsFor({ projectType }));

  return value as unknown as PraxisConfig;
}

function validateProConfig(value: Record<string, unknown>): ProPraxisConfig {
  const keys = new Set([
    "schemaVersion",
    "name",
    "projectType",
    "pro",
    "installDependencies",
    "initializeGit",
    "praxisVersion",
    "modules",
  ]);
  for (const key of Object.keys(value)) {
    if (!keys.has(key)) throw new Error(`unknown configuration key "${key}"`);
  }
  if (!(PRO_SCHEMA_VERSIONS as readonly unknown[]).includes(value.schemaVersion)) {
    throw schemaVersionError(
      value.schemaVersion,
      PRO_SCHEMA_VERSIONS,
      "pro-backend requires schemaVersion 2 or 3",
    );
  }
  assertValidProjectName(value.name, ["directory"]);
  if (!value.pro || typeof value.pro !== "object" || Array.isArray(value.pro)) {
    throw new Error("pro configuration is required");
  }
  const pro = value.pro as Record<string, unknown>;
  assertKnownKeys(
    pro,
    ["stack", "requestedCapabilities", "resolvedCapabilities", "cloud"],
    "pro",
  );
  if (!proStacks.includes(pro.stack as never)) {
    throw unsupportedValue("pro stack is unsupported", pro.stack, proStacks);
  }
  const requested = validateCapabilityList(
    pro.requestedCapabilities,
    "requested Pro capabilities",
  );
  const resolved = validateCapabilityList(
    pro.resolvedCapabilities,
    "resolved Pro capabilities",
  );
  const expected = resolveProCapabilities(requested);
  if (JSON.stringify(resolved) !== JSON.stringify(expected)) {
    throw new Error(
      "resolved Pro capabilities do not match requested capabilities; "
        + `expected resolvedCapabilities: ${JSON.stringify(expected)}`,
    );
  }
  const terraform = resolved.includes("terraform");
  if (terraform && !cloudProviders.includes(pro.cloud as never)) {
    throw unsupportedValue(
      "cloud is required when Terraform is selected",
      pro.cloud,
      cloudProviders,
    );
  }
  if (!terraform && pro.cloud !== undefined) {
    throw new Error("cloud is only allowed when Terraform is selected");
  }
  validateCommonOptionalKeys(value);
  assertValidProjectName(
    value.name,
    nameTargetsFor({
      projectType: "pro-backend",
      pro: { stack: pro.stack as string, resolvedCapabilities: resolved },
    }),
  );
  return value as unknown as ProPraxisConfig;
}

function validateCapabilityList(
  value: unknown,
  label: string,
): import("./pro").ProCapability[] {
  if (!Array.isArray(value)) {
    throw new Error(`${label} must be a list`);
  }
  const unsupported = value.find((item) => !isProCapability(item));
  if (unsupported !== undefined) {
    throw unsupportedValue(
      `${label} contain an unsupported capability`,
      unsupported,
      proCapabilities,
    );
  }
  if (new Set(value).size !== value.length) {
    throw new Error(`${label} must be unique`);
  }
  return value;
}

function schemaVersionError(
  version: unknown,
  supported: readonly number[],
  prefix = `schemaVersion must be ${supported.join(" or ")}`,
): Error {
  if (typeof version === "number" && version > CURRENT_SCHEMA_VERSION) {
    return new Error(
      `${prefix}; this configuration uses schemaVersion ${version}, written by a newer Praxis. Run it with the version in its praxisVersion field: npx praxiflow@<praxisVersion>`,
    );
  }
  return new Error(`${prefix}; got ${JSON.stringify(version) ?? "nothing"}`);
}

/** Run-time flags, praxisVersion and modules are optional; when present they must be well formed. */
function validateCommonOptionalKeys(value: Record<string, unknown>): void {
  for (const key of RUN_TIME_KEYS) {
    if (value[key] !== undefined && typeof value[key] !== "boolean") {
      throw new Error(`${key} must be boolean`);
    }
  }
  if (
    value.praxisVersion !== undefined &&
    (typeof value.praxisVersion !== "string" ||
      !/^\d+\.\d+\.\d+[0-9A-Za-z.+-]*$/.test(value.praxisVersion))
  ) {
    throw new Error("praxisVersion must be a version string such as 1.5.0");
  }
  if (
    value.modules !== undefined &&
    (!Array.isArray(value.modules) ||
      value.modules.some((item) => typeof item !== "string" || !/^[a-z0-9][a-z0-9.-]*$/.test(item)))
  ) {
    throw new Error("modules must be a list of Praxis module ids such as \"backend.express\"");
  }
}

function validateFrontend(value: unknown, language: Language): void {
  if (value === undefined) return;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("frontend must be an object");
  }
  const frontend = value as Record<string, unknown>;
  assertKnownKeys(frontend, ["framework", "styling", "ui"], "frontend");
  const frameworks: FrontendFramework[] = [
    "next",
    "vite",
    "vue",
    "astro",
    "angular",
  ];
  if (!frameworks.includes(frontend.framework as FrontendFramework)) {
    throw unsupportedValue(
      "frontend framework must be next, vite, vue, astro, or angular",
      frontend.framework,
      frameworks,
    );
  }
  if (frontend.styling !== "tailwind-shadcn") {
    throw new Error("frontend styling must be tailwind-shadcn");
  }
  if (frontend.framework === "angular" && language !== "typescript") {
    throw new Error("Angular templates require TypeScript");
  }
  validateFrontendUi(frontend.ui);
  if (
    (frontend.ui as { mode?: unknown } | undefined)?.mode === "template" &&
    !supportsUiTemplates(frontend.framework as string)
  ) {
    throw new Error("UI templates are React components and require next or vite");
  }
}

function validateFrontendUi(value: unknown): void {
  if (value === undefined) return;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("frontend UI configuration must be an object");
  }
  const ui = value as Record<string, unknown>;
  if (ui.mode === "starter") {
    assertKnownKeys(ui, ["mode"], "starter UI");
    return;
  }
  if (ui.mode === "template") {
    assertKnownKeys(ui, ["mode", "style"], "template UI");
    if (!isUiStyleId(ui.style)) {
      const replacement =
        typeof ui.style === "string" ? REMOVED_UI_STYLES[ui.style] : undefined;
      if (replacement) {
        throw new Error(
          `frontend UI style is unsupported: "${ui.style}" was one of the 40 styles removed in schemaVersion 3. The nearest hero is "${replacement}". Valid values: ${UI_STYLE_IDS.join(", ")}`,
        );
      }
      throw unsupportedValue("frontend UI style is unsupported", ui.style, UI_STYLE_IDS);
    }
    return;
  }
  throw new Error("frontend UI mode must be starter or template");
}

function validateBackend(value: unknown): void {
  if (value === undefined) return;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error("backend must be an object");
  }
  const backend = value as Record<string, unknown>;
  assertKnownKeys(
    backend,
    ["framework", "database", "auth", "cache"],
    "backend",
  );
  if (backend.framework !== "express") {
    throw new Error("backend framework must be express");
  }
  const databases: Database[] = ["postgres", "mongo", "none"];
  if (!databases.includes(backend.database as Database)) {
    throw unsupportedValue("backend database is unsupported", backend.database, databases);
  }
  const auths: AuthProvider[] = ["self-hosted", "clerk", "supabase", "none"];
  if (!auths.includes(backend.auth as AuthProvider)) {
    throw unsupportedValue("backend auth is unsupported", backend.auth, auths);
  }
  const caches: CacheProvider[] = ["redis", "memcached", "none"];
  if (!caches.includes(backend.cache as CacheProvider)) {
    throw unsupportedValue("backend cache is unsupported", backend.cache, caches);
  }
}

function assertKnownKeys(
  value: Record<string, unknown>,
  allowed: string[],
  section: string,
): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      throw new Error(`unknown ${section} configuration key "${key}"`);
    }
  }
}
