// Typed environment access for Edge Functions. Only index.ts files call these
// helpers (handlers receive values as arguments), so every name a function
// needs appears as a string literal on a requireEnv / optionalEnv /
// featureEnabled line, where scripts/verify-secrets.sh finds it.

import policyJson from "./operational_policy.json" with { type: "json" };

/** Where configuration is read from: Deno.env in functions, a Map in tests. */
export interface EnvSource {
  get(name: string): string | undefined;
}

export function denoEnv(): EnvSource {
  return { get: (name) => Deno.env.get(name) };
}

/** A missing or invalid setting. The message names the key, never the value. */
export class ConfigError extends Error {
  constructor(readonly key: string, message: string) {
    super(message);
    this.name = "ConfigError";
  }
}

export interface RequireOptions {
  /** Refuse shorter values (signing secrets need at least 32 characters). */
  minLength?: number;
}

export function requireEnv(env: EnvSource, name: string, options: RequireOptions = {}): string {
  const value = env.get(name)?.trim();
  if (!value) {
    throw new ConfigError(name, `Missing required environment variable ${name}. See supabase/.env.example.`);
  }
  if (options.minLength !== undefined && value.length < options.minLength) {
    throw new ConfigError(name, `${name} must be at least ${options.minLength} characters long.`);
  }
  return value;
}

export function optionalEnv(env: EnvSource, name: string): string | undefined {
  const value = env.get(name)?.trim();
  return value ? value : undefined;
}

/**
 * A feature gate: live only when the gate variable is exactly "true" and every
 * variable the feature needs is set. Anything else means "off", so a missing
 * provider key in development logs what would have been sent and sends nothing.
 */
export function featureEnabled(env: EnvSource, gate: string, required: readonly string[]): boolean {
  if (env.get(gate) !== "true") return false;
  return required.every((name) => Boolean(env.get(name)?.trim()));
}

/**
 * Parses ALLOWED_ORIGINS: a comma-separated list of exact origins
 * (`https://app.example.com`). Empty means no cross-origin access. A wildcard
 * is refused: list each origin instead.
 */
export function parseAllowedOrigins(raw: string | undefined, key = "ALLOWED_ORIGINS"): string[] {
  if (!raw?.trim()) return [];
  return raw.split(",").map((item) => item.trim()).filter(Boolean).map((item) => {
    if (item === "*") {
      throw new ConfigError(key, `${key} must list exact origins; "*" is not allowed.`);
    }
    let origin: string;
    try {
      origin = new URL(item).origin;
    } catch {
      throw new ConfigError(key, `${key} contains an entry that is not a URL origin.`);
    }
    if (origin !== item) {
      throw new ConfigError(key, `${key} entries must be bare origins such as https://app.example.com.`);
    }
    return origin;
  });
}

/**
 * The platform values every function may need. SUPABASE_URL,
 * SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are provided by the platform
 * (hosted and `supabase functions serve`); they are never set as secrets.
 */
export interface PlatformConfig {
  supabaseUrl: string;
  anonKey: string;
  serviceRoleKey: string;
  allowedOrigins: string[];
}

export function loadPlatformConfig(env: EnvSource): PlatformConfig {
  return {
    supabaseUrl: requireEnv(env, "SUPABASE_URL"),
    anonKey: requireEnv(env, "SUPABASE_ANON_KEY"),
    serviceRoleKey: requireEnv(env, "SUPABASE_SERVICE_ROLE_KEY"),
    allowedOrigins: parseAllowedOrigins(optionalEnv(env, "ALLOWED_ORIGINS")),
  };
}

// ---------------------------------------------------------------------------
// Operational policy: the same numbers the database holds
// (private.operational_policy, seeded by the foundation migration).
// ---------------------------------------------------------------------------

export interface RateLimitPolicy {
  windowSeconds: number;
  limit: number;
}

export interface OperationalPolicy {
  version: number;
  rateLimits: Record<string, RateLimitPolicy>;
  idempotency: { ttlSeconds: number };
  requestBody: { maxBytes: number };
}

function positiveInteger(value: unknown, path: string): number {
  if (typeof value !== "number" || !Number.isInteger(value) || value <= 0) {
    throw new ConfigError("operational_policy.json", `${path} must be a positive integer.`);
  }
  return value;
}

export function validatePolicy(value: unknown): OperationalPolicy {
  const input = value as Partial<OperationalPolicy> | null;
  if (!input || typeof input !== "object") {
    throw new ConfigError("operational_policy.json", "The operational policy must be an object.");
  }
  const rateLimits: Record<string, RateLimitPolicy> = {};
  for (const [key, item] of Object.entries(input.rateLimits ?? {})) {
    rateLimits[key] = {
      windowSeconds: positiveInteger(item?.windowSeconds, `rateLimits.${key}.windowSeconds`),
      limit: positiveInteger(item?.limit, `rateLimits.${key}.limit`),
    };
  }
  return {
    version: positiveInteger(input.version, "version"),
    rateLimits,
    idempotency: { ttlSeconds: positiveInteger(input.idempotency?.ttlSeconds, "idempotency.ttlSeconds") },
    requestBody: { maxBytes: positiveInteger(input.requestBody?.maxBytes, "requestBody.maxBytes") },
  };
}

export const operationalPolicy: OperationalPolicy = validatePolicy(policyJson);

export function rateLimitPolicy(key: string, policy: OperationalPolicy = operationalPolicy): RateLimitPolicy {
  const found = policy.rateLimits[key];
  if (!found) {
    throw new ConfigError("operational_policy.json", `No rate limit named "${key}" in operational_policy.json.`);
  }
  return found;
}
