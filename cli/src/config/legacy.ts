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
  supportsUiTemplate,
  UI_STYLE_IDS,
  UiStyleId,
  unsupportedUiTemplateMessage,
} from "../ui/catalog";
import { assertValidProjectName, nameTargetsFor } from "./name";
import { REMOVED_UI_STYLES, unsupportedValue } from "./suggest";
import type { CloudProvider, Capability } from "./capabilities";
import type { ServerlessBackend } from "./v4";
import { ConfigError } from "./errors";

/*
 * Praxis 1.x records (schema versions 1, 2 and 3) and the engine view.
 *
 * Praxis 2.0 writes schema version 4 (config/v4.ts). Versions 1 to 3 are
 * still read: validateLegacyConfig checks them with the 1.x rules and
 * messages, and config/normalize.ts turns them into version 4.
 *
 * The same 1.x shape is also the "engine view" (PraxisConfig): the in-memory
 * form the composer, the agent docs and the lifecycle commands read while the
 * 1.x templates still serve 2.0 (config/view.ts builds it from a version 4
 * record). It always carries schemaVersion 3, so validating it again is
 * lossless. The value lists below are the 1.x lists, including the MongoDB
 * and Memcached values that are still read (and normalised away).
 */
export const PROJECT_TYPES = ["fullstack", "frontend", "backend"] as const;
export const LANGUAGES = ["typescript", "javascript"] as const;
export const FRONTEND_FRAMEWORKS = ["next", "vite", "vue", "astro", "angular"] as const;
export const STYLINGS = ["tailwind-shadcn"] as const;
export const BACKEND_FRAMEWORKS = ["express"] as const;
export const DATABASES = ["postgres", "mongo", "none"] as const;
export const AUTH_PROVIDERS = ["self-hosted", "clerk", "supabase", "none"] as const;
export const CACHE_PROVIDERS = ["redis", "memcached", "none"] as const;
export const DEPLOYMENT_TARGETS = ["vercel", "netlify", "railway", "render", "docker"] as const;
export const PACKAGE_MANAGERS = ["npm", "pnpm", "yarn", "bun"] as const;

export type ProjectType = (typeof PROJECT_TYPES)[number];
export type Language = (typeof LANGUAGES)[number];
export type FrontendFramework = (typeof FRONTEND_FRAMEWORKS)[number];
export type FrontendUi =
  | { mode: "starter" }
  | { mode: "template"; style: UiStyleId };
export type Database = (typeof DATABASES)[number];
export type AuthProvider = (typeof AUTH_PROVIDERS)[number];
export type CacheProvider = (typeof CACHE_PROVIDERS)[number];
export type DeploymentTarget = (typeof DEPLOYMENT_TARGETS)[number];
export type PackageManager = (typeof PACKAGE_MANAGERS)[number];

/**
 * The last 1.x schema version, and the version the engine view carries.
 * Version 3 removed the 40 brand-named UI styles of Praxis 1.4.x and dropped
 * the run-time flags (installDependencies, initializeGit) from the record.
 * Flow version 1 and Pro version 2 are still read.
 */
export const LEGACY_SCHEMA_VERSION = 3;
export const FLOW_SCHEMA_VERSIONS = [1, LEGACY_SCHEMA_VERSION] as const;
export const PRO_SCHEMA_VERSIONS = [2, LEGACY_SCHEMA_VERSION] as const;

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
  /**
   * Provenance: "sha256:<hex>" of praxis.fingerprints.json, which records the
   * SHA-256 of every file as Praxis wrote it.
   */
  fingerprints?: string;
}

