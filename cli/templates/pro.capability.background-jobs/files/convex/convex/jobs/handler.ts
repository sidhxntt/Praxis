// Background jobs (background-jobs) on Convex's scheduler: the row records
// the intent, ctx.scheduler.runAfter runs the work after the mutation that
// queued it commits (and only if it commits), and the job updates the same
// row. The only file of this feature that uses ctx.db.
//
// Add a job kind: name it in jobKind, do its work in performJob (or, for a
// provider call, schedule an internal action that changes state only through
// internal mutations), and enqueue it from your own feature's handler with
// enqueueJob(ctx, user, kind, input).
import { v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { AuthUser } from "../_shared/auth";
import { limits } from "../_shared/config";
import { notFound, validationFailed } from "../_shared/errors";
import { logEvent } from "../_shared/observability";
import { enforceRateLimit } from "../_shared/rateLimit";

export const jobKind = v.literal("example");
export type JobKind = Infer<typeof jobKind>;

export const jobStatus = v.union(v.literal("queued"), v.literal("succeeded"), v.literal("failed"));

export const jobView = v.object({
  id: v.id("jobRuns"),
  kind: jobKind,
  status: jobStatus,
  attempts: v.number(),
  result: v.optional(v.string()),
  createdAt: v.number(),
  updatedAt: v.number(),
});
export type JobView = Infer<typeof jobView>;

function toView(job: Doc<"jobRuns">): JobView {
  return {
    id: job._id,
    kind: job.kind,
    status: job.status,
    attempts: job.attempts,
    ...(job.result === undefined ? {} : { result: job.result }),
    createdAt: job._creationTime,
    updatedAt: job.updatedAt,
  };
}

/** The job if `user` queued it; another user's job is not_found. */
export async function getJob(ctx: QueryCtx, user: AuthUser, jobId: Id<"jobRuns">): Promise<JobView> {
  const job = await ctx.db.get("jobRuns", jobId);
  if (job === null || job.ownerId !== user.id) throw notFound("Job not found.");
  return toView(job);
}

/** Records the job and schedules it; the scheduler runs it once this mutation commits. */
export async function enqueueJob(ctx: MutationCtx, user: AuthUser, kind: JobKind, input: string): Promise<JobView> {
  if (input.length > limits.jobs.inputMaxLength) {
    throw validationFailed({ input: [`Use at most ${limits.jobs.inputMaxLength} characters.`] });
  }
  await enforceRateLimit(ctx, "jobs.enqueue", [user.id]);
  const jobId = await ctx.db.insert("jobRuns", { ownerId: user.id, kind, input, status: "queued", attempts: 0, updatedAt: Date.now() });
  await ctx.scheduler.runAfter(0, internal.jobs.internal.run, { jobId });
  const job = await ctx.db.get("jobRuns", jobId);
  return toView(job!);
}

/** What a job of each kind does with its input. Keep it deterministic and safe to rerun. */
export function performJob(kind: JobKind, input: string): string {
  switch (kind) {
    case "example":
      return `processed:${input.trim().toLowerCase()}`;
  }
}

/**
 * Runs one job. A job that already finished is left alone (a rerun is safe);
 * a failure is recorded on the row, never thrown, so the scheduler does not
 * leave the row queued.
 */
export async function runJob(ctx: MutationCtx, jobId: Id<"jobRuns">): Promise<{ status: JobView["status"] }> {
  const job = await ctx.db.get("jobRuns", jobId);
  if (job === null) return { status: "failed" };
  if (job.status !== "queued") return { status: job.status };
  const attempts = job.attempts + 1;
  try {
    const result = performJob(job.kind, job.input);
    await ctx.db.patch("jobRuns", job._id, { status: "succeeded", attempts, result, updatedAt: Date.now() });
    logEvent({ fn: "jobs.run", event: "ok", requestId: null, elapsedMs: null, kind: job.kind, jobId: job._id });
    return { status: "succeeded" };
  } catch (error) {
    await ctx.db.patch("jobRuns", job._id, { status: "failed", attempts, updatedAt: Date.now() });
    logEvent({ fn: "jobs.run", event: "error", requestId: null, elapsedMs: null, kind: job.kind, errorName: error instanceof Error ? error.name : typeof error });
    return { status: "failed" };
  }
}

/** Deletes finished job rows older than the retention period, a batch at a time (crons.ts). */
export async function deleteFinishedJobs(ctx: MutationCtx, now = Date.now()): Promise<number> {
  const cutoff = now - limits.jobs.retentionHours * 3_600_000;
  const old = await ctx.db
    .query("jobRuns")
    .withIndex("by_updated_at", (q) => q.lt("updatedAt", cutoff))
    .take(limits.cleanup.batchSize);
  let deleted = 0;
  for (const job of old) {
    if (job.status === "queued") continue;
    await ctx.db.delete("jobRuns", job._id);
    deleted += 1;
  }
  return deleted;
}
