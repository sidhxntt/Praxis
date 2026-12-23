// Transport: public reads. Each function declares args and returns
// validators, carries its auth marker, resolves the caller first, then calls
// handler.ts. No ctx.db here.
import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { v } from "convex/values";
import { query } from "../_generated/server";
import { requireUser } from "../_shared/auth";
import { getNote, listNotes, noteView } from "./handler";

// @praxis:auth user
export const list = query({
  args: { paginationOpts: paginationOptsValidator },
  returns: paginationResultValidator(noteView),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await listNotes(ctx, user, args.paginationOpts);
  },
});

// @praxis:auth user
export const get = query({
  args: { noteId: v.id("notes") },
  returns: noteView,
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await getNote(ctx, user, args.noteId);
  },
});
