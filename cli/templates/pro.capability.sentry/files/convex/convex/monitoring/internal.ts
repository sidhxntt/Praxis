// Operator-only checks: npx convex run monitoring/internal:sentryCheck.
import { v } from "convex/values";
import { internalAction } from "../_generated/server";
import { sendSentryCheck } from "./handler";

export const sentryCheck = internalAction({
  args: {},
  returns: v.object({ sent: v.boolean() }),
  handler: async (): Promise<{ sent: boolean }> => await sendSentryCheck({ fetch }),
});