export interface LegacyPraxisConfig extends RunTimeOptions {
  schemaVersion: (typeof FLOW_SCHEMA_VERSIONS)[number];
  name: string;
  projectType: ProjectType;
  /**
   * The frontend's language ("typescript" for a backend-only project). The
   * Express backend is TypeScript whatever this says (F1); the composer
   * matches `language` selectors per side (composer/manifest.ts).
   */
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
    /**
     * Engine view only (schemaVersion 3, never written to a file): the version 4
     * requested capabilities and infrastructure of an Express backend, when they
     * say more than `cache` (Kubernetes, Terraform and the capabilities realised
     * in them). config/view.ts sets it and config/normalize.ts reads it back.
     */
    server?: ExpressServerView;
  };
  /**
   * Engine view only (schemaVersion 3, never written to a file): the version 4
   * serverless backend (Convex or Supabase), which has no 1.x shape. It takes
   * the place of `backend`; the two never appear together. config/view.ts
   * sets it and config/normalize.ts reads it back.
   */
  serverless?: ServerlessBackend;
  deployment: DeploymentTarget[];
  packageManager: PackageManager;
  /**
   * The exact release written to package.json's `packageManager` field, and
   * used by the Dockerfiles, CI and deploy files. Recorded so a regenerated
   * project pins the same release. When absent, generation uses the installed
   * tool's version, or the default in composer/packageManagers.ts.
   */
  packageManagerVersion?: string;
}

/** The part of a version 4 Express backend the 1.x backend shape has no field for. */
export interface ExpressServerView {
  requested: Capability[];
  infrastructure: { kubernetes: boolean; terraform: CloudProvider | null };
  /** Social sign-in and fine-grained permissions (backend.auth.social, fineGrained), when either is chosen. */
  auth?: { social: boolean; fineGrained: boolean };
}

export interface ProPraxisConfig extends RunTimeOptions {
  schemaVersion: (typeof PRO_SCHEMA_VERSIONS)[number];
  name: string;
  projectType: "pro-backend";
  pro: ProConfig;
  /**
   * Engine view only (schemaVersion 3, never written to a file): a Django or
   * Gin backend paired with a frontend (spec 8). The view keeps the 1.x
   * "pro-backend" type, so every Django- and Gin-specific path still applies,
   * and carries the frontend side as a 1.x Flow record does: the frontend,
   * its language, the Node package manager and its release. Use
   * isFullstackView to ask whether the project has a frontend.
   */
  frontend?: LegacyPraxisConfig["frontend"];
  language?: Language;
  packageManager?: PackageManager;
  packageManagerVersion?: string;
  /**
   * Engine view only: the deployment targets of both sides (docker, railway,
   * render for the backend; vercel, netlify, docker for the frontend), in
   * composition order. Absent means none.
   */
  deployment?: DeploymentTarget[];
}

/**
 * True for a full-stack project: a 1.x Flow full-stack record, or the engine
 * view of a Django or Gin backend paired with a frontend.
 */
export function isFullstackView(config: PraxisConfig): boolean {
  return config.projectType === "fullstack" || (config.projectType === "pro-backend" && config.frontend !== undefined);
}

/**
 * The Node side of a project as a 1.x Flow record, for the code that writes
 * package.json, the lockfile policy and the Node install commands: the
 * configuration itself for a Flow record, the frontend side of a Django or
 * Gin full-stack view (projectType fullstack, no backend: the Python or Go
 * backend is no workspace), and undefined for a Django or Gin backend alone.
 */
export function nodeSide(config: PraxisConfig): LegacyPraxisConfig | undefined {
  if (config.projectType !== "pro-backend") return config;
  if (config.frontend === undefined) return undefined;
  return {
    schemaVersion: LEGACY_SCHEMA_VERSION,
    name: config.name,
    projectType: "fullstack",
    language: config.language ?? "typescript",
    frontend: config.frontend,
    deployment: config.deployment ?? [],
    packageManager: config.packageManager ?? "npm",
    ...(config.packageManagerVersion !== undefined ? { packageManagerVersion: config.packageManagerVersion } : {}),
    ...(config.praxisVersion !== undefined ? { praxisVersion: config.praxisVersion } : {}),
  };
}

export type PraxisConfig = LegacyPraxisConfig | ProPraxisConfig;

