import type { Finding } from "../../../verify/types";
import { ADOPTION_FILE, finding } from "../../stack";
import { FOUNDATION_TABLES } from "./detect";
import type { ConvexState } from "./state";

/*
 * What a Convex backend offers and keeps: its functions with what they take
 * and give, its HTTP routes, its tables with every field and index, and its
 * scheduled jobs. A local backend evaluated them from the code, so they can be
 * compared exactly, however the code is written: none of it may change.
 */

export interface BackendFacts {
  /** By path, internal ones too: a scheduled call that waits in a live database names its function by path. */
  functions: Record<string, { kind: string; visibility: string; args: unknown; returns: unknown }>;
  /** "POST /hooks/box". */
  routes: string[];
  tables: Record<string, { document: unknown; indexes: Record<string, unknown> }>;
  crons: Record<string, { schedule: unknown; runs: string; args: unknown }>;
  /** The schema says documents are not checked. */
  unvalidated?: boolean;
}

/** What Praxis's own files add. */
const PRAXIS = {
  functions: /^_shared\/(rateLimit|idempotency):/,
  routes: ["GET /health"],
  crons: /^_shared\/(rateLimit|idempotency):/,
};

/** The same value, whatever the order of its keys. */
function text(value: unknown): string {
  return JSON.stringify(value, (_key, item: unknown) => (item && typeof item === "object" && !Array.isArray(item) ? Object.fromEntries(Object.entries(item).sort(([left], [right]) => (left < right ? -1 : 1))) : item));
}

const takesAnything = (args: unknown): boolean => (args as { type?: string } | null)?.type === "any";
/** Public functions without a validator for their arguments. */
export const uncheckedFunctions = (facts: BackendFacts): string[] => Object.entries(facts.functions).filter(([, item]) => item.visibility === "public" && takesAnything(item.args)).map(([name]) => name).sort();

const MERGED = (name: string) => `If it came with a merge from another branch, add ${JSON.stringify(name)} to "merged" in ${ADOPTION_FILE} and tell the person.`;

/** The functions and routes the backend has and the lists do not, and the other way round. */
export function listFindings(facts: BackendFacts, state: Pick<ConvexState, "functions" | "routes">): Finding[] {
  const findings: Finding[] = [];
  const open = Object.keys(facts.functions).filter((name) => facts.functions[name].visibility === "public").sort();
  const compare = (what: string, field: "functions" | "routes", there: readonly string[], listed: readonly string[], entry: (name: string) => unknown) => {
    const missing = there.filter((name) => !listed.includes(name));
    const extra = listed.filter((name) => !there.includes(name));
    if (missing.length) findings.push(finding("function-unlisted", `The backend has ${what} that are not in the list: ${missing.join(", ")}.`, `Add to "${field}", then write tests for them:\n${missing.map((name) => JSON.stringify(entry(name))).join(",\n")}`, ADOPTION_FILE));
    if (extra.length) findings.push(finding("function-unlisted", `The list has ${what} the backend does not: ${extra.join(", ")}.`, `Take them out of "${field}".`, ADOPTION_FILE));
  };
  compare("public functions", "functions", open, state.functions.map((item) => item.path), (path) => ({ path }));
  compare("HTTP routes", "routes", facts.routes, state.routes.map((item) => `${item.method} ${item.path}`), (name) => ({ method: name.split(" ")[0], path: name.split(" ")[1] }));
  return findings;
}

const file = (name: string) => `convex/${name.split(":")[0]}.ts`;

