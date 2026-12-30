import type { MutationCtx, QueryCtx } from "../_generated/server";

const find = (ctx: QueryCtx, memberId: string) =>
  ctx.db
    .query("memberNotes")
    .withIndex("by_member", (q) => q.eq("memberId", memberId))
    .unique();

export async function noteOf(ctx: QueryCtx, memberId: string) {
  const note = await find(ctx, memberId);
  return note?.text ?? "";
}

export async function writeNote(ctx: MutationCtx, memberId: string, text: string) {
  const note = await find(ctx, memberId);
  if (note) await ctx.db.patch(note._id, { text });
  else await ctx.db.insert("memberNotes", { memberId, text });
}
