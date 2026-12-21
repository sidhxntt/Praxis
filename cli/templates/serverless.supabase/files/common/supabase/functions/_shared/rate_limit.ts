// Database-enforced rate limiting. Counting happens in Postgres
// (public.take_rate_limit, service_role only), so every function instance
// shares one counter. Subjects are SHA-256 hashes of a server secret, the
// policy key and the subject parts: raw user ids or IP addresses are never stored.

import type { RateLimitPolicy } from "./config.ts";
import { HttpError } from "./http.ts";

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfter: number;
}

export type RateLimiter = (
  policyKey: string,
  subjectHash: string,
  windowSeconds: number,
  limit: number,
) => Promise<RateLimitResult>;

/** A Postgres function call, as supabase-js `client.rpc` makes it. */
export type RpcCall = (
  fn: string,
  args: Record<string, unknown>,
) => PromiseLike<{ data: unknown; error: unknown }>;

/** The limiter backed by public.take_rate_limit. Pass the service client's rpc. */
export function databaseRateLimiter(rpc: RpcCall): RateLimiter {
  return async (policyKey, subjectHash, windowSeconds, limit) => {
    const { data, error } = await rpc("take_rate_limit", {
      p_policy_key: policyKey,
      p_subject_hash: subjectHash,
      p_window_seconds: windowSeconds,
      p_limit: limit,
    });
    if (error) throw new Error("take_rate_limit failed", { cause: error });
    const row = data as { allowed?: unknown; remaining?: unknown; retry_after?: unknown } | null;
    if (typeof row?.allowed !== "boolean") throw new Error("take_rate_limit returned an unexpected shape");
    return {
      allowed: row.allowed,
      remaining: Number(row.remaining ?? 0),
      retryAfter: Number(row.retry_after ?? 0),
    };
  };
}

const encoder = new TextEncoder();

/** SHA-256 (hex) of the secret, the policy key and the parts, NUL-separated. */
export async function subjectHash(secret: string, policyKey: string, parts: readonly string[]): Promise<string> {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    encoder.encode([secret, policyKey, ...parts].join("\u0000")),
  );
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * The client IP as the platform gateway reports it (the first X-Forwarded-For
 * entry). Only use it as a rate-limit subject, hashed; never log it.
 *
 * A client can send its own X-Forwarded-For, so a per-IP limit is a coarse,
 * best-effort guard. Anonymous writes also need a per-target limit (the id they
 * act on) and must go through one restricted RPC.
 */
export function clientIp(request: Request): string {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip")?.trim() || "unknown";
}

export interface EnforceOptions {
  limiter: RateLimiter;
  secret: string;
  policyKey: string;
  policy: RateLimitPolicy;
  /** What is limited: hashed client IP, user id, target id … */
  parts: readonly string[];
}

/** Takes one request from the window, or throws a 429 with Retry-After. */
export async function enforceRateLimit(options: EnforceOptions): Promise<RateLimitResult> {
  const subject = await subjectHash(options.secret, options.policyKey, options.parts);
  const result = await options.limiter(
    options.policyKey,
    subject,
    options.policy.windowSeconds,
    options.policy.limit,
  );
  if (!result.allowed) {
    const retryAfter = Math.max(1, Math.ceil(result.retryAfter));
    throw new HttpError(
      429,
      "rate_limited",
      "Too many requests. Retry after the time in the Retry-After header.",
      { retryAfterSeconds: retryAfter },
      { "retry-after": String(retryAfter) },
    );
  }
  return result;
}
