import { v } from "convex/values";
import { internalQuery, query } from "./_generated/server";
import { fail } from "./lib/errors";
import { memberMutation, memberQuery } from "./lib/members";

// Anyone may look around before joining.
export const catalogue = query({
  handler: async (ctx) => {
    const tools = await ctx.db.query("tools").withIndex("by_name").collect();
    return tools.filter((tool) => !tool.retired).map((tool) => ({ id: tool._id, name: tool.name, dailyFee: tool.dailyFee }));
  },
});

export const mine = memberQuery({
  args: {},
  handler: async (ctx) =>
    ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", ctx.memberId))
      .order("desc")
      .collect(),
});

export const add = memberMutation({
  args: { name: v.string(), dailyFee: v.number() },
  handler: async (ctx, args) => {
    const name = args.name.trim();
    if (name.length < 2) throw fail("BAD_INPUT", "Give the tool a name.");
    if (args.dailyFee < 0) throw fail("BAD_INPUT", "A fee cannot be negative.");
    return ctx.db.insert("tools", { ownerId: ctx.memberId, name, dailyFee: args.dailyFee, retired: false });
  },
});

export const retire = memberMutation({
  args: { id: v.id("tools") },
  handler: async (ctx, { id }) => {
    const tool = await ctx.db.get(id);
    if (!tool) throw fail("NOT_FOUND", "There is no such tool.");
    if (tool.ownerId !== ctx.memberId) throw fail("NOT_YOURS", "Only its owner can retire a tool.");
    await ctx.db.patch(id, { retired: true });
    return null;
  },
});

export const forLabel = internalQuery({
  args: { id: v.id("tools") },
  handler: async (ctx, { id }) => {
    const tool = await ctx.db.get(id);
    return tool && { name: tool.name, ownerId: tool.ownerId };
  },
});
