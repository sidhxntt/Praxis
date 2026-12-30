import type { StackEntry } from "../../stack";
import type { SupabaseDetected } from "./detect";

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** A Supabase backend on its own: SQL migrations and Edge Functions. */
export const supabase: StackEntry<SupabaseDetected> = {
  id: "supabase",
  name: "Supabase",
  // After the servers: an Express backend may keep its database in supabase/ too.
  priority: 60,
  needs: "a supabase/ folder with a migration history that can be applied to an empty database, and nothing but the backend beside it",
  summary: "Supabase with SQL migrations and Edge Functions",
  adopts: ({ shape, backend }) => shape === "backend" && backend?.architecture === "serverless" && backend.platform === "supabase",
  detected: ({ object, text, nullable, strings }) => object({
    stack: { const: "supabase" },
    name: text,
    folder: nullable,
    packageManager: text,
    versions: object({ postgres: nullable, supabaseJs: nullable, cli: nullable }),
    functions: { type: "array", items: object({ name: text, verifyJwt: { type: "boolean" }, entry: nullable }) },
    migrations: strings,
    tests: object({ functions: nullable, database: { type: "boolean" } }),
    environment: strings,
    deployment: strings,
    codeSearches: strings,
  }),
  describe: ({ versions, functions, migrations, tests }) => [
    `Supabase on PostgreSQL ${versions.postgres ?? "17"}, supabase-js ${versions.supabaseJs ?? "not used"}, ${versions.cli ? `CLI ${versions.cli} in package.json` : "the CLI on this computer"}`,
    `${plural(functions.length, "Edge Function")} (${functions.filter((item) => !item.verifyJwt).length} without a JWT check of the platform) and ${plural(migrations.length, "migration")}. Tests of its own: ${[tests.functions, tests.database ? "supabase test db" : null].filter(Boolean).join(", ") || "none"}.`,
  ],
  manifest: () => "package.json",
  load: async () => (await import("./index")).SUPABASE,
};
