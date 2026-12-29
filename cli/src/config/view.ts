import { Capability, canonicalCapabilities } from "./capabilities";
import { ExpressServerView, LEGACY_SCHEMA_VERSION, LegacyPraxisConfig, PraxisConfig, ProPraxisConfig } from "./legacy";
import { resolveModules } from "./resolver";
import { DEPLOYMENT_TARGETS_V4, PraxisConfigV4, ServerBackend } from "./v4";

/**
 * The engine view: a version 4 record in the 1.x shape (schema version 3)
 * that the composer, the agent files and the lifecycle commands read while
 * the 1.x templates serve 2.0. Express and frontend-only projects become 1.x
 * Flow records; a Django or Gin backend becomes a 1.x "pro-backend" record; a
 * Convex or Supabase backend becomes a Flow record whose `serverless` field
 * holds the version 4 backend (it has no 1.x shape).
 *
 * Configurations this build cannot compose (Clerk on Django or Gin, ...)
 * have no view: toEngineConfig
 * throws NotAvailableYetError naming the first module that is missing, the
 * same error resolveModules gives.
 */
export function toEngineConfig(config: PraxisConfigV4): PraxisConfig {
  // Throws for a module this build cannot compose, before anything else.
  resolveModules(config);
  const extras = provenance(config);
  const backend = config.backend;
  if (backend?.architecture === "server" && backend.stack !== "express") {
    return { ...extras, ...proView(config, backend) } as ProPraxisConfig;
  }
  const frontend = config.frontend;
  if (backend && backend.architecture === "serverless") {
    // A serverless backend has no 1.x shape: the view carries the version 4
    // backend as `serverless` and the frontend side as in 1.x.
    return {
      ...extras,
      schemaVersion: LEGACY_SCHEMA_VERSION,
      name: config.name,
      projectType: config.shape,
      language: frontend?.language ?? "typescript",
      ...(frontend
        ? { frontend: { framework: frontend.framework, styling: frontend.styling, ui: frontend.ui } }
        : {}),
      serverless: backend,
      deployment: DEPLOYMENT_TARGETS_V4.filter((target) => frontend?.deployment.includes(target)),
      packageManager: config.packageManager ?? "npm",
      ...(config.packageManagerVersion !== undefined ? { packageManagerVersion: config.packageManagerVersion } : {}),
    };
  }
  const targets = new Set<string>([...(frontend?.deployment ?? []), ...(backend?.deployment ?? [])]);
  const view: LegacyPraxisConfig = {
    ...extras,
    schemaVersion: LEGACY_SCHEMA_VERSION,
    name: config.name,
    projectType: config.shape,
    language: frontend?.language ?? "typescript",
    ...(frontend
      ? { frontend: { framework: frontend.framework, styling: frontend.styling, ui: frontend.ui } }
      : {}),
    ...(backend
      ? {
          backend: {
            framework: "express" as const,
            database: backend.database,
            auth: backend.auth.provider === "jwt" ? "self-hosted" as const : backend.auth.provider,
            cache: backend.capabilities.resolved.includes("redis-cache") ? "redis" as const : "none" as const,
            ...expressServerView(backend),
          },
        }
      : {}),
    deployment: DEPLOYMENT_TARGETS_V4.filter((target) => targets.has(target)),
    packageManager: config.packageManager ?? "npm",
    ...(config.packageManagerVersion !== undefined ? { packageManagerVersion: config.packageManagerVersion } : {}),
  };
  return view;
}

/**
 * What an Express backend chose beyond the 1.x shape (Kubernetes, Terraform,
 * the capabilities realised in them, social sign-in and fine-grained
 * permissions), carried as `server` so the composer's
 * selectors see it. Left out when `cache` says everything, so the view of
 * every other Express backend is the 1.x shape it always was.
 */
function expressServerView(backend: ServerBackend): { server?: ExpressServerView } {
  const { requested } = backend.capabilities;
  const { kubernetes, terraform } = backend.infrastructure;
  const { social, fineGrained } = backend.auth;
  const auth = social || fineGrained ? { auth: { social, fineGrained } } : {};
  if (!kubernetes && terraform === null && !social && !fineGrained && requested.every((capability) => capability === "redis-cache")) return {};
  return { server: { requested: [...requested], infrastructure: { kubernetes, terraform }, ...auth } };
}

function proView(config: PraxisConfigV4, backend: ServerBackend): Omit<ProPraxisConfig, "installDependencies" | "initializeGit"> {
  // In 1.x, "explicitly selected" covered the authentication and
  // infrastructure capabilities too; Kubernetes counts as chosen when the
  // record chooses it, not when another capability implies it.
  const chosen: Capability[] = [...backend.capabilities.requested];
  if (backend.auth.provider === "jwt") chosen.push("jwt-auth");
  if (backend.auth.social) chosen.push("social-auth");
  if (backend.auth.fineGrained) chosen.push("fine-grained-auth");
  if (backend.infrastructure.kubernetes) chosen.push("kubernetes");
  if (backend.infrastructure.terraform !== null) chosen.push("terraform");
  const frontend = config.frontend;
  const targets = new Set<string>([...(frontend?.deployment ?? []), ...backend.deployment]);
  return {
    schemaVersion: LEGACY_SCHEMA_VERSION,
    name: config.name,
    projectType: "pro-backend",
    // A Django or Gin backend beside a frontend (spec 8): the frontend side as
    // a 1.x Flow record carries it. Left out of a backend-only view, so its
    // view is the 1.x Pro shape it always was.
    ...(frontend
      ? {
          frontend: { framework: frontend.framework, styling: frontend.styling, ui: frontend.ui },
          language: frontend.language,
          packageManager: config.packageManager ?? "npm",
          ...(config.packageManagerVersion !== undefined ? { packageManagerVersion: config.packageManagerVersion } : {}),
        }
      : {}),
    ...(targets.size > 0 ? { deployment: DEPLOYMENT_TARGETS_V4.filter((target) => targets.has(target)) } : {}),
    pro: {
      stack: backend.stack === "django" ? "python-django" : "go-gin",
      requestedCapabilities: canonicalCapabilities(chosen),
      resolvedCapabilities: [...backend.capabilities.resolved],
      ...(backend.infrastructure.terraform !== null ? { cloud: backend.infrastructure.terraform } : {}),
    },
  };
}

function provenance(config: PraxisConfigV4): Partial<PraxisConfig> {
  const record = config as unknown as Record<string, unknown>;
  const keep: Record<string, unknown> = {};
  for (const key of ["$schema", "praxisVersion", "exclude", "modules", "fingerprints", "installDependencies", "initializeGit"]) {
    if (record[key] !== undefined) keep[key] = record[key];
  }
  return keep as Partial<PraxisConfig>;
}
