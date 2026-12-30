import { describe, expect, it } from "vitest";
import { BackendFacts, contractFindings, listFindings, uncheckedFunctions } from "../../../../src/adopt/stacks/convex/contract";

/* What a local backend says the project offers and keeps, before and after. e2e.test.ts asks a real one. */

const object = (value: Record<string, unknown>) => ({ type: "object", value });
const string = { fieldType: { type: "string" }, optional: false };
const FACTS: BackendFacts = {
  functions: {
    "tools:add": { kind: "mutation", visibility: "public", args: object({ name: string }), returns: null },
    "tools:list": { kind: "query", visibility: "public", args: { type: "any" }, returns: null },
    "loans:markLate": { kind: "mutation", visibility: "internal", args: object({}), returns: null },
  },
  routes: ["POST /hooks/box"],
  tables: { tools: { document: object({ name: string }), indexes: { by_name: { kind: "indexes", fields: ["name", "_creationTime"] } } } },
  crons: { "mark late loans": { schedule: { type: "daily", hourUTC: "3" }, runs: "loans:markLate", args: [{}] } },
};
type Mutable = { -readonly [Key in keyof BackendFacts]: any };
const changed = (change: (facts: Mutable) => void): BackendFacts => {
  const facts = JSON.parse(JSON.stringify(FACTS)) as Mutable;
  change(facts);
  return facts;
};
const found = (change: (facts: Mutable) => void, merged?: string[]) => contractFindings(FACTS, changed(change), merged).map((item) => `${item.rule.slice("adopt/".length)} ${item.file}`);

describe("what the backend offers", () => {
  it("is the same when only the order of keys, and what Praxis adds, differ", () => {
    expect(contractFindings(FACTS, changed((facts) => {
      facts.tables.tools.indexes.by_name = { fields: ["name", "_creationTime"], kind: "indexes" };
      Object.assign(facts.tables, { rateLimits: { document: {}, indexes: {} }, idempotencyKeys: { document: {}, indexes: {} } });
      facts.functions["_shared/rateLimit:takeRateLimit"] = { kind: "mutation", visibility: "internal", args: object({}), returns: null };
      facts.crons["delete expired idempotency keys"] = { schedule: {}, runs: "_shared/idempotency:deleteExpired", args: [{}] };
      facts.routes.push("GET /health");
    }))).toEqual([]);
  });

  it.each<[string, string, (facts: Mutable) => void]>([
    ["a public function that moved", "function-gone convex/tools.ts", (facts) => { facts.functions["tools/mutations:add"] = facts.functions["tools:add"]; delete facts.functions["tools:add"]; }],
    ["an internal function that moved", "function-gone convex/loans.ts", (facts) => { delete facts.functions["loans:markLate"]; }],
    ["a function that is served by two paths", "function-new convex/tools/queries.ts", (facts) => { facts.functions["tools/queries:list"] = facts.functions["tools:list"]; }],
    ["an internal function that clients can call", "function-changed convex/loans.ts", (facts) => { facts.functions["loans:markLate"].visibility = "public"; }],
    ["a validator that was added", "function-changed convex/tools.ts", (facts) => { facts.functions["tools:list"].args = object({}); }],
    ["a result that is checked now", "function-changed convex/tools.ts", (facts) => { facts.functions["tools:add"].returns = { type: "id" }; }],
    ["a route that is gone", "route-gone convex/http.ts", (facts) => { facts.routes = []; }],
    ["a route that is new", "route-new convex/http.ts", (facts) => { facts.routes.push("GET /hooks/box"); }],
    ["a table that is gone", "schema-changed convex/schema.ts", (facts) => { facts.tables = {}; }],
    ["a table that is new", "schema-changed convex/schema.ts", (facts) => { facts.tables.audit = facts.tables.tools; }],
    ["a field that is optional now", "schema-changed convex/schema.ts", (facts) => { facts.tables.tools.document.value.name.optional = true; }],
    ["an index with other fields", "schema-changed convex/schema.ts", (facts) => { facts.tables.tools.indexes.by_name.fields.unshift("ownerId"); }],
    ["an index that is new", "schema-changed convex/schema.ts", (facts) => { facts.tables.tools.indexes.by_owner = {}; }],
    ["documents that are not checked", "schema-changed convex/schema.ts", (facts) => { facts.unvalidated = true; }],
    ["a job at another hour", "job-changed convex/crons.ts", (facts) => { facts.crons["mark late loans"].schedule.hourUTC = "4"; }],
    ["a job that is gone", "job-changed convex/crons.ts", (facts) => { facts.crons = {}; }],
    ["a job that is new", "job-changed convex/crons.ts", (facts) => { facts.crons.other = facts.crons["mark late loans"]; }],
  ])("changes with %s", (_name, finding, change) => {
    const all = found(change);
    expect(all).toContain(finding);
    // A function that moved is gone and new.
    expect(all.length).toBeLessThanOrEqual(2);
  });

  it("says where a function went, and takes what a merge brought", () => {
    const move = (facts: Mutable) => { facts.functions["tools/mutations:add"] = facts.functions["tools:add"]; delete facts.functions["tools:add"]; };
    expect(contractFindings(FACTS, changed(move))[0]).toMatchObject({ message: expect.stringMatching(/there is tools\/mutations:add now\. Clients that are already out/), fix: expect.stringMatching(/handler\.ts\. If it came with a merge .*"function tools:add"/) });
    expect(found((facts) => { facts.tables.audit = facts.tables.tools; facts.functions["tools:rename"] = facts.functions["tools:add"]; }, ["table audit", "function tools:rename"])).toEqual([]);
  });
});

describe("the lists of stage 1", () => {
  it("are compared with the backend, both ways", () => {
    expect(listFindings(FACTS, { functions: [{ path: "tools:add" }, { path: "tools:list" }], routes: [{ method: "POST", path: "/hooks/box" }] })).toEqual([]);
    const findings = listFindings(FACTS, { functions: [{ path: "tools:add" }, { path: "loans:markLate" }], routes: [] });
    expect(findings.map((item) => item.message)).toEqual([
      "The backend has public functions that are not in the list: tools:list.",
      "The list has public functions the backend does not: loans:markLate.",
      "The backend has HTTP routes that are not in the list: POST /hooks/box.",
    ]);
    expect(findings[2].fix).toContain('{"method":"POST","path":"/hooks/box"}');
  });

  it("name the functions that take anything", () => {
    expect(uncheckedFunctions(FACTS)).toEqual(["tools:list"]);
  });
});
