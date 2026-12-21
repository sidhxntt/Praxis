import {
  AuthProvider,
  CacheProvider,
  Database,
  DeploymentTarget,
  FrontendFramework,
  FrontendUi,
  Language,
  LegacyPraxisConfig,
  PackageManager,
  PraxisConfig,
  ProjectType,
  ProPraxisConfig,
} from "./legacy";
import { normalizeConfig } from "./normalize";
import { toEngineConfig } from "./view";
import {
  DEPLOYMENT_TARGETS_V4,
  FRONTEND_FRAMEWORKS_V4,
  FRONTEND_LANGUAGES,
  PACKAGE_MANAGERS_V4,
  SCHEMA_VERSION_4,
  STYLINGS_V4,
} from "./v4";

/*
 * The configuration entry point. Praxis writes schema version 4
 * (config/v4.ts) and reads versions 1 to 4 (config/normalize.ts).
 * validateConfig returns the engine view (config/view.ts), the 1.x-shaped
 * form the composer and the lifecycle commands read while the 1.x templates
 * serve 2.0.
 */

export type {
  AuthProvider,
  CacheProvider,
  Database,
  DeploymentTarget,
  FrontendFramework,
  FrontendUi,
  Language,
  LegacyPraxisConfig,
  PackageManager,
  PraxisConfig,
  ProjectType,
  ProPraxisConfig,
};
export {
  FLOW_SCHEMA_VERSIONS,
  LEGACY_SCHEMA_VERSION,
  PRO_SCHEMA_VERSIONS,
  RUN_TIME_KEYS,
} from "./legacy";
export type { PraxisConfigV4 } from "./v4";

/** The schema version Praxis writes. Versions 1, 2 and 3 are still read. */
export const CURRENT_SCHEMA_VERSION = SCHEMA_VERSION_4;
/** Every schema version Praxis reads. */
export const READABLE_SCHEMA_VERSIONS = [1, 2, 3, 4] as const;

/*
 * Allowed values, in the order the builder offers them. MongoDB, Memcached
 * and a database-less backend are no longer offered (F2, F3); 1.x records
 * that use them are still read and normalised (config/normalize.ts).
 */
export const PROJECT_TYPES = ["fullstack", "frontend", "backend"] as const;
export const LANGUAGES = FRONTEND_LANGUAGES;
export const FRONTEND_FRAMEWORKS = FRONTEND_FRAMEWORKS_V4;
export const STYLINGS = STYLINGS_V4;
export const BACKEND_FRAMEWORKS = ["express"] as const;
export const DATABASES = ["postgres"] as const;
export const DEPLOYMENT_TARGETS = DEPLOYMENT_TARGETS_V4;
export const PACKAGE_MANAGERS = PACKAGE_MANAGERS_V4;

/**
 * Validates a configuration of any supported schema version and returns the
 * engine view. Throws the validator's error (with the valid values where a
 * value is wrong), or NotAvailableYetError when this build cannot compose it.
 */
export function validateConfig(input: unknown): PraxisConfig {
  return toEngineConfig(normalizeConfig(input).config);
}

/** The recommended defaults: full-stack Next.js with an Express API, PostgreSQL and JWT accounts. */
export function quickConfig(name: string): LegacyPraxisConfig {
  return {
    schemaVersion: 3,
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
    // Deployment files are opt-in: quick mode must not write Vercel, Netlify,
    // Railway or Docker configuration nobody asked for.
    deployment: [],
    packageManager: "npm",
    installDependencies: true,
    initializeGit: true,
  };
}
