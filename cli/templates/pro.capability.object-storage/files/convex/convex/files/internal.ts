// Storage housekeeping: crons.ts runs it; no client can.
import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import { limits } from "../_shared/config";
import { deleteOrphanUploads as deleteOrphanUploadsHandler } from "./handler";

/** Deletes refused and abandoned uploads (no file row references them). */
export const deleteOrphanUploads = internalMutation({
  args: { olderThanMinutes: v.optional(v.number()) },
  returns: v.number(),
  handler: async (ctx, args) => await deleteOrphanUploadsHandler(ctx, args.olderThanMinutes ?? limits.files.orphanMinutes),
});
