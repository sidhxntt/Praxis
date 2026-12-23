// The scheduler's surface: internal functions no client can call.
import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import { deleteFinishedJobs, jobStatus, runJob } from "./handler";

/** Runs one queued job (scheduled by enqueueJob). */
export const run = internalMutation({
  args: { jobId: v.id("jobRuns") },
  returns: v.object({ status: jobStatus }),
  handler: async (ctx, args) => await runJob(ctx, args.jobId),
});

/** Deletes finished jobs past their retention (crons.ts). */
export const deleteFinished = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => await deleteFinishedJobs(ctx),
});
