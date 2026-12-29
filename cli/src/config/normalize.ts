import { AUTH_CAPABILITIES, Capability, canonicalCapabilities, INFRASTRUCTURE_CAPABILITIES, resolveCapabilities } from "./capabilities";
import { LegacyPraxisConfig, PraxisConfig, ProPraxisConfig, validateLegacyConfig } from "./legacy";
import { isConfigV4Like, parseConfigV4, PraxisConfigV4, SCHEMA_VERSION_4 } from "./v4";
import { ConfigError } from "./errors";

/*
 * Reads any configuration Praxis has written (schema versions 1 to 4) and
 * returns it as schema version 4, with notices for what 2.0 changed in it.
 * The mapping is the table in spec section 14:
 *
 *   projectType fullstack|frontend|backend  shape (same value); backend: server, express
 *   projectType pro-backend                  shape backend; server; stack from pro.stack
 *                                            (python-django -> django, go-gin -> gin)
 *   backend.auth self-hosted                 auth.provider jwt
 *   backend.auth clerk|supabase|none         auth.provider (same value)
 *   pro jwt-auth / social-auth / fine-grained-auth
 *                                            auth.provider jwt / auth.social / auth.fineGrained
 *   pro kubernetes / terraform + cloud       infrastructure.kubernetes / infrastructure.terraform
 *   backend.cache redis                      capabilities.requested + redis-cache
 *   backend.cache memcached                  capabilities.requested + redis-cache, with a notice (F3)
 *   backend.database mongo                   database postgres, with a notice naming Convex (F2)
 *   backend.database none                    database postgres, with a notice
 *   language javascript with a backend       the backend is TypeScript, with a notice; the
 *                                            frontend stays JavaScript (F1)
 *   deployment                               split by target type: vercel and netlify to the
 *                                            frontend, railway and render to the backend, docker
 *                                            to every side the project has
 *
 * Nothing is written back: the file keeps its version until Praxis writes
 * the project's record again, and writing always produces version 4.
 */

export interface NormalizedConfig {
  config: PraxisConfigV4;
  /** What changed on the way to version 4, one sentence each, for the person running Praxis. */
  notices: string[];
}

export const NOTICES = {
  javascriptBackend:
    "Server backends are TypeScript only in Praxis 2.0: the JavaScript Express backend in this configuration is generated in TypeScript.",
  javascriptBackendWithFrontend:
    "Server backends are TypeScript only in Praxis 2.0: the JavaScript Express backend in this configuration is generated in TypeScript; the frontend stays JavaScript.",
  mongo:
    "MongoDB is no longer offered in Praxis 2.0: this backend uses PostgreSQL. For document-style data, choose the serverless Convex backend (--architecture serverless --platform convex).",
  noDatabase:
    "Every server backend includes PostgreSQL in Praxis 2.0: database \"none\" in this configuration is generated with PostgreSQL.",
  memcached:
    "Memcached is no longer offered in Praxis 2.0: caching uses Redis (capability redis-cache) instead.",
} as const;

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * The notices a 1.x record (complete, or a partial team preset) earns on its
 * way to version 4. Version 4 records earn none.
 */
export function legacyNotices(value: unknown): string[] {
  if (!isObject(value) || isConfigV4Like(value) || value.projectType === "pro-backend") return [];
  const backend = isObject(value.backend) ? value.backend : undefined;
  if (!backend) return [];
  const notices: string[] = [];
  if (value.language === "javascript") {
    notices.push(isObject(value.frontend) || value.projectType === "fullstack"
      ? NOTICES.javascriptBackendWithFrontend
      : NOTICES.javascriptBackend);
  }
  if (backend.database === "mongo") notices.push(NOTICES.mongo);
  if (backend.database === "none") notices.push(NOTICES.noDatabase);
  if (backend.cache === "memcached") notices.push(NOTICES.memcached);
  return notices;
}

/** Schema version 1 records may predate the cache and UI questions. */
function fillSchemaV1(value: Record<string, unknown>): Record<string, unknown> {
  if (value.schemaVersion !== 1) return value;
  let filled = value;
  if (isObject(value.backend) && !("cache" in value.backend)) {
    filled = { ...filled, backend: { ...value.backend, cache: "none" } };
  }
  if (isObject(value.frontend) && !("ui" in value.frontend)) {
    filled = { ...filled, frontend: { ...value.frontend, ui: { mode: "starter" } } };
  }
  return filled;
}

/** Any configuration version Praxis reads, as a validated version 4 record. */
export function normalizeConfig(input: unknown): NormalizedConfig {
  if (!isObject(input)) throw new ConfigError("configuration must be an object");
  if (isConfigV4Like(input)) return { config: parseConfigV4(input), notices: [] };
  return legacyToV4(validateLegacyConfig(fillSchemaV1(input)));
}

/** True when `value` is a 1.x record (or engine view) rather than a version 4 record. */
export function isLegacyConfig(value: unknown): boolean {
  return isObject(value) && !isConfigV4Like(value);
}

