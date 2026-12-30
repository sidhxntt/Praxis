import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";
import { modules } from "../test.setup";

describe("admin/reports:totals", () => {
  it("counts the caller's own tools", async () => {
    const t = convexTest(schema, modules);
    await t.withIdentity({ subject: "ann" }).mutation(api.tools.add, { name: "Drill", dailyFee: 350 });
    expect(await t.withIdentity({ subject: "ann" }).query(api.admin.reports.totals, {})).toEqual({ tools: 1, loans: 0, earned: 0 });
    expect(await t.withIdentity({ subject: "ben" }).query(api.admin.reports.totals, {})).toEqual({ tools: 0, loans: 0, earned: 0 });
  });
});
