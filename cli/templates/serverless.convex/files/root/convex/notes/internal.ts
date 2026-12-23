// The privileged surface (the "service role" of the Supabase template):
// internalQuery / internalMutation / internalAction. Clients cannot call these;
// actions, HTTP actions, the scheduler, crons and `npx convex run` can. They
// trust their arguments, so callers pass an owner id they resolved themselves
// (requireUser) or a value a verified webhook delivered.
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../_generated/server";
import {
  applyReviewResult as applyReviewResultHandler,
  markReviewRequested as markReviewRequestedHandler,
  noteForReview as noteForReviewHandler,
  reviewSubject,
  reviewVerdict,
} from "./handler";

export const noteForReview = internalQuery({
  args: { ownerId: v.string(), noteId: v.id("notes") },
  returns: reviewSubject,
  handler: async (ctx, args) => await noteForReviewHandler(ctx, args),
});

export const markReviewRequested = internalMutation({
  args: { ownerId: v.string(), noteId: v.id("notes"), providerRequestId: v.string() },
  returns: v.null(),
  handler: async (ctx, args) => await markReviewRequestedHandler(ctx, args),
});

export const applyReviewResult = internalMutation({
  args: { eventId: v.string(), providerRequestId: v.string(), verdict: reviewVerdict },
  returns: v.object({ updated: v.boolean() }),
  handler: async (ctx, args) => await applyReviewResultHandler(ctx, args),
});

// Migration functions for breaking schema changes go here, with an entry in
// convex/CHANGES.md (`praxiflow add migration <name>` writes both).
