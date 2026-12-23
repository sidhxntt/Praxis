// convex-test + Vitest for scheduled work: crons.ts registers the heartbeat,
// a run is recorded, and only the newest runs are kept.
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { internal } from "../_generated/api";
import crons from "../crons";
import schema from "../schema";
import { modules } from "../test.setup";
import { heartbeat, lastRun } from "./internal";

describe("schedule.internal.heartbeat", () => {
  it("is registered in crons.ts", () => {
    const jobs = (crons as unknown as { crons: Record<string, { name: string }> }).crons;
    expect(Object.keys(jobs)).toContain("schedule.heartbeat");
  });

  it("records a run that lastRun reports", async () => {
    const t = convexTest(schema, modules);
    expect(await t.query(internal.schedule.internal.lastRun, { name: "schedule.heartbeat" })).toBeNull();
    const { ranAt } = await t.mutation(internal.schedule.internal.heartbeat, {});
    expect(await t.query(internal.schedule.internal.lastRun, { name: "schedule.heartbeat" })).toEqual({ name: "schedule.heartbeat", ranAt });
  });

  it("keeps only the newest runs", async () => {
    const t = convexTest(schema, modules);
    for (let index = 0; index < 30; index += 1) await t.mutation(internal.schedule.internal.heartbeat, {});
    const count = await t.run(async (ctx) => (await ctx.db.query("cronRuns").take(100)).length);
    expect(count).toBeLessThanOrEqual(24);
  });

  it("is internal: no client can call it", () => {
    for (const fn of [heartbeat, lastRun]) {
      expect((fn as unknown as { isInternal?: boolean }).isInternal).toBe(true);
      expect((fn as unknown as { isPublic?: boolean }).isPublic).toBeUndefined();
    }
  });
});
