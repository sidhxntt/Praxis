// Full-text search (search) with a Convex search index: notes.search_title in
// convex/schema.ts indexes the title and filters by owner, so a caller only
// ever searches their own notes. Results are ranked by relevance. The only
// file of this feature that uses ctx.db.
//
// Search another table the same way: add .searchIndex("search_<field>",
// { searchField: "<field>", filterFields: ["ownerId"] }) to it in schema.ts
// and a function here that queries it with .withSearchIndex(...).
import { v, type Infer } from "convex/values";
import type { QueryCtx } from "../_generated/server";
import type { AuthUser } from "../_shared/auth";
import { limits } from "../_shared/config";
import { validationFailed } from "../_shared/errors";

export const noteHit = v.object({ id: v.id("notes"), title: v.string() });
export type NoteHit = Infer<typeof noteHit>;

export function validateSearchText(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) throw validationFailed({ text: ["Enter something to search for."] });
  if (trimmed.length > limits.search.textMaxLength) throw validationFailed({ text: [`Use at most ${limits.search.textMaxLength} characters.`] });
  return trimmed;
}

/** The caller's notes whose title matches `text`, most relevant first. */
export async function searchNotes(ctx: QueryCtx, user: AuthUser, text: string): Promise<NoteHit[]> {
  const search = validateSearchText(text);
  const notes = await ctx.db
    .query("notes")
    .withSearchIndex("search_title", (q) => q.search("title", search).eq("ownerId", user.id))
    .take(limits.search.resultsMax);
  return notes.map((note) => ({ id: note._id, title: note.title }));
}