const topLevelKeys = new Set([
  "$schema",
  "schemaVersion",
  "name",
  "projectType",
  "language",
  "frontend",
  "backend",
  "serverless",
  "deployment",
  "packageManager",
  "packageManagerVersion",
  "installDependencies",
  "initializeGit",
  "praxisVersion",
  "modules",
  "fingerprints",
]);

/**
 * Every top-level key a 1.x record (flow or Pro) may hold. A key outside this
 * list and outside version 4 is one no Praxis version writes.
 */
export const LEGACY_RECORD_KEYS: readonly string[] = [...topLevelKeys, "pro"];

/** Validates a 1.x record (or an engine view) with the 1.x rules and messages. */
export function validateLegacyConfig(input: unknown): PraxisConfig {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ConfigError("configuration must be an object");
  }

  const value = input as Record<string, unknown>;
  if (value.projectType === "pro-backend") {
    return validateProConfig(value);
  }
  for (const key of Object.keys(value)) {
    if (!topLevelKeys.has(key)) {
      throw unknownKey("", key, [...topLevelKeys]);
    }
  }

  if (!(FLOW_SCHEMA_VERSIONS as readonly unknown[]).includes(value.schemaVersion)) {
    throw schemaVersionError(value.schemaVersion, FLOW_SCHEMA_VERSIONS);
  }
  assertValidProjectName(value.name, ["directory"]);

  if (!(PROJECT_TYPES as readonly unknown[]).includes(value.projectType)) {
    throw unsupportedValue("projectType is unsupported", value.projectType, [...PROJECT_TYPES, "pro-backend"]);
  }
  const projectType = value.projectType as ProjectType;

  if (projectType !== "backend" && !value.frontend) {
    throw new ConfigError("frontend configuration is required");
  }
  if (projectType === "backend" && value.frontend) {
    throw new ConfigError("frontend configuration is not allowed");
  }
  const serverless = value.serverless;
  if (serverless !== undefined) {
    // The engine view of a serverless backend; its contents are validated as
    // version 4 when the view is normalised (config/normalize.ts).
    if (value.schemaVersion !== LEGACY_SCHEMA_VERSION) {
      throw new ConfigError(`serverless is part of the engine view only (schemaVersion ${LEGACY_SCHEMA_VERSION}); write a schema version 4 record instead`);
    }
    if (!serverless || typeof serverless !== "object" || Array.isArray(serverless)
      || (serverless as Record<string, unknown>).architecture !== "serverless") {
      throw new ConfigError("serverless must be a serverless backend ({ architecture: \"serverless\", platform, auth, capabilities, environments })");
    }
    if (value.backend !== undefined) throw new ConfigError("backend and serverless cannot both be set");
  }
  if (projectType !== "frontend" && !value.backend && serverless === undefined) {
    throw new ConfigError("backend configuration is required");
  }
  if (projectType === "frontend" && serverless !== undefined) {
    throw new ConfigError("backend configuration is not allowed");
  }
  if (projectType === "frontend" && value.backend) {
    throw new ConfigError("backend configuration is not allowed");
  }

  if (!(LANGUAGES as readonly unknown[]).includes(value.language)) {
    throw unsupportedValue("language must be typescript or javascript", value.language, LANGUAGES);
  }

  validateFrontend(value.frontend, value.language as Language);
  validateBackend(value.backend, value.schemaVersion);

  const deployments: readonly unknown[] = DEPLOYMENT_TARGETS;
  if (!Array.isArray(value.deployment)) {
    throw new ConfigError("deployment must be a list of targets");
  }
  const unsupportedTarget = value.deployment.find((item) => !deployments.includes(item));
  if (unsupportedTarget !== undefined) {
    throw unsupportedValue("deployment contains an unsupported target", unsupportedTarget, DEPLOYMENT_TARGETS);
  }
  if (new Set(value.deployment).size !== value.deployment.length) {
    throw new ConfigError("deployment targets must be unique");
  }

  if (!(PACKAGE_MANAGERS as readonly unknown[]).includes(value.packageManager)) {
    throw unsupportedValue("packageManager is unsupported", value.packageManager, PACKAGE_MANAGERS);
  }
  validatePackageManagerVersion(value.packageManager as PackageManager, value.packageManagerVersion);
  validateCommonOptionalKeys(value);
  assertValidProjectName(value.name, nameTargetsFor({ projectType }));

  return value as unknown as PraxisConfig;
}

