// Transport: queue a background job for the caller. The job runs after this
// mutation commits; read its outcome with jobs/queries:get (a live query).
import { v } from "convex/values";
import { mutation } from "../_generated/server";
import { requireUser } from "../_shared/auth";
import { observe } from "../_shared/observability";
import { enqueueJob, jobKind, jobView } from "./handler";

// @praxis:auth user
export const enqueue = mutation({
  args: { kind: jobKind, input: v.string() },
  returns: jobView,
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await observe(ctx, "jobs.enqueue", () => enqueueJob(ctx, user, args.kind, args.input));
  },
});
