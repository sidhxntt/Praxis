// Transport: provider calls. An action never touches ctx.db: it reads and
// changes state only through internal queries and mutations (internal.ts),
// and calls the provider through handler.ts with an injected fetch.
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { action } from "../_generated/server";
import { requireUser } from "../_shared/auth";
import { observe } from "../_shared/observability";
import { enforceRateLimitFromAction } from "../_shared/rateLimit";
import { reviewProviderConfig, sendReviewRequest } from "./handler";

// @praxis:auth user
export const requestReview = action({
  args: { noteId: v.id("notes") },
  returns: v.object({ sent: v.boolean() }),
  handler: async (ctx, args): Promise<{ sent: boolean }> => {
    const user = await requireUser(ctx);
    return await observe(ctx, "notes.requestReview", async () => {
      await enforceRateLimitFromAction(ctx, "notes.requestReview", [user.id]);
      const subject = await ctx.runQuery(internal.notes.internal.noteForReview, {
        ownerId: user.id,
        noteId: args.noteId,
      });
      const outcome = await sendReviewRequest({ fetch }, reviewProviderConfig(), subject);
      await ctx.runMutation(internal.notes.internal.markReviewRequested, {
        ownerId: user.id,
        noteId: args.noteId,
        providerRequestId: outcome.providerRequestId,
      });
      return { sent: outcome.sent };
    });
  },
});
