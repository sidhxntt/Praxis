// Transport: upload, save and delete the caller's files.
import { v } from "convex/values";
import { mutation } from "../_generated/server";
import { requireUser } from "../_shared/auth";
import { observe } from "../_shared/observability";
import { createUploadUrl, deleteFile, fileView, saveFile } from "./handler";

// @praxis:auth user
export const generateUploadUrl = mutation({
  args: {},
  returns: v.object({ uploadUrl: v.string() }),
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    return await observe(ctx, "files.generateUploadUrl", () => createUploadUrl(ctx, user));
  },
});

// @praxis:auth user
export const save = mutation({
  args: { storageId: v.id("_storage"), name: v.string() },
  returns: fileView,
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await observe(ctx, "files.save", () => saveFile(ctx, user, args));
  },
});

// @praxis:auth user
export const remove = mutation({
  args: { fileId: v.id("files") },
  returns: v.null(),
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    return await observe(ctx, "files.remove", () => deleteFile(ctx, user, args.fileId));
  },
});
