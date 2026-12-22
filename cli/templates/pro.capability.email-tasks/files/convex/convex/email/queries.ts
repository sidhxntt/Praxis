// Transport: a queued message's delivery state, for its sender (a live query).
import { v } from "convex/values";
import { query } from "../_generated/server";
import { requireUser } from "../_shared/auth";
import { emailView, getEmail } from "./handler";

// @praxis:auth user
export const get = query({
  args: { messageId: v.id("emailMessages") },
  returns: emailView,
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await getEmail(ctx, user, args.messageId);
  },
});