/** Everything that is not what the old backend had. */
export function contractFindings(before: BackendFacts, now: BackendFacts, merged: readonly string[] = []): Finding[] {
  const findings: Finding[] = [];
  const report = (rule: string, name: string, message: string, fix: string, where: string | null) => {
    if (!merged.includes(name)) findings.push(finding(rule, message, `${fix} ${MERGED(name)}`, where));
  };

  for (const [name, old] of Object.entries(before.functions)) {
    const current = now.functions[name];
    const label = `The ${old.visibility} ${old.kind} ${name}`;
    if (!current) {
      const elsewhere = Object.keys(now.functions).filter((item) => !(item in before.functions) && item.split(":")[1] === name.split(":")[1]);
      report("function-gone", `function ${name}`, `${label} is gone${elsewhere.length ? `; there is ${elsewhere.join(", ")} now` : ""}. ${old.visibility === "public" ? "Clients that are already out call it by that path." : "Scheduled calls that wait in a live database, operators and scripts name it by that path."}`, `Register it in ${file(name)}, and let it call the feature's handler.ts.`, file(name));
      continue;
    }
    const changed = [
      ...(current.kind === old.kind ? [] : [`it is a ${current.kind}`]),
      ...(current.visibility === old.visibility ? [] : [`it is ${current.visibility}`]),
      ...(text(current.args) === text(old.args) ? [] : [`its arguments were ${text(old.args)} and are ${text(current.args)}`]),
      ...(text(current.returns) === text(old.returns) ? [] : [`its returns validator was ${text(old.returns)} and is ${text(current.returns)}`]),
    ];
    if (changed.length) report("function-changed", `function ${name}`, `${label} is not what it was: ${changed.join("; ")}.`, "Give it back its builder and its validators. A validator that is missing or too wide is something to tell the person, not to correct here.", file(name));
  }
  for (const [name, item] of Object.entries(now.functions)) {
    if (name in before.functions || PRAXIS.functions.test(name)) continue;
    report("function-new", `function ${name}`, `There is a new ${item.visibility} ${item.kind}, ${name}. Moving code adds none${item.visibility === "public" ? ", and a function that is exported from two files can be called by two paths" : ""}.`, "Export it as a plain function from handler.ts, and register each function in the one file it was in.", file(name));
  }

  for (const route of before.routes) if (!now.routes.includes(route)) report("route-gone", `route ${route}`, `The HTTP route ${route} is gone.`, "Put it back in convex/http.ts.", "convex/http.ts");
  for (const route of now.routes) if (!before.routes.includes(route) && !PRAXIS.routes.includes(route)) report("route-new", `route ${route}`, `There is a new HTTP route, ${route}.`, "Take it out.", "convex/http.ts");

  const schema = (table: string, message: string) => report("schema-changed", `table ${table}`, message, "Put it back as it was: a live database has documents of that form, and queries that use these indexes.", "convex/schema.ts");
  for (const [table, old] of Object.entries(before.tables)) {
    const current = now.tables[table];
    if (!current) {
      schema(table, `The table ${table} is gone from the schema.`);
      continue;
    }
    const indexes = [...new Set([...Object.keys(old.indexes), ...Object.keys(current.indexes)])].filter((name) => text(old.indexes[name]) !== text(current.indexes[name]));
    const changed = [
      ...(text(old.document) === text(current.document) ? [] : [`its fields were ${text(old.document)} and are ${text(current.document)}`]),
      ...indexes.map((name) => `the index ${name} is ${!(name in current.indexes) ? "gone" : name in old.indexes ? "another one" : "new"}`),
    ];
    if (changed.length) schema(table, `The table ${table} is not what it was: ${changed.join("; ")}.`);
  }
  for (const table of Object.keys(now.tables)) if (!(table in before.tables) && !FOUNDATION_TABLES.includes(table)) schema(table, `There is a new table, ${table}.`);
  if (Boolean(before.unvalidated) !== Boolean(now.unvalidated)) findings.push(finding("schema-changed", `The schema ${now.unvalidated ? "no longer checks" : "now checks"} the documents (schemaValidation).`, "Put the option back as it was.", "convex/schema.ts"));

  for (const [name, old] of Object.entries(before.crons)) {
    if (text(now.crons[name]) !== text(old)) report("job-changed", `job ${name}`, `The scheduled job "${name}" was ${text(old)} and is ${now.crons[name] ? text(now.crons[name]) : "gone"}.`, "Put it back as it was.", "convex/crons.ts");
  }
  for (const [name, job] of Object.entries(now.crons)) if (!(name in before.crons) && !PRAXIS.crons.test(job.runs)) report("job-changed", `job ${name}`, `There is a new scheduled job, "${name}".`, "Take it out.", "convex/crons.ts");
  return findings;
}
