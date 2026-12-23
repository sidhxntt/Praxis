// Database-enforced, fixed-window rate limiting (mirrors take_rate_limit in
// the Supabase template). A mutation is a transaction, so the check and the
// increment are atomic: two racing requests cannot both take the last slot.
//
// Subjects are SHA-256(RATE_LIMIT_SECRET, policy key, parts): the table never
// holds a raw user id, IP address or target id. Policies (window and limit)
// live in convex/_shared/limits.json.
//
// This is foundation code: with idempotency.ts it is the only file outside a
// feature's handler.ts allowed to use ctx.db (eslint.config.mjs).
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalMutation, type ActionCtx, type MutationCtx } from "../_generated/server";
import { limits, requireEnv, type RateLimitPolicyKey } from "./config";
import { AppError } from "./errors";

export const rateLimitResult = v.object({
  allowed: v.boolean(),
  remaining: v.number(),
  retryAfter: v.number(),
});

export type RateLimitResult = typeof rateLimitResult.type;

const encoder = new TextEncoder();

/** The stored subject for (policy, parts): hex SHA-256 keyed by RATE_LIMIT_SECRET. */
export async function hashSubject(policyKey: string, parts: readonly string[]): Promise<string> {
  const material = [requireEnv("RATE_LIMIT_SECRET"), policyKey, ...parts].join("\u001f");
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(material)));
  return Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function windowStart(now: number, windowSeconds: number): number {
  const windowMs = windowSeconds * 1000;
  return Math.floor(now / windowMs) * windowMs;
}

/** Takes one slot in the current window, inside the caller's transaction. */
export async function takeRateLimitSlot(
  ctx: MutationCtx,
  args: { policyKey: string; subjectHash: string; windowSeconds: number; limit: number },
  now: number = Date.now(),
): Promise<RateLimitResult> {
  const windowStartedAt = windowStart(now, args.windowSeconds);
  const retryAfter = Math.max(1, Math.ceil((windowStartedAt + args.windowSeconds * 1000 - now) / 1000));
  const existing = await ctx.db
    .query("rateLimits")
    .withIndex("by_policy_subject_window", (q) =>
      q.eq("policyKey", args.policyKey).eq("subjectHash", args.subjectHash).eq("windowStartedAt", windowStartedAt),
    )
    .unique();
  if (existing === null) {
    if (args.limit < 1) return { allowed: false, remaining: 0, retryAfter };
    await ctx.db.insert("rateLimits", {
      policyKey: args.policyKey,
      subjectHash: args.subjectHash,
      windowStartedAt,
      count: 1,
    });
    return { allowed: true, remaining: args.limit - 1, retryAfter };
  }
  if (existing.count >= args.limit) return { allowed: false, remaining: 0, retryAfter };
  await ctx.db.patch("rateLimits", existing._id, { count: existing.count + 1 });
  return { allowed: true, remaining: args.limit - existing.count - 1, retryAfter };
}

/**
 * The limiter for actions and HTTP actions, which cannot touch the database
 * themselves: `await ctx.runMutation(internal._shared.rateLimit.takeRateLimit, …)`.
 * Internal: clients cannot call it.
 */
export const takeRateLimit = internalMutation({
  args: {
    policyKey: v.string(),
    subjectHash: v.string(),
    windowSeconds: v.number(),
    limit: v.number(),
  },
  returns: rateLimitResult,
  handler: async (ctx, args) => await takeRateLimitSlot(ctx, args),
});

export function rateLimitedError(result: RateLimitResult): AppError {
  return new AppError("rate_limited", "Too many requests. Try again later.", {
    details: { retryAfter: [String(result.retryAfter)] },
  });
}

/** Mutations: take a slot for (policy, parts) in this transaction or throw rate_limited. */
export async function enforceRateLimit(
  ctx: MutationCtx,
  policyKey: RateLimitPolicyKey,
  parts: readonly string[],
): Promise<RateLimitResult> {
  const policy = limits.rateLimits[policyKey];
  const result = await takeRateLimitSlot(ctx, {
    policyKey,
    subjectHash: await hashSubject(policyKey, parts),
    windowSeconds: policy.windowSeconds,
    limit: policy.limit,
  });
  if (!result.allowed) throw rateLimitedError(result);
  return result;
}

/** Actions and HTTP actions: the same check through the internal mutation. */
export async function enforceRateLimitFromAction(
  ctx: Pick<ActionCtx, "runMutation">,
  policyKey: RateLimitPolicyKey,
  parts: readonly string[],
): Promise<RateLimitResult> {
  const policy = limits.rateLimits[policyKey];
  const result = await ctx.runMutation(internal._shared.rateLimit.takeRateLimit, {
    policyKey,
    subjectHash: await hashSubject(policyKey, parts),
    windowSeconds: policy.windowSeconds,
    limit: policy.limit,
  });
  if (!result.allowed) throw rateLimitedError(result);
  return result;
}

/** Deletes windows older than the retention period, a batch at a time (crons.ts). */
export const deleteExpiredWindows = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx): Promise<number> => {
    const cutoff = Date.now() - limits.cleanup.rateLimitRetentionHours * 3_600_000;
    const expired = await ctx.db
      .query("rateLimits")
      .withIndex("by_window_started_at", (q) => q.lt("windowStartedAt", cutoff))
      .take(limits.cleanup.batchSize);
    for (const row of expired) await ctx.db.delete("rateLimits", row._id);
    if (expired.length === limits.cleanup.batchSize) {
      await ctx.scheduler.runAfter(0, internal._shared.rateLimit.deleteExpiredWindows, {});
    }
    return expired.length;
  },
});
