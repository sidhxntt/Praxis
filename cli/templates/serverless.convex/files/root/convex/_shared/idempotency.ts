// Idempotent writes (mirrors the idempotency store in the Supabase template).
// A retryable mutation takes an idempotency key; the first call stores its
// result under (scope, key) with the request's fingerprint. A replay with the
// same fingerprint returns the stored result without running again; a replay
// with a different fingerprint fails with idempotency_conflict (409). Expired
// rows are deleted by crons.ts.
//
// The check and the write happen in the caller's mutation, which is one
// transaction: two racing calls with the same key cannot both run the work.
// Webhooks get the same guarantee by passing the provider's event id as the
// key to the internal mutation that applies the event.
//
// Foundation code: with rateLimit.ts it is the only file outside a feature's
// handler.ts allowed to use ctx.db (eslint.config.mjs).
import { convexToJson, jsonToConvex, v, type Value } from "convex/values";
import { internal } from "../_generated/api";
import { internalMutation, type MutationCtx } from "../_generated/server";
import { limits } from "./config";
import { AppError, validationFailed } from "./errors";

export const IDEMPOTENCY_KEY_PATTERN = /^[A-Za-z0-9_-]{16,128}$/;

export function validateIdempotencyKey(key: string, field = "idempotencyKey"): void {
  if (!IDEMPOTENCY_KEY_PATTERN.test(key)) {
    throw validationFailed({ [field]: ["Use 16 to 128 letters, digits, '-' or '_'."] });
  }
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sortKeys);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.keys(value)
        .sort()
        .map((key) => [key, sortKeys((value as Record<string, unknown>)[key])]),
    );
  }
  return value;
}

/** Canonical JSON: Convex values encoded as JSON, object keys sorted at every depth. */
export function canonicalJson(value: Value): string {
  return JSON.stringify(sortKeys(convexToJson(value)));
}

/** Hex SHA-256 of the canonical JSON of the request. */
export async function requestFingerprint(request: Value): Promise<string> {
  const digest = new Uint8Array(
    await crypto.subtle.digest("SHA-256", new TextEncoder().encode(canonicalJson(request))),
  );
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/**
 * Runs `work` once per (scope, key). `request` is what the fingerprint covers:
 * pass the arguments that define the operation (not the key itself).
 */
export async function withIdempotency<T extends Value>(
  ctx: MutationCtx,
  options: { scope: string; key: string; request: Value; now?: number },
  work: () => Promise<T>,
): Promise<T> {
  validateIdempotencyKey(options.key);
  const now = options.now ?? Date.now();
  const fingerprint = await requestFingerprint(options.request);
  const existing = await ctx.db
    .query("idempotencyKeys")
    .withIndex("by_scope_key", (q) => q.eq("scope", options.scope).eq("key", options.key))
    .unique();
  if (existing !== null && existing.expiresAt > now) {
    if (existing.fingerprint !== fingerprint) {
      throw new AppError(
        "idempotency_conflict",
        "This idempotency key was already used for a different request.",
      );
    }
    return jsonToConvex(JSON.parse(existing.resultJson)) as T;
  }
  if (existing !== null) await ctx.db.delete("idempotencyKeys", existing._id);

  const result = await work();
  await ctx.db.insert("idempotencyKeys", {
    scope: options.scope,
    key: options.key,
    fingerprint,
    resultJson: JSON.stringify(convexToJson(result)),
    expiresAt: now + limits.idempotency.retentionHours * 3_600_000,
  });
  return result;
}

/** Deletes expired keys, a batch at a time; reschedules itself while more remain (crons.ts). */
export const deleteExpired = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx): Promise<number> => {
    const expired = await ctx.db
      .query("idempotencyKeys")
      .withIndex("by_expires_at", (q) => q.lt("expiresAt", Date.now()))
      .take(limits.cleanup.batchSize);
    for (const row of expired) await ctx.db.delete("idempotencyKeys", row._id);
    if (expired.length === limits.cleanup.batchSize) {
      await ctx.scheduler.runAfter(0, internal._shared.idempotency.deleteExpired, {});
    }
    return expired.length;
  },
});