/**
 * packageManagerVersion is optional; when present it is an exact release
 * (x.y.z) of a major Praxis supports: Yarn means Yarn 1.
 */
function validatePackageManagerVersion(packageManager: PackageManager, version: unknown): void {
  if (version === undefined) return;
  if (typeof version !== "string" || !/^\d+\.\d+\.\d+$/.test(version)) {
    throw new ConfigError(
      `packageManagerVersion must be an exact release such as 1.22.22; got ${JSON.stringify(version)}`,
    );
  }
  if (packageManager === "yarn" && !version.startsWith("1.")) {
    throw new ConfigError(
      `packageManagerVersion ${version} is not Yarn 1: Praxis projects support Yarn 1 (classic) only`,
    );
  }
}

const PRO_VIEW_KEYS = ["frontend", "language", "packageManager", "packageManagerVersion", "deployment"] as const;

/**
 * The engine-view keys of a Django or Gin backend (ProPraxisConfig): a 1.x Pro
 * file never has them, so they are known keys with schemaVersion 3 only, and
 * are checked with the Flow rules. A frontend needs its language and the Node
 * package manager; deployment alone (a backend-only project) needs neither.
 */
function validateProView(value: Record<string, unknown>): void {
  if (value.frontend !== undefined) {
    if (!(LANGUAGES as readonly unknown[]).includes(value.language)) {
      throw unsupportedValue("language must be typescript or javascript", value.language, LANGUAGES);
    }
    validateFrontend(value.frontend, value.language as Language);
    if (!(PACKAGE_MANAGERS as readonly unknown[]).includes(value.packageManager)) {
      throw unsupportedValue("packageManager is unsupported", value.packageManager, PACKAGE_MANAGERS);
    }
    validatePackageManagerVersion(value.packageManager as PackageManager, value.packageManagerVersion);
  } else if (value.language !== undefined || value.packageManager !== undefined || value.packageManagerVersion !== undefined) {
    throw new ConfigError("language and packageManager on a pro-backend record go with its frontend");
  }
  if (value.deployment !== undefined) {
    if (!Array.isArray(value.deployment)) throw new ConfigError("deployment must be a list of targets");
    const unsupported = value.deployment.find((item) => !(DEPLOYMENT_TARGETS as readonly unknown[]).includes(item));
    if (unsupported !== undefined) {
      throw unsupportedValue("deployment contains an unsupported target", unsupported, DEPLOYMENT_TARGETS);
    }
    if (new Set(value.deployment).size !== value.deployment.length) throw new ConfigError("deployment targets must be unique");
  }
}

