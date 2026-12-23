// The notes feature's logic (the Convex mirror of a Supabase function's
// handler.ts): the only file of this feature that uses ctx.db, and the one
// place its authorization lives. queries.ts, mutations.ts, actions.ts and
// internal.ts are transport: they resolve the caller, then call these.
//
// Other features (and convex/http.ts) may import this file's exports; they
// never import this feature's queries, mutations, actions or internal files.
import type { PaginationOptions, PaginationResult } from "convex/server";
import { v, type Infer } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { AuthUser } from "../_shared/auth";
import { featureEnabled, limits, requireEnv } from "../_shared/config";
import { AppError, notFound, validationFailed, type ErrorDetails } from "../_shared/errors";
import { withIdempotency } from "../_shared/idempotency";
import { logEvent } from "../_shared/observability";
import { enforceRateLimit } from "../_shared/rateLimit";
import { reviewStatus } from "../schema";

// ── Contract ──────────────────────────────────────────────────────────────

/** What clients see of a note (never the owner id). */
export const noteView = v.object({
  id: v.id("notes"),
  title: v.string(),
  body: v.string(),
  review: reviewStatus,
  createdAt: v.number(),
  updatedAt: v.number(),
});
export type NoteView = Infer<typeof noteView>;

export const reviewVerdict = v.union(v.literal("approved"), v.literal("rejected"));
export type ReviewVerdict = Infer<typeof reviewVerdict>;

function toView(note: Doc<"notes">): NoteView {
  return {
    id: note._id,
    title: note.title,
    body: note.body,
    review: note.review,
    createdAt: note._creationTime,
    updatedAt: note.updatedAt,
  };
}

// ── Authorization (every public function goes through these) ─────────────

/**
 * The note if `user` owns it. A missing note and another user's note give the
 * same not_found, so a stranger cannot learn that an id exists.
 */
export async function loadOwnedNote(
  ctx: QueryCtx,
  ownerId: string,
  noteId: Id<"notes">,
): Promise<Doc<"notes">> {
  const note = await ctx.db.get("notes", noteId);
  if (note === null || note.ownerId !== ownerId) throw notFound("Note not found.");
  return note;
}

// ── Validation ────────────────────────────────────────────────────────────

export function validateNoteInput<T extends { title?: string; body?: string }>(input: T): T {
  const details: ErrorDetails = {};
  const title = input.title?.trim();
  if (input.title !== undefined) {
    if (!title) details.title = ["Enter a title."];
    else if (title.length > limits.notes.titleMaxLength) {
      details.title = [`Use at most ${limits.notes.titleMaxLength} characters.`];
    }
  }
  if (input.body !== undefined && input.body.length > limits.notes.bodyMaxLength) {
    details.body = [`Use at most ${limits.notes.bodyMaxLength} characters.`];
  }
  if (Object.keys(details).length > 0) throw validationFailed(details);
  return input.title === undefined ? input : { ...input, title };
}

// ── Reads ─────────────────────────────────────────────────────────────────

export async function listNotes(
  ctx: QueryCtx,
  user: AuthUser,
  paginationOpts: PaginationOptions,
): Promise<PaginationResult<NoteView>> {
  const numItems = Math.min(Math.max(1, Math.floor(paginationOpts.numItems)), limits.notes.pageSizeMax);
  const result = await ctx.db
    .query("notes")
    .withIndex("by_owner", (q) => q.eq("ownerId", user.id))
    .order("desc")
    .paginate({ ...paginationOpts, numItems });
  return { ...result, page: result.page.map(toView) };
}

export async function getNote(ctx: QueryCtx, user: AuthUser, noteId: Id<"notes">): Promise<NoteView> {
  return toView(await loadOwnedNote(ctx, user.id, noteId));
}

// ── Writes ────────────────────────────────────────────────────────────────

export async function createNote(
  ctx: MutationCtx,
  user: AuthUser,
  input: { title: string; body: string; idempotencyKey?: string },
): Promise<NoteView> {
  const { title, body } = validateNoteInput({ title: input.title, body: input.body });
  const insert = async (): Promise<NoteView> => {
    await enforceRateLimit(ctx, "notes.create", [user.id]);
    const now = Date.now();
    const id = await ctx.db.insert("notes", { ownerId: user.id, title, body, review: "none", updatedAt: now });
    const note = await ctx.db.get("notes", id);
    if (note === null) throw new AppError("internal_error", "Something went wrong.");
    return toView(note);
  };
  if (input.idempotencyKey === undefined) return await insert();
  // The scope includes the caller, so one user's key can never replay another's result.
  return await withIdempotency(
    ctx,
    { scope: `notes.create:${user.id}`, key: input.idempotencyKey, request: { title, body } },
    insert,
  );
}

export async function updateNote(
  ctx: MutationCtx,
  user: AuthUser,
  input: { noteId: Id<"notes">; title?: string; body?: string },
): Promise<NoteView> {
  const note = await loadOwnedNote(ctx, user.id, input.noteId);
  const { title, body } = validateNoteInput({ title: input.title, body: input.body });
  await ctx.db.patch("notes", note._id, {
    ...(title === undefined ? {} : { title }),
    ...(body === undefined ? {} : { body }),
    updatedAt: Date.now(),
  });
  return await getNote(ctx, user, note._id);
}

