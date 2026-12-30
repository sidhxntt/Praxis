import { v } from "convex/values";
import { memberMutation, memberQuery } from "./lib/members";

export const get = memberQuery({
  args: {},
  handler: async (ctx) => {
    const note = await ctx.db
      .query("memberNotes")
      .withIndex("by_member", (q) => q.eq("memberId", ctx.memberId))
      .unique();
    return note?.text ?? "";
  },
});

export const set = memberMutation({
  args: { text: v.string() },
  handler: async (ctx, { text }) => {
    const note = await ctx.db
      .query("memberNotes")
      .withIndex("by_member", (q) => q.eq("memberId", ctx.memberId))
      .unique();
    if (note) await ctx.db.patch(note._id, { text });
    else await ctx.db.insert("memberNotes", { memberId: ctx.memberId, text });
  },
});
