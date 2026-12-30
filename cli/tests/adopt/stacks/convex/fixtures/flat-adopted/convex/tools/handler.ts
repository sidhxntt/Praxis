import type { Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { fail } from "../_shared/failures";

export async function listCatalogue(ctx: QueryCtx) {
  const tools = await ctx.db.query("tools").withIndex("by_name").collect();
  return tools.filter((tool) => !tool.retired).map((tool) => ({ id: tool._id, name: tool.name, dailyFee: tool.dailyFee }));
}

export const listToolsOf = (ctx: QueryCtx, memberId: string) =>
  ctx.db
    .query("tools")
    .withIndex("by_owner", (q) => q.eq("ownerId", memberId))
    .order("desc")
    .collect();

export async function addTool(ctx: MutationCtx, memberId: string, args: { name: string; dailyFee: number }) {
  const name = args.name.trim();
  if (name.length < 2) throw fail("BAD_INPUT", "Give the tool a name.");
  if (args.dailyFee < 0) throw fail("BAD_INPUT", "A fee cannot be negative.");
  return ctx.db.insert("tools", { ownerId: memberId, name, dailyFee: args.dailyFee, retired: false });
}

export async function retireTool(ctx: MutationCtx, memberId: string, id: Id<"tools">) {
  const tool = await ctx.db.get(id);
  if (!tool) throw fail("NOT_FOUND", "There is no such tool.");
  if (tool.ownerId !== memberId) throw fail("NOT_YOURS", "Only its owner can retire a tool.");
  await ctx.db.patch(id, { retired: true });
  return null;
}

export async function toolForLabel(ctx: QueryCtx, id: Id<"tools">) {
  const tool = await ctx.db.get(id);
  return tool && { name: tool.name, ownerId: tool.ownerId };
}
