import { v } from "convex/values";
import { internal } from "./_generated/api";
import { action } from "./_generated/server";
import { fail } from "./_shared/failures";
import { requireMember } from "./_shared/members";

/** The text for the printer in the shed. */
export const print = action({
  args: { id: v.id("tools"), copies: v.number() },
  handler: async (ctx, { id, copies }): Promise<{ text: string; copies: number }> => {
    const memberId = await requireMember(ctx);
    const tool = await ctx.runQuery(internal.tools.forLabel, { id });
    if (!tool || tool.ownerId !== memberId) throw fail("NOT_YOURS", "Only its owner can print a label.");
    return { text: `${tool.name.toUpperCase()} / property of ${tool.ownerId}`, copies: Math.min(copies, 10) };
  },
});
