import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { fail } from "../_shared/failures";
import { LONGEST_LOAN, WEEK } from "../_shared/lending";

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

export const listLoansOf = (ctx: QueryCtx, memberId: string) =>
  ctx.db
    .query("loans")
    .withIndex("by_borrower", (q) => q.eq("borrowerId", memberId))
    .order("desc")
    .collect();

export async function borrowTool(ctx: MutationCtx, memberId: string, { toolId, days }: { toolId: Id<"tools">; days: number }) {
  if (days < 1 || days > LONGEST_LOAN) throw fail("BAD_INPUT", `Borrow for 1 to ${LONGEST_LOAN} days.`);
  const tool = await ctx.db.get(toolId);
  if (!tool || tool.retired) throw fail("NOT_FOUND", "There is no such tool.");
  if (await openLoan(ctx, toolId)) throw fail("ON_LOAN", "Somebody has it already.");
  const fee = tool.ownerId === memberId ? 0 : feeFor(days, tool.dailyFee);
  const id = await ctx.db.insert("loans", { toolId, borrowerId: memberId, days, fee, dueAt: Date.now() + days * DAY });
  return { id, fee };
}

export async function giveToolBack(ctx: MutationCtx, memberId: string, id: Id<"loans">) {
  const loan = await ctx.db.get(id);
  if (!loan) throw fail("NOT_FOUND", "There is no such loan.");
  if (loan.borrowerId !== memberId) throw fail("NOT_YOURS", "Only the borrower can give it back.");
  if (loan.returnedAt === undefined) await ctx.db.patch(id, { returnedAt: Date.now() });
  return null;
}

export async function returnThroughBox(ctx: MutationCtx, id: string) {
  const toolId = ctx.db.normalizeId("tools", id);
  const loan = toolId && (await openLoan(ctx, toolId));
  if (!loan) return false;
  await ctx.db.patch(loan._id, { returnedAt: Date.now() });
  return true;
}

export async function markLateLoans(ctx: MutationCtx, cursor: string | undefined) {
  const page = await ctx.db.query("loans").paginate({ numItems: 50, cursor: cursor ?? null });
  for (const loan of page.page) {
    if (loan.returnedAt === undefined && loan.dueAt < Date.now()) await ctx.db.patch(loan._id, { late: true });
  }
  if (!page.isDone) await ctx.scheduler.runAfter(0, internal.loans.markLate, { cursor: page.continueCursor });
}

/** What the loans of these tools earned. */
export async function earningsOf(ctx: QueryCtx, tools: Id<"tools">[]) {
  let earned = 0;
  let loans = 0;
  for (const toolId of tools) {
    const ofTool = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", toolId))
      .collect();
    loans += ofTool.length;
    earned += ofTool.reduce((sum, loan) => sum + loan.fee, 0);
  }
  return { loans, earned };
}
