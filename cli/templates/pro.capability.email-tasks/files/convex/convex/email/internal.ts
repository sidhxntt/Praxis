// Delivery: the scheduler runs deliver once the message is queued. The action
// reads and changes state only through the internal query and mutation here.
import { v } from "convex/values";
import { internal } from "../_generated/api";
import { internalAction, internalMutation, internalQuery } from "../_generated/server";
import { deliveryInput, emailProviderConfig, messageForDelivery, recordDelivery, sendEmail } from "./handler";

export const forDelivery = internalQuery({
  args: { messageId: v.id("emailMessages") },
  returns: v.union(v.null(), deliveryInput),
  handler: async (ctx, args) => await messageForDelivery(ctx, args.messageId),
});

export const markDelivered = internalMutation({
  args: {
    messageId: v.id("emailMessages"),
    status: v.union(v.literal("sent"), v.literal("skipped"), v.literal("failed")),
    providerMessageId: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => await recordDelivery(ctx, args),
});

export const deliver = internalAction({
  args: { messageId: v.id("emailMessages") },
  returns: v.null(),
  handler: async (ctx, args): Promise<null> => {
    const message = await ctx.runQuery(internal.email.internal.forDelivery, { messageId: args.messageId });
    if (message === null) return null;
    const outcome = await sendEmail({ fetch }, emailProviderConfig(), message);
    await ctx.runMutation(internal.email.internal.markDelivered, { messageId: args.messageId, ...outcome });
    return null;
  },
});