function validateProConfig(value: Record<string, unknown>): ProPraxisConfig {
  const keys = new Set([
    "$schema",
    "schemaVersion",
    "name",
    "projectType",
    "pro",
    "installDependencies",
    "initializeGit",
    "praxisVersion",
    "modules",
    "fingerprints",
    // The engine view (schemaVersion 3) of a Django or Gin backend with a frontend or
    // deployment targets; a 1.x Pro file (schemaVersion 2) never has them.
    ...(value.schemaVersion === LEGACY_SCHEMA_VERSION ? PRO_VIEW_KEYS : []),
  ]);
  for (const key of Object.keys(value)) {
    if (!keys.has(key)) throw unknownKey("", key, [...keys]);
  }
  if (PRO_VIEW_KEYS.some((key) => value[key] !== undefined)) validateProView(value);
  if (!(PRO_SCHEMA_VERSIONS as readonly unknown[]).includes(value.schemaVersion)) {
    throw schemaVersionError(
      value.schemaVersion,
      PRO_SCHEMA_VERSIONS,
      "pro-backend requires schemaVersion 2 or 3",
    );
  }
  assertValidProjectName(value.name, ["directory"]);
  if (!value.pro || typeof value.pro !== "object" || Array.isArray(value.pro)) {
    throw new ConfigError("pro configuration is required");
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
    throw new ConfigError(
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
    throw new ConfigError("cloud is only allowed when Terraform is selected");
  }
  validateCommonOptionalKeys(value);
  assertValidProjectName(
    value.name,
    nameTargetsFor({
      projectType: "pro-backend",
      pro: { stack: pro.stack as string, resolvedCapabilities: resolved },
      frontend: value.frontend,
    }),
  );
  return value as unknown as ProPraxisConfig;
}

function validateCapabilityList(
  value: unknown,
  label: string,
): import("./pro").ProCapability[] {
  if (!Array.isArray(value)) {
    throw new ConfigError(`${label} must be a list`);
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
    throw new ConfigError(`${label} must be unique`);
  }
  return value;
}

function schemaVersionError(
  version: unknown,
  supported: readonly number[],
  prefix = `schemaVersion must be ${supported.join(" or ")}`,
): Error {
  if (version === 4) {
    return new ConfigError(
      `${prefix} for a configuration with "projectType"; schemaVersion 4 describes the project with "shape", "backend.architecture" and "backend.stack" instead (run praxiflow schema)`,
    );
  }
  if (typeof version === "number" && version > 4) {
    return new ConfigError(
      `${prefix}; this configuration uses schemaVersion ${version}, written by a newer Praxis. Run it with the version in its praxisVersion field: npx praxiflow@<praxisVersion>`,
    );
  }
  return new ConfigError(`${prefix}; got ${JSON.stringify(version) ?? "nothing"}`);
}

/** Run-time flags, praxisVersion, modules and fingerprints are optional; when present they must be well formed. */
function validateCommonOptionalKeys(value: Record<string, unknown>): void {
  for (const key of RUN_TIME_KEYS) {
    if (value[key] !== undefined && typeof value[key] !== "boolean") {
      throw new ConfigError(`${key} must be boolean`);
    }
  }
  if (
    value.praxisVersion !== undefined &&
    (typeof value.praxisVersion !== "string" ||
      !/^\d+\.\d+\.\d+[0-9A-Za-z.+-]*$/.test(value.praxisVersion))
  ) {
    throw new ConfigError("praxisVersion must be a version string such as 1.5.0");
  }
  if (
    value.modules !== undefined &&
    (!Array.isArray(value.modules) ||
      value.modules.some((item) => typeof item !== "string" || !/^[a-z0-9][a-z0-9.-]*$/.test(item)))
  ) {
    throw new ConfigError("modules must be a list of Praxis module ids such as \"backend.express\"");
  }
  if (
    value.fingerprints !== undefined &&
    (typeof value.fingerprints !== "string" || !/^sha256:[0-9a-f]{64}$/.test(value.fingerprints))
  ) {
    throw new ConfigError("fingerprints must be \"sha256:\" followed by 64 hexadecimal digits");
  }
}

function validateFrontend(value: unknown, language: Language): void {
  if (value === undefined) return;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ConfigError("frontend must be an object");
  }
  const frontend = value as Record<string, unknown>;
  assertKnownKeys(frontend, ["framework", "styling", "ui"], "frontend");
  if (!(FRONTEND_FRAMEWORKS as readonly unknown[]).includes(frontend.framework)) {
    throw unsupportedValue(
      "frontend framework must be next, vite, vue, astro, or angular",
      frontend.framework,
      FRONTEND_FRAMEWORKS,
    );
  }
  if (!(STYLINGS as readonly unknown[]).includes(frontend.styling)) {
    throw unsupportedValue("frontend styling must be tailwind-shadcn", frontend.styling, STYLINGS);
  }
  if (frontend.framework === "angular" && language !== "typescript") {
    throw new ConfigError("Angular templates require TypeScript");
  }
  validateFrontendUi(frontend.ui);
  if (
    (frontend.ui as { mode?: unknown } | undefined)?.mode === "template" &&
    !supportsUiTemplate((frontend.ui as { style: string }).style, frontend.framework as string)
  ) {
    throw new ConfigError(unsupportedUiTemplateMessage((frontend.ui as { style: string }).style, frontend.framework as string));
  }
}

