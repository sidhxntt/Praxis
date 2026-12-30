// The function keeps the path clients call; what it does is in reports/handler.ts.
import { memberQuery } from "../_shared/members";
import { totalsOf } from "../reports/handler";

/** What the caller's tools earned. */
export const totals = memberQuery({
  args: {},
  handler: (ctx) => totalsOf(ctx, ctx.memberId),
});
