// Transport: queue an email from the signed-in caller. Delivery happens in an
// internal action after this mutation commits (convex/email/internal.ts).
import { mutation } from "../_generated/server";
import { requireUser } from "../_shared/auth";
import { observe } from "../_shared/observability";
import { deliveryInput, emailView, queueEmail } from "./handler";

// @praxis:auth user
export const send = mutation({
  args: deliveryInput,
  returns: emailView,
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await observe(ctx, "email.send", () => queueEmail(ctx, user, args));
  },
});
