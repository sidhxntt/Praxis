// Scheduled functions: crons.ts calls these; no client can.
import { v } from "convex/values";
import { internalMutation, internalQuery } from "../_generated/server";
import { cronRunView, lastRun as lastRunHandler, recordRun } from "./handler";

/**
 * Every minute (crons.ts): proof that the scheduler is running. Alert when
 * lastRun for "schedule.heartbeat" is more than a few minutes old.
 */
export const heartbeat = internalMutation({
  args: {},
  returns: v.object({ ranAt: v.number() }),
  handler: async (ctx) => await recordRun(ctx, "schedule.heartbeat"),
});

/** When a scheduled job last ran (operator: npx convex run schedule/internal:lastRun). */
export const lastRun = internalQuery({
  args: { name: v.string() },
  returns: cronRunView,
  handler: async (ctx, args) => await lastRunHandler(ctx, args.name),
});