function validateFrontendUi(value: unknown): void {
  if (value === undefined) return;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ConfigError("frontend UI configuration must be an object");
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
        throw new ConfigError(
          `frontend UI style is unsupported: "${ui.style}" was one of the 40 styles removed in schemaVersion 3. The nearest hero is "${replacement}". Valid values: ${UI_STYLE_IDS.join(", ")}`,
        );
      }
      throw unsupportedValue("frontend UI style is unsupported", ui.style, UI_STYLE_IDS);
    }
    return;
  }
  throw unsupportedValue("frontend UI mode must be starter or template", ui.mode, ["starter", "template"]);
}

function validateBackend(value: unknown, schemaVersion: unknown): void {
  if (value === undefined) return;
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ConfigError("backend must be an object");
  }
  const { server: serverView, ...backend } = value as Record<string, unknown>;
  assertKnownKeys(
    backend,
    ["framework", "database", "auth", "cache"],
    "backend",
  );
  if (serverView !== undefined) {
    // The engine view of an Express backend with infrastructure; its contents are
    // validated as version 4 when the view is normalised (config/normalize.ts).
    if (schemaVersion !== LEGACY_SCHEMA_VERSION) {
      throw new ConfigError(`backend.server is part of the engine view only (schemaVersion ${LEGACY_SCHEMA_VERSION}); write a schema version 4 record instead`);
    }
    const server = serverView as Record<string, unknown> | null;
    if (!server || typeof server !== "object" || Array.isArray(server)
      || !Array.isArray(server.requested) || !server.infrastructure || typeof server.infrastructure !== "object") {
      throw new ConfigError("backend.server must be { requested, infrastructure: { kubernetes, terraform } }");
    }
  }
  if (!(BACKEND_FRAMEWORKS as readonly unknown[]).includes(backend.framework)) {
    throw unsupportedValue("backend framework must be express", backend.framework, BACKEND_FRAMEWORKS);
  }
  if (!(DATABASES as readonly unknown[]).includes(backend.database)) {
    throw unsupportedValue("backend database is unsupported", backend.database, DATABASES);
  }
  if (!(AUTH_PROVIDERS as readonly unknown[]).includes(backend.auth)) {
    throw unsupportedValue("backend auth is unsupported", backend.auth, AUTH_PROVIDERS);
  }
  if (!(CACHE_PROVIDERS as readonly unknown[]).includes(backend.cache)) {
    throw unsupportedValue("backend cache is unsupported", backend.cache, CACHE_PROVIDERS);
  }
}

function assertKnownKeys(
  value: Record<string, unknown>,
  allowed: string[],
  section: string,
): void {
  for (const key of Object.keys(value)) {
    if (!allowed.includes(key)) {
      throw unknownKey(`${section} `, key, allowed);
    }
  }
}

/** `unknown <section>configuration key "x". Did you mean "y"? Valid keys: ...` */
function unknownKey(section: string, key: string, allowed: readonly string[]): Error {
  const error = unsupportedValue(`unknown ${section}configuration key`, key, allowed);
  const hint = error.suggestion ? ` Did you mean "${error.suggestion}"?` : "";
  error.message = `unknown ${section}configuration key "${key}".${hint} Valid keys: ${allowed.join(", ")}`;
  return error;
}
