import { memberQuery } from "../lib/members";

/** What the caller's tools earned. */
export const totals = memberQuery({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db
      .query("tools")
      .withIndex("by_owner", (q) => q.eq("ownerId", ctx.memberId))
      .collect();
    let earned = 0;
    let loans = 0;
    for (const tool of tools) {
      const ofTool = await ctx.db
        .query("loans")
        .withIndex("by_tool", (q) => q.eq("toolId", tool._id))
        .collect();
      loans += ofTool.length;
      earned += ofTool.reduce((sum, loan) => sum + loan.fee, 0);
    }
    return { tools: tools.length, loans, earned };
  },
});
