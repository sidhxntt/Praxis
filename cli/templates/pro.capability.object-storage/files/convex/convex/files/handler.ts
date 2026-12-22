// File storage (object-storage) on Convex's own file storage. A signed-in
// user asks for an upload URL, uploads the bytes straight to Convex, then
// saves the file: the handler checks the stored size and content type against
// the allow-list in convex/_shared/limits.json and refuses anything outside
// it. A refused or abandoned upload is never referenced by a file row, and
// deleteOrphanUploads (crons.ts, hourly) removes such uploads once they are
// older than limits.files.orphanMinutes: a refusal cannot delete the bytes
// itself, because the refusal rolls back the mutation, storage included.
// Only the owner can list, read or delete a file. The only file of this
// feature that uses ctx.db and ctx.storage.
import { v, type Infer } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../_generated/server";
import type { AuthUser } from "../_shared/auth";
import { limits } from "../_shared/config";
import { AppError, notFound, validationFailed } from "../_shared/errors";
import { enforceRateLimit } from "../_shared/rateLimit";

export const fileView = v.object({
  id: v.id("files"),
  name: v.string(),
  contentType: v.string(),
  size: v.number(),
  createdAt: v.number(),
});
export type FileView = Infer<typeof fileView>;

function toView(file: Doc<"files">): FileView {
  return { id: file._id, name: file.name, contentType: file.contentType, size: file.size, createdAt: file._creationTime };
}

/** An upload URL for one file; it expires after an hour. Rate-limited per user. */
export async function createUploadUrl(ctx: MutationCtx, user: AuthUser): Promise<{ uploadUrl: string }> {
  await enforceRateLimit(ctx, "files.upload", [user.id]);
  return { uploadUrl: await ctx.storage.generateUploadUrl() };
}

/**
 * Saves an uploaded file for its uploader once its size and type pass the
 * checks. A file outside the limits is deleted from storage and refused.
 */
export async function saveFile(
  ctx: MutationCtx,
  user: AuthUser,
  input: { storageId: Id<"_storage">; name: string },
): Promise<FileView> {
  const name = input.name.trim();
  if (!name || name.length > limits.files.nameMaxLength) {
    throw validationFailed({ name: [`Use a file name of 1 to ${limits.files.nameMaxLength} characters.`] });
  }
  const stored = await ctx.db.system.get("_storage", input.storageId);
  if (stored === null) throw notFound("Upload not found.");
  const claimed = await ctx.db
    .query("files")
    .withIndex("by_storage", (q) => q.eq("storageId", input.storageId))
    .first();
  if (claimed !== null) throw new AppError("conflict", "This upload is already saved.");
  const contentType = (stored.contentType ?? "").split(";")[0]!.trim().toLowerCase();
  if (stored.size > limits.files.maxBytes) {
    throw new AppError("payload_too_large", `Files may be at most ${limits.files.maxBytes} bytes.`);
  }
  if (!(limits.files.contentTypes as readonly string[]).includes(contentType)) {
    throw new AppError("unsupported_media_type", `Allowed file types: ${limits.files.contentTypes.join(", ")}.`);
  }
  const fileId = await ctx.db.insert("files", { ownerId: user.id, storageId: input.storageId, name, contentType, size: stored.size });
  return toView((await ctx.db.get("files", fileId))!);
}

async function loadOwnedFile(ctx: QueryCtx, user: AuthUser, fileId: Id<"files">): Promise<Doc<"files">> {
  const file = await ctx.db.get("files", fileId);
  if (file === null || file.ownerId !== user.id) throw notFound("File not found.");
  return file;
}

export async function listFiles(ctx: QueryCtx, user: AuthUser): Promise<FileView[]> {
  const files = await ctx.db
    .query("files")
    .withIndex("by_owner", (q) => q.eq("ownerId", user.id))
    .order("desc")
    .take(limits.files.listMax);
  return files.map(toView);
}

/** A short-lived download URL for the owner. */
export async function fileUrl(ctx: QueryCtx, user: AuthUser, fileId: Id<"files">): Promise<{ url: string }> {
  const file = await loadOwnedFile(ctx, user, fileId);
  const url = await ctx.storage.getUrl(file.storageId);
  if (url === null) throw notFound("File not found.");
  return { url };
}

export async function deleteFile(ctx: MutationCtx, user: AuthUser, fileId: Id<"files">): Promise<null> {
  const file = await loadOwnedFile(ctx, user, fileId);
  await ctx.storage.delete(file.storageId);
  await ctx.db.delete("files", file._id);
  return null;
}

/**
 * Deletes uploads no file row references (refused or abandoned) once they are
 * older than `olderThanMinutes`, a batch at a time (crons.ts).
 */
export async function deleteOrphanUploads(ctx: MutationCtx, olderThanMinutes: number, now = Date.now()): Promise<number> {
  const cutoff = now - olderThanMinutes * 60_000;
  const uploads = await ctx.db.system
    .query("_storage")
    .withIndex("by_creation_time", (q) => q.lt("_creationTime", cutoff))
    .take(limits.cleanup.batchSize);
  let deleted = 0;
  for (const upload of uploads) {
    const file = await ctx.db
      .query("files")
      .withIndex("by_storage", (q) => q.eq("storageId", upload._id))
      .first();
    if (file !== null) continue;
    await ctx.storage.delete(upload._id);
    deleted += 1;
  }
  return deleted;
}
