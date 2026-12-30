// The functions keep the paths clients call; what they do is in member_notes/handler.ts.
import { v } from "convex/values";
import { memberMutation, memberQuery } from "./_shared/members";
import { noteOf, writeNote } from "./member_notes/handler";

export const get = memberQuery({
  args: {},
  handler: (ctx) => noteOf(ctx, ctx.memberId),
});

export const set = memberMutation({
  args: { text: v.string() },
  handler: (ctx, { text }) => writeNote(ctx, ctx.memberId, text),
});
