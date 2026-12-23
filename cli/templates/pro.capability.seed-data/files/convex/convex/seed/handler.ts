// Development seed data (seed-data). An operator runs it on a development
// deployment (`npm run seed`, which is `npx convex run seed/internal:run`);
// it writes a demo user's notes once and changes nothing on a second run. It
// refuses unless SEED_DATA_ENABLED is exactly "true" on that deployment, so a
// production deployment (which never sets it) cannot be seeded by mistake.
// The only file of this feature that uses ctx.db.
import type { MutationCtx } from "../_generated/server";
import { featureEnabled } from "../_shared/config";
import { AppError } from "../_shared/errors";
import { logEvent } from "../_shared/observability";

/** The demo user the seed writes for (a token identifier no provider issues). */
export const SEED_OWNER_ID = "https://seed.praxis.invalid|demo-user";

export const SEED_NOTES = [
  { title: "Welcome", body: "Seeded by npm run seed for local development." },
  { title: "Try the search", body: "Every note belongs to one user." },
  { title: "Edit me", body: "Seed data is for development deployments only." },
] as const;

export async function seedDemoData(ctx: MutationCtx): Promise<{ created: number }> {
  if (!featureEnabled("SEED_DATA_ENABLED", [])) {
    throw new AppError("forbidden", "Seeding is off on this deployment: set SEED_DATA_ENABLED=true on a development deployment only.");
  }
  const existing = await ctx.db
    .query("notes")
    .withIndex("by_owner", (q) => q.eq("ownerId", SEED_OWNER_ID))
    .take(SEED_NOTES.length);
  const titles = new Set(existing.map((note) => note.title));
  let created = 0;
  for (const note of SEED_NOTES) {
    if (titles.has(note.title)) continue;
    await ctx.db.insert("notes", { ownerId: SEED_OWNER_ID, title: note.title, body: note.body, review: "none", updatedAt: Date.now() });
    created += 1;
  }
  logEvent({ fn: "seed.run", event: "ok", requestId: null, elapsedMs: null, created });
  return { created };
}