function provenanceOf(config: PraxisConfig): Record<string, unknown> {
  const record = config as unknown as Record<string, unknown>;
  const keep: Record<string, unknown> = {};
  for (const key of ["$schema", "praxisVersion", "exclude", "modules", "fingerprints", "installDependencies", "initializeGit"]) {
    if (record[key] !== undefined) keep[key] = record[key];
  }
  return keep;
}

/** A validated 1.x record (or engine view) as a version 4 record. */
export function legacyToV4(config: PraxisConfig): NormalizedConfig {
  return config.projectType === "pro-backend" ? proToV4(config) : flowToV4(config);
}

function proToV4(config: ProPraxisConfig): NormalizedConfig {
  const { pro } = config;
  const requested = new Set<Capability>(pro.requestedCapabilities);
  const resolved = new Set<Capability>(pro.resolvedCapabilities);
  // The engine view of a Django or Gin backend may carry a frontend and the
  // deployment targets of both sides; a 1.x Pro file has neither.
  const targets = config.deployment ?? [];
  const has = (target: string) => (targets as readonly string[]).includes(target);
  const raw: Record<string, unknown> = {
    ...provenanceOf(config),
    schemaVersion: SCHEMA_VERSION_4,
    name: config.name,
    shape: config.frontend ? "fullstack" : "backend",
    backend: {
      architecture: "server",
      stack: pro.stack === "python-django" ? "django" : "gin",
      database: "postgres",
      auth: {
        // fine-grained-auth implies jwt-auth, so either one means the built-in accounts.
        provider: resolved.has("jwt-auth") ? "jwt" : "none",
        social: requested.has("social-auth"),
        fineGrained: requested.has("fine-grained-auth"),
      },
      capabilities: {
        requested: canonicalCapabilities(
          [...requested].filter(
            (capability) =>
              !(AUTH_CAPABILITIES as readonly string[]).includes(capability)
              && !(INFRASTRUCTURE_CAPABILITIES as readonly string[]).includes(capability),
          ),
        ),
      },
      infrastructure: {
        kubernetes: requested.has("kubernetes"),
        terraform: resolved.has("terraform") ? pro.cloud ?? null : null,
      },
      deployment: ["railway", "render", "docker"].filter(has),
    },
  };
  if (config.frontend) {
    raw.frontend = {
      framework: config.frontend.framework,
      language: config.language ?? "typescript",
      styling: config.frontend.styling,
      ui: config.frontend.ui ?? { mode: "starter" },
      deployment: ["vercel", "netlify", "docker"].filter(has),
    };
    raw.packageManager = config.packageManager ?? "npm";
    if (config.packageManagerVersion !== undefined) raw.packageManagerVersion = config.packageManagerVersion;
  }
  return { config: parseConfigV4(raw), notices: [] };
}

function flowToV4(config: LegacyPraxisConfig): NormalizedConfig {
  const notices = legacyNotices(config);
  const has = (target: string) => (config.deployment as readonly string[]).includes(target);
  for (const target of ["vercel", "netlify"]) {
    if (has(target) && !config.frontend) throw new ConfigError(`${target} requires a frontend project`);
  }
  for (const target of ["railway", "render"]) {
    if (has(target) && config.serverless) {
      throw new ConfigError(`${target} hosts server backends: a ${config.serverless.platform} backend is deployed by its platform`);
    }
    if (has(target) && !config.backend) throw new ConfigError(`${target} requires a backend project`);
  }
  const raw: Record<string, unknown> = {
    ...provenanceOf(config),
    schemaVersion: SCHEMA_VERSION_4,
    name: config.name,
    shape: config.projectType,
  };
  if (config.backend) {
    const { auth, cache, server } = config.backend;
    raw.backend = {
      architecture: "server",
      stack: "express",
      database: "postgres",
      auth: {
        provider: auth === "self-hosted" ? "jwt" : auth,
        social: server?.auth?.social ?? false,
        fineGrained: server?.auth?.fineGrained ?? false,
      },
      // The engine view of an Express backend with infrastructure carries it as `server`,
      // whose list is the requested one as the record has it; `cache` is then only
      // the resolved answer (redis when a requested capability implies it), so it adds
      // redis-cache only when nothing requested already brings it.
      capabilities: {
        requested: server
          ? [
            ...server.requested,
            ...(cache !== "none" && !resolveCapabilities(server.requested).includes("redis-cache") ? ["redis-cache"] : []),
          ]
          : cache === "none" ? [] : ["redis-cache"],
      },
      infrastructure: server ? { ...server.infrastructure } : { kubernetes: false, terraform: null },
      deployment: ["railway", "render", "docker"].filter(has),
    };
  }
  // The engine view of a serverless backend carries the version 4 backend as is.
  if (config.serverless) raw.backend = config.serverless;
  if (config.frontend) {
    raw.frontend = {
      framework: config.frontend.framework,
      language: config.language,
      styling: config.frontend.styling,
      ui: config.frontend.ui ?? { mode: "starter" },
      deployment: ["vercel", "netlify", "docker"].filter(has),
    };
  }
  raw.packageManager = config.packageManager;
  if (config.packageManagerVersion !== undefined) raw.packageManagerVersion = config.packageManagerVersion;
  return { config: parseConfigV4(raw), notices };
}