export async function deleteNote(ctx: MutationCtx, user: AuthUser, noteId: Id<"notes">): Promise<null> {
  const note = await loadOwnedNote(ctx, user.id, noteId);
  await ctx.db.delete("notes", note._id);
  return null;
}

// ── Review delivery: row → action → provider → status webhook → same row ──

export const reviewSubject = v.object({ id: v.id("notes"), title: v.string(), body: v.string() });
export type ReviewSubject = Infer<typeof reviewSubject>;

export async function noteForReview(
  ctx: QueryCtx,
  input: { ownerId: string; noteId: Id<"notes"> },
): Promise<ReviewSubject> {
  const note = await loadOwnedNote(ctx, input.ownerId, input.noteId);
  return { id: note._id, title: note.title, body: note.body };
}

export async function markReviewRequested(
  ctx: MutationCtx,
  input: { ownerId: string; noteId: Id<"notes">; providerRequestId: string },
): Promise<null> {
  const note = await loadOwnedNote(ctx, input.ownerId, input.noteId);
  await ctx.db.patch("notes", note._id, {
    review: "requested",
    reviewRequestId: input.providerRequestId,
    updatedAt: Date.now(),
  });
  return null;
}

/**
 * Applies a provider's verdict to the note it was requested for, found by the
 * provider's request id. The provider's event id is the idempotency key, so a
 * redelivered event changes nothing and returns the first result.
 */
export async function applyReviewResult(
  ctx: MutationCtx,
  input: { eventId: string; providerRequestId: string; verdict: ReviewVerdict },
): Promise<{ updated: boolean }> {
  return await withIdempotency(
    ctx,
    {
      scope: "webhooks.review",
      key: input.eventId,
      request: { providerRequestId: input.providerRequestId, verdict: input.verdict },
    },
    async () => {
      const note = await ctx.db
        .query("notes")
        .withIndex("by_review_request", (q) => q.eq("reviewRequestId", input.providerRequestId))
        .unique();
      if (note === null) return { updated: false };
      await ctx.db.patch("notes", note._id, { review: input.verdict, updatedAt: Date.now() });
      return { updated: true };
    },
  );
}

/** The webhook body, checked field by field before any data is touched. */
export function parseReviewEvent(value: unknown): {
  eventId: string;
  providerRequestId: string;
  verdict: ReviewVerdict;
} {
  const body = (value ?? {}) as Record<string, unknown>;
  const details: ErrorDetails = {};
  if (typeof body.eventId !== "string" || !/^[A-Za-z0-9_-]{16,128}$/.test(body.eventId)) {
    details.eventId = ["Send the provider's event id (16 to 128 letters, digits, '-' or '_')."];
  }
  if (typeof body.providerRequestId !== "string" || body.providerRequestId === "") {
    details.providerRequestId = ["Send the provider's request id."];
  }
  if (body.verdict !== "approved" && body.verdict !== "rejected") {
    details.verdict = ['Use "approved" or "rejected".'];
  }
  if (Object.keys(details).length > 0) throw validationFailed(details);
  return body as { eventId: string; providerRequestId: string; verdict: ReviewVerdict };
}

// ── Provider call (no ctx: actions inject fetch, tests stub it) ───────────

export type ReviewProviderConfig = { url: string; key: string };

/** The provider config when the gate is "true" and every variable is set; null otherwise. */
export function reviewProviderConfig(): ReviewProviderConfig | null {
  if (!featureEnabled("REVIEW_PROVIDER_ENABLED", ["REVIEW_PROVIDER_URL", "REVIEW_PROVIDER_KEY"])) return null;
  return { url: requireEnv("REVIEW_PROVIDER_URL"), key: requireEnv("REVIEW_PROVIDER_KEY") };
}

const REVIEW_ATTEMPTS = 3;

/**
 * Sends one review request. With the gate off it logs what it would have sent
 * (never the content) and sends nothing. Transient failures (network errors,
 * 5xx, 429) are retried a bounded number of times with backoff.
 */
export async function sendReviewRequest(
  deps: { fetch: typeof fetch; sleep?: (ms: number) => Promise<void> },
  config: ReviewProviderConfig | null,
  subject: ReviewSubject,
): Promise<{ sent: boolean; providerRequestId: string }> {
  if (config === null) {
    logEvent({ fn: "notes.sendReviewRequest", event: "skipped_gate_off", requestId: null, elapsedMs: null, noteId: subject.id });
    return { sent: false, providerRequestId: `local-${subject.id}` };
  }
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  for (let attempt = 1; attempt <= REVIEW_ATTEMPTS; attempt += 1) {
    let response: Response | undefined;
    try {
      response = await deps.fetch(config.url, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${config.key}` },
        body: JSON.stringify({ noteId: subject.id, title: subject.title, body: subject.body }),
      });
    } catch {
      response = undefined;
    }
    if (response?.ok) {
      const payload = (await response.json().catch(() => ({}))) as { requestId?: unknown };
      if (typeof payload.requestId !== "string" || payload.requestId === "") {
        throw new AppError("service_unavailable", "The review provider sent an unexpected response.");
      }
      return { sent: true, providerRequestId: payload.requestId };
    }
    const transient = response === undefined || response.status >= 500 || response.status === 429;
    if (!transient || attempt === REVIEW_ATTEMPTS) break;
    await sleep(200 * 2 ** (attempt - 1));
  }
  throw new AppError("service_unavailable", "The review provider is unavailable. Try again later.");
}
