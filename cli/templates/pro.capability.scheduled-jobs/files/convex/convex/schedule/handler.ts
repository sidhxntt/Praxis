// Scheduled work (scheduled-jobs): crons.ts runs internal functions on a
// schedule (the Convex mirror of pg_cron). Each run is recorded in cronRuns,
// so an operator (or a monitor) can see when a job last ran:
//
//   npx convex run schedule/internal:lastRun '{"name":"schedule.heartbeat"}'
//
// Add a scheduled job with `praxiflow add job <feature> <name> --schedule "17 3 * * *"`.
// The only file of this feature that uses ctx.db.
import { v, type Infer } from "convex/values";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import { limits } from "../_shared/config";
import { logEvent } from "../_shared/observability";

export const cronRunView = v.union(v.null(), v.object({ name: v.string(), ranAt: v.number() }));
export type CronRunView = Infer<typeof cronRunView>;

/** Records that a scheduled job ran, and keeps only the newest runs of it. */
export async function recordRun(ctx: MutationCtx, name: string, now = Date.now()): Promise<{ ranAt: number }> {
  await ctx.db.insert("cronRuns", { name, ranAt: now });
  const older = await ctx.db
    .query("cronRuns")
    .withIndex("by_name_ran_at", (q) => q.eq("name", name))
    .order("desc")
    .take(limits.schedule.keepRuns + limits.cleanup.batchSize);
  for (const run of older.slice(limits.schedule.keepRuns)) await ctx.db.delete("cronRuns", run._id);
  logEvent({ fn: name, event: "ok", requestId: null, elapsedMs: null });
  return { ranAt: now };
}

/** The newest run of a scheduled job, or null when it never ran. */
export async function lastRun(ctx: QueryCtx, name: string): Promise<CronRunView> {
  const run = await ctx.db
    .query("cronRuns")
    .withIndex("by_name_ran_at", (q) => q.eq("name", name))
    .order("desc")
    .first();
  return run === null ? null : { name: run.name, ranAt: run.ranAt };
}
