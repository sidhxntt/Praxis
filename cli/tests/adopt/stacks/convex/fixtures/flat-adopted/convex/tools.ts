// The functions keep the paths clients call; what they do is in tools/handler.ts.
import { v } from "convex/values";
import { internalQuery, query } from "./_generated/server";
import { memberMutation, memberQuery } from "./_shared/members";
import { addTool, listCatalogue, listToolsOf, retireTool, toolForLabel } from "./tools/handler";

// Anyone may look around before joining.
export const catalogue = query({
  handler: (ctx) => listCatalogue(ctx),
});

export const mine = memberQuery({
  args: {},
  handler: (ctx) => listToolsOf(ctx, ctx.memberId),
});

export const add = memberMutation({
  args: { name: v.string(), dailyFee: v.number() },
  handler: (ctx, args) => addTool(ctx, ctx.memberId, args),
});

export const retire = memberMutation({
  args: { id: v.id("tools") },
  handler: (ctx, { id }) => retireTool(ctx, ctx.memberId, id),
});

export const forLabel = internalQuery({
  args: { id: v.id("tools") },
  handler: (ctx, { id }) => toolForLabel(ctx, id),
});
