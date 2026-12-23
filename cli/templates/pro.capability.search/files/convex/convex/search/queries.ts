// Transport: search the caller's notes by title.
import { v } from "convex/values";
import { query } from "../_generated/server";
import { requireUser } from "../_shared/auth";
import { noteHit, searchNotes } from "./handler";

// @praxis:auth user
export const notes = query({
  args: { text: v.string() },
  returns: v.array(noteHit),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await searchNotes(ctx, user, args.text);
  },
});
