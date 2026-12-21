// Idempotency for retryable writes. The client sends an `Idempotency-Key`
// header; the database (public.idempotency_replay / idempotency_record,
// service_role only) stores the first response per (scope, key) together with a
// fingerprint of the request:
//
//   same key, same request      -> the stored response is returned again
//   same key, different request -> 409 idempotency_conflict
//   same key, still running     -> 409 idempotency_in_progress
//   the first attempt failed 5xx -> nothing stored; the retry runs again

import { HttpError } from "./http.ts";
import type { RpcCall } from "./rate_limit.ts";

export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;
export const IDEMPOTENCY_HEADER = "idempotency-key";

/** Returns the request's key, undefined when absent, or throws on a malformed one. */
export function idempotencyKeyFrom(request: Request): string | undefined {
  const key = request.headers.get(IDEMPOTENCY_HEADER);
  if (key === null) return undefined;
  if (!IDEMPOTENCY_KEY_PATTERN.test(key)) {
    throw new HttpError(
      400,
      "invalid_idempotency_key",
      "Idempotency-Key must be 16 to 128 characters of A-Z, a-z, 0-9, _ or -.",
    );
  }
  return key;
}

/** JSON with object keys sorted at every level, so equal values serialise equally. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") {
    const serialised = JSON.stringify(value);
    return serialised === undefined ? "null" : serialised;
  }
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, item]) => item !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
    .map(([key, item]) => `${JSON.stringify(key)}:${canonicalJson(item)}`);
  return `{${entries.join(",")}}`;
}

/** SHA-256 (hex) of the canonical JSON of what makes two requests "the same". */
export async function requestFingerprint(parts: { method: string; path: string; body: unknown }): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalJson(parts)));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export type ClaimOutcome =
  | { outcome: "claimed" }
  | { outcome: "replay"; status: number; body: unknown }
  | { outcome: "conflict" }
  | { outcome: "in_progress" };

export interface IdempotencyStore {
  claim(scope: string, key: string, fingerprint: string, ttlSeconds: number): Promise<ClaimOutcome>;
  record(scope: string, key: string, fingerprint: string, status: number, body: unknown): Promise<void>;
}

/** The store backed by the foundation migration's functions. Pass the service client's rpc. */
export function databaseIdempotencyStore(rpc: RpcCall): IdempotencyStore {
  return {
    async claim(scope, key, fingerprint, ttlSeconds) {
      const { data, error } = await rpc("idempotency_replay", {
        p_scope: scope,
        p_key: key,
        p_fingerprint: fingerprint,
        p_ttl_seconds: ttlSeconds,
      });
      if (error) throw new Error("idempotency_replay failed", { cause: error });
      const outcome = (data as { outcome?: unknown } | null)?.outcome;
      if (outcome === "replay") {
        const row = data as { status: number; body: unknown };
        return { outcome, status: row.status, body: row.body };
      }
      if (outcome === "claimed" || outcome === "conflict" || outcome === "in_progress") return { outcome };
      throw new Error("idempotency_replay returned an unexpected shape");
    },
    async record(scope, key, fingerprint, status, body) {
      const { error } = await rpc("idempotency_record", {
        p_scope: scope,
        p_key: key,
        p_fingerprint: fingerprint,
        p_status: status,
        p_body: body ?? null,
      });
      if (error) throw new Error("idempotency_record failed", { cause: error });
    },
  };
}

export interface IdempotentResult {
  status: number;
  body: unknown;
  replayed: boolean;
}

export interface IdempotencyOptions {
  store: IdempotencyStore;
  scope: string;
  key: string;
  fingerprint: string;
  ttlSeconds: number;
}

/**
 * Runs `work` once per key. A replay returns the stored result with
 * `replayed: true`; work that throws releases the claim so a retry can run.
 */
export async function withIdempotency(
  options: IdempotencyOptions,
  work: () => Promise<{ status: number; body: unknown }>,
): Promise<IdempotentResult> {
  const { store, scope, key, fingerprint, ttlSeconds } = options;
  const claim = await store.claim(scope, key, fingerprint, ttlSeconds);
  if (claim.outcome === "replay") return { status: claim.status, body: claim.body, replayed: true };
  if (claim.outcome === "conflict") {
    throw new HttpError(409, "idempotency_conflict", "This Idempotency-Key was already used for a different request.");
  }
  if (claim.outcome === "in_progress") {
    throw new HttpError(
      409,
      "idempotency_in_progress",
      "A request with this Idempotency-Key is still running. Retry shortly.",
      {},
      { "retry-after": "1" },
    );
  }

  let result: { status: number; body: unknown };
  try {
    result = await work();
  } catch (error) {
    // Nothing is stored for a failed attempt: recording a 5xx releases the
    // claim (idempotency_record deletes it), so the client's retry runs again.
    // Validate input before calling withIdempotency, so a bad request never claims a key.
    await store.record(scope, key, fingerprint, 500, null);
    throw error;
  }
  await store.record(scope, key, fingerprint, result.status, result.body);
  return { ...result, replayed: false };
}
