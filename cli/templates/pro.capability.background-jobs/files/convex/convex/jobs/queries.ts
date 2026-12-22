// Transport: a job's state, for the caller who queued it. Subscribed with
// useQuery, it updates when the job finishes.
import { v } from "convex/values";
import { query } from "../_generated/server";
import { requireUser } from "../_shared/auth";
import { getJob, jobView } from "./handler";

// @praxis:auth user
export const get = query({
  args: { jobId: v.id("jobRuns") },
  returns: jobView,
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await getJob(ctx, user, args.jobId);
  },
});
