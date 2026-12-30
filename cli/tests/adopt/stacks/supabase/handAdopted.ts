import { cpSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { handOver, writeReference } from "../../../../src/adopt/handover";
import type { SupabaseState } from "../../../../src/adopt/stacks/supabase/state";
import { adopt, commit, read, repository, write } from "../../helpers";

/*
 * The agent's work on the plants fixture, done by hand: what the steps of each
 * stage say, and nothing else. fixtures/plants-adopted has the files that are
 * the project's own; the rest is copied from the reference folder.
 */

export const PLANTS = path.resolve(__dirname, "fixtures/plants");
export const ADOPTED = path.resolve(__dirname, "fixtures/plants-adopted");

/** What stage 1 asks for in praxis.adoption.json. */
export const ENVIRONMENT = { CARD_BASE_URL: "https://plants.example.com", WEATHER_HOOK_KEY: "only-for-tests" };
export const ROUTES = [
  { method: "POST", path: "/functions/v1/plant-report", source: "supabase/functions/plant-report/index.ts:5" },
  { method: "GET", path: "/functions/v1/plant-report", source: "supabase/functions/plant-report/index.ts:7", note: "only POST is answered" },
  { method: "GET", path: "/functions/v1/share-card/:id", source: "supabase/functions/share-card/index.ts:6" },
  { method: "POST", path: "/functions/v1/weather-hook", source: "supabase/functions/weather-hook/index.ts:6" },
  { method: "GET", path: "/functions/v1/weather-hook", source: "supabase/functions/weather-hook/index.ts:7", note: "only POST is answered" },
  { method: "GET", path: "/rest/v1/plants" },
  { method: "POST", path: "/rest/v1/plants" },
  { method: "GET", path: "/rest/v1/profiles" },
  { method: "GET", path: "/rest/v1/care_tips" },
  { method: "POST", path: "/rest/v1/care_tips" },
  { method: "GET", path: "/rest/v1/weather_reports" },
  { method: "POST", path: "/rest/v1/rpc/water_plant" },
];

const copy = (from: string, root: string, files: readonly string[]) => {
  for (const file of files) cpSync(path.join(from, file), path.join(root, file), { recursive: true });
};
const change = (root: string, file: string, edit: (text: string) => string) => writeFileSync(path.join(root, file), edit(existsSync(path.join(root, file)) ? readFileSync(path.join(root, file), "utf8") : ""));

/** Stage 1: the behaviour tests, the routes and the test values. */
export function recordBehaviour(root: string): void {
  copy(ADOPTED, root, ["test"]);
  change(root, "praxis.adoption.json", (text) => `${JSON.stringify({ ...JSON.parse(text), environment: ENVIRONMENT, routes: ROUTES }, null, 2)}\n`);
}

/** Stage 3, all but the lockfiles and the types, which their tools write. */
export function moveCode(root: string, reference: string): void {
  copy(ADOPTED, root, ["supabase"]);
  copy(reference, root, ["package.json", "supabase/functions/deno.json", "supabase/functions/deno.lock", "scripts", "docs/operations", "supabase/.gitignore"]);
  change(root, "supabase/functions/deno.json", (text) => {
    const config = JSON.parse(text) as { lint: { rules: object } };
    config.lint.rules = { ...config.lint.rules, exclude: ["no-import-prefix"] };
    return `${JSON.stringify(config, null, 2)}\n`;
  });
  // The functions' own tests moved to that file's imports, so the old one at the root has nothing left to do.
  rmSync(path.join(root, "deno.json"));
  change(root, ".github/workflows/tests.yml", (text) => text.replace("deno test -A", "deno test -A --config supabase/functions/deno.json"));
  change(root, "supabase/config.toml", (text) => `${text.trimEnd()}\n\n# praxiflow add function inserts each new [functions.<name>] block above this line.\n# @praxis:functions\n`);
  change(root, "supabase/.env.example", (text) => `${text.trimEnd()}\n# Origins that may call new functions from a browser, separated by commas.\nALLOWED_ORIGINS=\n`);
  change(root, ".gitignore", (text) => `${text.trimEnd()}\nnode_modules/\n`);
  change(root, "praxis.adoption.json", (text) => {
    const state = JSON.parse(text);
    state.tests.functions = "deno test -A --config supabase/functions/deno.json";
    return `${JSON.stringify(state, null, 2)}\n`;
  });
}

/** What supabase gen types would write is made with Docker (e2e.test.ts); this names the tables, which is what doctor reads. */
const TYPES = `export type Database = {\n  public: {\n    Tables: {\n${["care_tips", "plants", "profiles", "waterings", "weather_reports"].map((table) => `      ${table}: {\n        Row: {}\n      }`).join("\n")}\n    }\n  }\n}\n`;

/** The fixture as it is after stage 3, with its records, without having run anything. */
export async function adoptedByHand(): Promise<{ root: string; state: SupabaseState; records: string[] }> {
  const root = await repository({}, { fixture: PLANTS });
  await adopt(root);
  recordBehaviour(root);
  const state = JSON.parse(await read(root, "praxis.adoption.json")) as SupabaseState;
  Object.assign(state, {
    stage: "move",
    exclude: [".github/workflows/ci.yml", "supabase/functions/_shared/config_test.ts", "supabase/functions/_shared/idempotency.ts", "supabase/functions/_shared/rate_limit.ts", "supabase/functions/_shared/shared_test.ts", "supabase/functions/health/", "supabase/functions/webhook_example/", "supabase/migrations/20261221000000_foundation.sql", "supabase/seed.sql", "supabase/tests/00_foundation_test.sql", "supabase/tests/README.md", ".npmrc"],
    unsafe: ["Tables without row level security that clients have rights on: public.care_tips"],
  });
  await write(root, { "praxis.adoption.json": `${JSON.stringify(state, null, 2)}\n` });
  const reference = await writeReference(root, state);
  // Stage 2's files, which stage 3 finds there.
  copy(reference, root, ["auth.ts", "clients.ts", "config.ts", "http.ts", "observability.ts", "operational_policy.json"].map((file) => `supabase/functions/_shared/${file}`));
  moveCode(root, reference);
  await write(root, { "types/database.ts": TYPES });
  commit(root, "move the code");
  const written = await handOver(root, state);
  await write(root, { "praxis.adoption.json": null });
  return { root, state, records: [...written.keys()] };
}
