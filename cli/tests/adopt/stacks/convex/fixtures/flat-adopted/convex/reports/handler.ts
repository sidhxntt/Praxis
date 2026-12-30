import type { QueryCtx } from "../_generated/server";
import { earningsOf } from "../loans/handler";
import { listToolsOf } from "../tools/handler";

export async function totalsOf(ctx: QueryCtx, memberId: string) {
  const tools = await listToolsOf(ctx, memberId);
  const { loans, earned } = await earningsOf(ctx, tools.map((tool) => tool._id));
  return { tools: tools.length, loans, earned };
}
