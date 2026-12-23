// Transport: public writes. Same rules as queries.ts; retryable writes take an
// optional idempotency key. Each runs inside observe(), which writes one log
// line per outcome and stamps errors with the request id.
import { v } from "convex/values";
import { mutation } from "../_generated/server";
import { requireUser } from "../_shared/auth";
import { observe } from "../_shared/observability";
import { createNote, deleteNote, noteView, updateNote } from "./handler";

// @praxis:auth user
export const create = mutation({
  args: { title: v.string(), body: v.string(), idempotencyKey: v.optional(v.string()) },
  returns: noteView,
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await observe(ctx, "notes.create", () => createNote(ctx, user, args));
  },
});

// @praxis:auth user
export const update = mutation({
  args: { noteId: v.id("notes"), title: v.optional(v.string()), body: v.optional(v.string()) },
  returns: noteView,
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await observe(ctx, "notes.update", () => updateNote(ctx, user, args));
  },
});

// @praxis:auth user
export const remove = mutation({
  args: { noteId: v.id("notes") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await observe(ctx, "notes.remove", () => deleteNote(ctx, user, args.noteId));
  },
});
