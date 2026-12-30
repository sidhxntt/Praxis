import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";
import { modules } from "../test.setup";

describe("tools:retire", () => {
  it("is for the owner alone, and takes the tool off the list", async () => {
    const t = convexTest(schema, modules);
    const id = await t.withIdentity({ subject: "ann" }).mutation(api.tools.add, { name: "Drill", dailyFee: 350 });
    await expect(t.withIdentity({ subject: "ben" }).mutation(api.tools.retire, { id })).rejects.toThrow("Only its owner can retire a tool.");
    await t.withIdentity({ subject: "ann" }).mutation(api.tools.retire, { id });
    expect(await t.query(api.tools.catalogue, {})).toEqual([]);
  });
});
