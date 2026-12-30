import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";
import { modules } from "../test.setup";
import { feeFor } from "./handler";

const shed = () => convexTest(schema, modules);
const as = (t: ReturnType<typeof shed>, subject: string) => t.withIdentity({ subject });

describe("loans", () => {
  it("cost less from a week on", () => {
    expect([feeFor(6, 100), feeFor(7, 100)]).toEqual([600, 630]);
  });

  it("are for one member at a time", async () => {
    const t = shed();
    const toolId = await as(t, "ann").mutation(api.tools.add, { name: "Drill", dailyFee: 350 });
    expect((await as(t, "ben").mutation(api.loans.borrow, { toolId, days: 7 })).fee).toBe(2205);
    await expect(as(t, "cat").mutation(api.loans.borrow, { toolId, days: 1 })).rejects.toThrow("Somebody has it already.");
  });
});
