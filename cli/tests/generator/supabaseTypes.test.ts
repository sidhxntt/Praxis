import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { serverlessCapabilities } from "../../src/config/capabilities";
import { assembleTypes, fragmentsFile } from "../../src/generator/supabaseTypes";

const templates = path.resolve(__dirname, "../../templates");
const base = readFileSync(path.join(templates, "serverless.supabase/files/common/types/database.ts"), "utf8");
const fragments = JSON.parse(readFileSync(fragmentsFile(templates), "utf8"));

/**
 * types/database.ts is assembled from supabase gen types output per table and
 * function. The full run against a local stack (praxiflow verify's
 * tests.types step on the all-capability project, cli/scripts/runtime
 * target supabase-capabilities) checks it byte for byte; these check the
 * assembly rules that run depends on.
 */
describe("Supabase database types for a new project", () => {
  it("are the template's own file for the foundation alone", () => {
    expect(assembleTypes(base, fragments, [])).toBe(base);
  });

  it("list each capability's tables and functions, sorted, with typegen's separators", () => {
    const text = assembleTypes(base, fragments, ["search", "realtime", "background-jobs"]);
    expect(text).toContain('          Tables: {\n            "documents": {\n');
    expect(text).toContain('\n                },"messages": {\n');
    expect(text).not.toContain('"feature_flags"');
    const functions = text.slice(text.indexOf("          Functions: {"), text.indexOf("          Enums: {"));
    const names = [...functions.matchAll(/^(?: {12})?"([a-z_]+)":\n/gm)].map((match) => match[1]);
    expect(names).toEqual([...names].sort());
    expect(names).toEqual(expect.arrayContaining(["claim_jobs", "enqueue_job", "finish_job", "search_documents", "take_rate_limit"]));
    expect(names).not.toContain("has_role");
  });

  it("own every fragment by the foundation or a capability that applies on Supabase", () => {
    const allowed = new Set(["foundation", ...serverlessCapabilities("supabase")]);
    for (const kind of ["tables", "functions"] as const) {
      for (const [name, fragment] of Object.entries(fragments[kind] as Record<string, { owner: string; text: string }>)) {
        expect(allowed.has(fragment.owner), `${name}: ${fragment.owner}`).toBe(true);
        expect(fragment.text.startsWith(`"${name}":`)).toBe(true);
      }
    }
  });
});
