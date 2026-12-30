// The functions keep the paths clients call; what they do is in loans/handler.ts.
import { v } from "convex/values";
import { internalMutation } from "./_generated/server";
import { memberMutation, memberQuery } from "./_shared/members";
import { borrowTool, giveToolBack, listLoansOf, markLateLoans, returnThroughBox } from "./loans/handler";

export const mine = memberQuery({
  args: {},
  handler: (ctx) => listLoansOf(ctx, ctx.memberId),
});

export const borrow = memberMutation({
  args: { toolId: v.id("tools"), days: v.number() },
  handler: (ctx, args) => borrowTool(ctx, ctx.memberId, args),
});

export const giveBack = memberMutation({
  args: { id: v.id("loans") },
  handler: (ctx, { id }) => giveToolBack(ctx, ctx.memberId, id),
});

/** The box at the shed's door reports what was put in it. */
export const putInBox = internalMutation({
  args: { toolId: v.string() },
  handler: (ctx, args) => returnThroughBox(ctx, args.toolId),
});

/** Every night: a page of loans at a time. */
export const markLate = internalMutation({
  args: { cursor: v.optional(v.string()) },
  handler: (ctx, { cursor }) => markLateLoans(ctx, cursor),
});
