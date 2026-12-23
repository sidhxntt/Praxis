// Transport: the caller's files and their download URLs.
import { v } from "convex/values";
import { query } from "../_generated/server";
import { requireUser } from "../_shared/auth";
import { fileUrl, fileView, listFiles } from "./handler";

// @praxis:auth user
export const list = query({
  args: {},
  returns: v.array(fileView),
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    return await listFiles(ctx, user);
  },
});

// @praxis:auth user
export const getUrl = query({
  args: { fileId: v.id("files") },
  returns: v.object({ url: v.string() }),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await fileUrl(ctx, user, args.fileId);
  },
});
