// The data contract (the Convex mirror of supabase/migrations/).
//
// Every table declares an index for every query path: handlers read through
// .withIndex(), never through an unindexed .filter() scan (ESLint enforces it).
// A change that alters a table's shape gets an entry in convex/CHANGES.md
// (what, why, how to roll back) and, when existing documents no longer match,
// a migration function in <feature>/internal.ts.
import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const reviewStatus = v.union(
  v.literal("none"),
  v.literal("requested"),
  v.literal("approved"),
  v.literal("rejected"),
);

export default defineSchema({
  // ── Foundation tables (private) ─────────────────────────────────────────
  // No public query, mutation or action reads or writes these. Only the
  // internal functions in convex/_shared/ touch them, and tests/foundation.test.ts
  // proves that no public function can reach them.

  // Fixed-window rate-limit counters, keyed by (policyKey, subjectHash,
  // windowStartedAt). subjectHash is SHA-256(RATE_LIMIT_SECRET, policy, parts):
  // raw user ids and IP addresses are never stored.
  rateLimits: defineTable({
    policyKey: v.string(),
    subjectHash: v.string(),
    windowStartedAt: v.number(),
    count: v.number(),
  })
    .index("by_policy_subject_window", ["policyKey", "subjectHash", "windowStartedAt"])
    .index("by_window_started_at", ["windowStartedAt"]),

  // Stored results of retryable writes, keyed by (scope, key). A replay with
  // the same request fingerprint returns the stored result; a different
  // fingerprint is an idempotency_conflict. crons.ts deletes expired rows.
  idempotencyKeys: defineTable({
    scope: v.string(),
    key: v.string(),
    fingerprint: v.string(),
    resultJson: v.string(),
    expiresAt: v.number(),
  })
    .index("by_scope_key", ["scope", "key"])
    .index("by_expires_at", ["expiresAt"]),

  // ── Feature tables ──────────────────────────────────────────────────────
  // notes: the example feature (convex/notes/). Each row belongs to one user,
  // identified by the auth provider's tokenIdentifier. Only the owner can read
  // or change it (enforced in convex/notes/handler.ts, tested in handler.test.ts).
  notes: defineTable({
    ownerId: v.string(),
    title: v.string(),
    body: v.string(),
    review: reviewStatus,
    reviewRequestId: v.optional(v.string()),
    updatedAt: v.number(),
  })
    .index("by_owner", ["ownerId"])
    .index("by_review_request", ["reviewRequestId"]),
  // @praxis:tables
});
