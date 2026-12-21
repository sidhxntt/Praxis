// Typed environment access: the only file in convex/ that reads the
// environment. Names are declared (and validated at deploy) in
// convex/convex.config.ts; the generated `env` object is typed from it.
import { env } from "../_generated/server";
import { AppError } from "./errors";
import limitsFile from "./limits.json";
import { logEvent } from "./observability";

type DeclaredEnv = typeof env;
/** Every variable this project declares (not the two Convex provides itself). */
export type EnvName = Exclude<keyof DeclaredEnv, "CONVEX_CLOUD_URL" | "CONVEX_SITE_URL">;

function read(name: EnvName): string | undefined {
  const value = env[name];
  return typeof value === "string" && value.trim() !== "" ? value : undefined;
}

/**
 * The value of a variable the current code path cannot run without. A missing
 * value fails with code config_missing; the log line names the variable, the
 * client sees a generic message.
 */
export function requireEnv(name: EnvName): string {
  const value = read(name);
  if (value === undefined) {
    logEvent({ fn: "config", event: "config_missing", requestId: null, elapsedMs: null, key: name });
    throw new AppError("config_missing", "Server configuration is incomplete.");
  }
  return value;
}

export function optionalEnv(name: EnvName): string | undefined {
  return read(name);
}

/**
 * A feature is live only when its gate variable is exactly "true" AND every
 * variable it needs is set. Anything else (unset, "false", "TRUE", a missing
 * key) keeps it off.
 */
export function featureEnabled(gate: EnvName, required: readonly EnvName[]): boolean {
  return read(gate) === "true" && required.every((name) => read(name) !== undefined);
}

/** CORS_ALLOWED_ORIGINS as a list; empty means no cross-origin access. */
export function corsAllowList(): string[] {
  return (read("CORS_ALLOWED_ORIGINS") ?? "")
    .split(",")
    .map((origin) => origin.trim())
    .filter((origin) => origin !== "");
}

export type RateLimitPolicy = { windowSeconds: number; limit: number };
export type RateLimitPolicyKey = keyof typeof limitsFile.rateLimits;

/** The checked-in operational limits (convex/_shared/limits.json). */
export const limits = {
  rateLimits: limitsFile.rateLimits as Record<RateLimitPolicyKey, RateLimitPolicy>,
  idempotency: limitsFile.idempotency,
  http: limitsFile.http,
  notes: limitsFile.notes,
  cleanup: limitsFile.cleanup,
} as const;
