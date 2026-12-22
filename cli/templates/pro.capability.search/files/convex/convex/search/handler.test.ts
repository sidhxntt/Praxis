// convex-test + Vitest for search: a caller finds their own notes by title,
// never another user's.
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";
import { modules } from "../test.setup";

const ALICE = { subject: "user_alice", issuer: "https://issuer.example.test" };
const BOB = { subject: "user_bob", issuer: "https://issuer.example.test" };
const refusedWith = (code: string) => expect.objectContaining({ data: expect.objectContaining({ code }) });

describe("search.queries.notes", () => {
  it("finds the caller's notes by a word of the title", async () => {
    const t = convexTest(schema, modules);
    const alice = t.withIdentity(ALICE);
    await alice.mutation(api.notes.mutations.create, { title: "Quarterly planning", body: "" });
    await alice.mutation(api.notes.mutations.create, { title: "Groceries", body: "" });
    const hits = await alice.query(api.search.queries.notes, { text: "quarterly" });
    expect(hits.map((hit) => hit.title)).toEqual(["Quarterly planning"]);
  });

  it("refuses an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);
    await expect(t.query(api.search.queries.notes, { text: "x" })).rejects.toEqual(refusedWith("unauthenticated"));
  });

  it("never returns another user's notes", async () => {
    const t = convexTest(schema, modules);
    await t.withIdentity(ALICE).mutation(api.notes.mutations.create, { title: "Quarterly planning", body: "" });
    expect(await t.withIdentity(BOB).query(api.search.queries.notes, { text: "quarterly" })).toEqual([]);
  });

  it("fails validation for an empty search", async () => {
    const t = convexTest(schema, modules);
    await expect(t.withIdentity(ALICE).query(api.search.queries.notes, { text: "  " })).rejects.toEqual(refusedWith("validation_failed"));
  });
});
