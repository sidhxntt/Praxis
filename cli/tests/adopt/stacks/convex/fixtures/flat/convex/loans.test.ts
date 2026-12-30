import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api } from "./_generated/api";
import { feeFor } from "./loans";
import schema from "./schema";

const modules = import.meta.glob("./**/*.*s");
const shed = () => convexTest(schema, modules);
const as = (t: ReturnType<typeof shed>, subject: string) => t.withIdentity({ subject });

test("a week costs less", () => {
  expect([feeFor(6, 100), feeFor(7, 100)]).toEqual([600, 630]);
});

test("a tool is lent to one member at a time", async () => {
  const t = shed();
  const toolId = await as(t, "ann").mutation(api.tools.add, { name: "Drill", dailyFee: 350 });
  expect((await as(t, "ben").mutation(api.loans.borrow, { toolId, days: 7 })).fee).toBe(2205);
  await expect(as(t, "cat").mutation(api.loans.borrow, { toolId, days: 1 })).rejects.toThrow("Somebody has it already.");
});
