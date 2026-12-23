// convex-test + Vitest for the seed: once, idempotent, and never without the gate.
import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { internal } from "../_generated/api";
import schema from "../schema";
import { modules } from "../test.setup";
import { SEED_NOTES, SEED_OWNER_ID } from "./handler";
import { run } from "./internal";

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("seed.internal.run", () => {
  it("writes the demo notes once; a second run creates nothing", async () => {
    vi.stubEnv("SEED_DATA_ENABLED", "true");
    const t = convexTest(schema, modules);
    expect(await t.mutation(internal.seed.internal.run, {})).toEqual({ created: SEED_NOTES.length });
    expect(await t.mutation(internal.seed.internal.run, {})).toEqual({ created: 0 });
    const notes = await t.run(async (ctx) => await ctx.db.query("notes").withIndex("by_owner", (q) => q.eq("ownerId", SEED_OWNER_ID)).take(10));
    expect(notes).toHaveLength(SEED_NOTES.length);
  });

  it("refuses when SEED_DATA_ENABLED is not true", async () => {
    const t = convexTest(schema, modules);
    await expect(t.mutation(internal.seed.internal.run, {})).rejects.toEqual(
      expect.objectContaining({ data: expect.objectContaining({ code: "forbidden" }) }),
    );
  });

  it("is internal: no client can call it", () => {
    expect((run as unknown as { isInternal?: boolean }).isInternal).toBe(true);
    expect((run as unknown as { isPublic?: boolean }).isPublic).toBeUndefined();
  });
});
