import { existsSync, readFileSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { PraxisConfig } from "../config/legacy";
import { normalizeConfig } from "../config/normalize";

/**
 * types/database.ts for a new Supabase project. The file is what
 * `supabase gen types --lang typescript --schema public` prints for the
 * migrations the project starts with, and those depend on its capabilities
 * (search adds public.documents and public.search_documents, ...). Generation
 * runs no database, so the file is assembled from the typegen output of each
 * table and function (templates/serverless.supabase/types/fragments.json), in
 * the order and with the separators typegen uses: names sorted, tables joined
 * by "," after each closing brace, functions by ",\n". verify's types step and
 * doctor --architecture then hold it to the real typegen.
 */

interface Fragment {
  owner: string;
  text: string;
}

interface Fragments {
  tables: Record<string, Fragment>;
  functions: Record<string, Fragment>;
}

const TABLES_OPEN = "          Tables: {\n";
const VIEWS = "\n          }\n          Views: {";
const FUNCTIONS_OPEN = "          Functions: {\n";
const ENUMS = "\n          }\n          Enums: {";
const INDENT = "            ";
const NONE = `${INDENT}[_ in never]: never`;

export function fragmentsFile(templatesRoot: string): string {
  return path.join(templatesRoot, "serverless.supabase", "types", "fragments.json");
}

/** The entries the foundation and these capabilities own, by name. */
function owned(entries: Record<string, Fragment>, owners: ReadonlySet<string>): string[] {
  return Object.keys(entries).sort().filter((name) => owners.has(entries[name].owner)).map((name) => entries[name].text);
}

/** Replaces the Tables and Functions blocks of typegen's output with the entries the capabilities own. */
export function assembleTypes(base: string, fragments: Fragments, capabilities: readonly string[]): string {
  const owners = new Set(["foundation", ...capabilities]);
  const tables = owned(fragments.tables, owners);
  const functions = owned(fragments.functions, owners);
  const replace = (text: string, open: string, close: string, body: string) => {
    const start = text.indexOf(open);
    const end = text.indexOf(close, start);
    if (start < 0 || end < 0) throw new Error(`types/database.ts is not supabase gen types output (no ${open.trim()} block)`);
    return `${text.slice(0, start + open.length)}${body}${text.slice(end)}`;
  };
  let text = replace(base, TABLES_OPEN, VIEWS, tables.length ? `${INDENT}${tables.join(",")}` : NONE);
  text = replace(text, FUNCTIONS_OPEN, ENUMS, functions.length ? `${INDENT}${functions.join(",\n")}` : NONE);
  return text;
}

/** Rewrites the staged types/database.ts of a Supabase project for its capabilities. */
export async function writeSupabaseTypes(staging: string, config: PraxisConfig, templatesRoot: string): Promise<void> {
  const backend = normalizeConfig(config).config.backend;
  if (backend?.architecture !== "serverless" || backend.platform !== "supabase") return;
  const file = path.join(staging, "types", "database.ts");
  const source = fragmentsFile(templatesRoot);
  if (!existsSync(file) || !existsSync(source)) return;
  const fragments = JSON.parse(readFileSync(source, "utf8")) as Fragments;
  const before = await readFile(file, "utf8");
  const after = assembleTypes(before, fragments, backend.capabilities.resolved);
  if (after !== before) await writeFile(file, after);
}
