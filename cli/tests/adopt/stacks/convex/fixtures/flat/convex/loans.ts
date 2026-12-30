import { v } from "convex/values";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { internalMutation, type QueryCtx } from "./_generated/server";
import { fail } from "./lib/errors";
import { LONGEST_LOAN, WEEK } from "./lib/limits";
import { memberMutation, memberQuery } from "./lib/members";

const DAY = 24 * 60 * 60 * 1000;

/** Ten percent less from a week on. */
export const feeFor = (days: number, dailyFee: number) => Math.round(days * dailyFee * (days >= WEEK ? 0.9 : 1));

async function openLoan(ctx: QueryCtx, toolId: Id<"tools">) {
  const loans = await ctx.db
    .query("loans")
    .withIndex("by_tool", (q) => q.eq("toolId", toolId))
    .collect();
  return loans.find((loan) => loan.returnedAt === undefined);
}

export const mine = memberQuery({
  args: {},
  handler: async (ctx) =>
    ctx.db
      .query("loans")
      .withIndex("by_borrower", (q) => q.eq("borrowerId", ctx.memberId))
      .order("desc")
      .collect(),
});

export const borrow = memberMutation({
  args: { toolId: v.id("tools"), days: v.number() },
  handler: async (ctx, { toolId, days }) => {
    if (days < 1 || days > LONGEST_LOAN) throw fail("BAD_INPUT", `Borrow for 1 to ${LONGEST_LOAN} days.`);
    const tool = await ctx.db.get(toolId);
    if (!tool || tool.retired) throw fail("NOT_FOUND", "There is no such tool.");
    if (await openLoan(ctx, toolId)) throw fail("ON_LOAN", "Somebody has it already.");
    const fee = tool.ownerId === ctx.memberId ? 0 : feeFor(days, tool.dailyFee);
    const id = await ctx.db.insert("loans", { toolId, borrowerId: ctx.memberId, days, fee, dueAt: Date.now() + days * DAY });
    return { id, fee };
  },
});

export const giveBack = memberMutation({
  args: { id: v.id("loans") },
  handler: async (ctx, { id }) => {
    const loan = await ctx.db.get(id);
    if (!loan) throw fail("NOT_FOUND", "There is no such loan.");
    if (loan.borrowerId !== ctx.memberId) throw fail("NOT_YOURS", "Only the borrower can give it back.");
    if (loan.returnedAt === undefined) await ctx.db.patch(id, { returnedAt: Date.now() });
    return null;
  },
});

/** The box at the shed's door reports what was put in it. */
export const putInBox = internalMutation({
  args: { toolId: v.string() },
  handler: async (ctx, args) => {
    const toolId = ctx.db.normalizeId("tools", args.toolId);
    const loan = toolId && (await openLoan(ctx, toolId));
    if (!loan) return false;
    await ctx.db.patch(loan._id, { returnedAt: Date.now() });
    return true;
  },
});

/** Every night: a page of loans at a time. */
export const markLate = internalMutation({
  args: { cursor: v.optional(v.string()) },
  handler: async (ctx, { cursor }) => {
    const page = await ctx.db.query("loans").paginate({ numItems: 50, cursor: cursor ?? null });
    for (const loan of page.page) {
      if (loan.returnedAt === undefined && loan.dueAt < Date.now()) await ctx.db.patch(loan._id, { late: true });
    }
    if (!page.isDone) await ctx.scheduler.runAfter(0, internal.loans.markLate, { cursor: page.continueCursor });
  },
});
