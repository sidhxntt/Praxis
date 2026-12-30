import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";
import { modules } from "../test.setup";

describe("memberNotes:set", () => {
  it("keeps one note for each member", async () => {
    const t = convexTest(schema, modules);
    for (const text of ["one", "two"]) await t.withIdentity({ subject: "ann" }).mutation(api.memberNotes.set, { text });
    expect(await t.withIdentity({ subject: "ann" }).query(api.memberNotes.get, {})).toBe("two");
    expect(await t.withIdentity({ subject: "ben" }).query(api.memberNotes.get, {})).toBe("");
  });
});
