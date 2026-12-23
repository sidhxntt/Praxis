// Operator-only: `npm run seed` (npx convex run seed/internal:run). Internal,
// so no client can call it.
import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import { seedDemoData } from "./handler";

export const run = internalMutation({
  args: {},
  returns: v.object({ created: v.number() }),
  handler: async (ctx) => await seedDemoData(ctx),
});
