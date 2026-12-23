// convex-test + Vitest for background jobs: a queued job runs once the
// mutation commits, its row records the outcome, and only its owner sees it.
import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api, internal } from "../_generated/api";
import schema from "../schema";
import { modules } from "../test.setup";
import { run } from "./internal";

const ALICE = { subject: "user_alice", issuer: "https://issuer.example.test" };
const BOB = { subject: "user_bob", issuer: "https://issuer.example.test" };
const refusedWith = (code: string) => expect.objectContaining({ data: expect.objectContaining({ code }) });

afterEach(() => {
  vi.useRealTimers();
});

describe("jobs.mutations.enqueue", () => {
  it("queues the job, and the scheduler runs it after the mutation commits", async () => {
    vi.useFakeTimers();
    const t = convexTest(schema, modules);
    const queued = await t.withIdentity(ALICE).mutation(api.jobs.mutations.enqueue, { kind: "example", input: " Hello " });
    expect(queued).toMatchObject({ kind: "example", status: "queued", attempts: 0 });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect(await t.withIdentity(ALICE).query(api.jobs.queries.get, { jobId: queued.id })).toMatchObject({
      status: "succeeded",
      attempts: 1,
      result: "processed:hello",
    });
  });

  it("refuses an unauthenticated caller and queues nothing", async () => {
    const t = convexTest(schema, modules);
    await expect(t.mutation(api.jobs.mutations.enqueue, { kind: "example", input: "x" })).rejects.toEqual(refusedWith("unauthenticated"));
    expect(await t.run(async (ctx) => await ctx.db.query("jobRuns").take(1))).toEqual([]);
  });

  it("keeps another user's job away from the caller", async () => {
    const t = convexTest(schema, modules);
    const queued = await t.withIdentity(ALICE).mutation(api.jobs.mutations.enqueue, { kind: "example", input: "x" });
    await expect(t.withIdentity(BOB).query(api.jobs.queries.get, { jobId: queued.id })).rejects.toEqual(refusedWith("not_found"));
  });

  it("fails validation for an oversized input", async () => {
    const t = convexTest(schema, modules);
    await expect(
      t.withIdentity(ALICE).mutation(api.jobs.mutations.enqueue, { kind: "example", input: "x".repeat(10_001) }),
    ).rejects.toEqual(refusedWith("validation_failed"));
  });
});

describe("jobs.queries.get", () => {
  it("returns the owner's job", async () => {
    const t = convexTest(schema, modules);
    const queued = await t.withIdentity(ALICE).mutation(api.jobs.mutations.enqueue, { kind: "example", input: "x" });
    expect(await t.withIdentity(ALICE).query(api.jobs.queries.get, { jobId: queued.id })).toMatchObject({ id: queued.id });
  });

  it("refuses an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);
    const queued = await t.withIdentity(ALICE).mutation(api.jobs.mutations.enqueue, { kind: "example", input: "x" });
    await expect(t.query(api.jobs.queries.get, { jobId: queued.id })).rejects.toEqual(refusedWith("unauthenticated"));
  });

  it("answers not_found to another user", async () => {
    const t = convexTest(schema, modules);
    const queued = await t.withIdentity(ALICE).mutation(api.jobs.mutations.enqueue, { kind: "example", input: "x" });
    await expect(t.withIdentity(BOB).query(api.jobs.queries.get, { jobId: queued.id })).rejects.toEqual(refusedWith("not_found"));
  });
});

describe("jobs.internal.run", () => {
  it("runs a job once: a rerun leaves the finished row alone", async () => {
    const t = convexTest(schema, modules);
    const queued = await t.withIdentity(ALICE).mutation(api.jobs.mutations.enqueue, { kind: "example", input: "x" });
    expect(await t.mutation(internal.jobs.internal.run, { jobId: queued.id })).toEqual({ status: "succeeded" });
    expect(await t.mutation(internal.jobs.internal.run, { jobId: queued.id })).toEqual({ status: "succeeded" });
    expect((await t.withIdentity(ALICE).query(api.jobs.queries.get, { jobId: queued.id })).attempts).toBe(1);
  });

  it("is internal: no client can call it", () => {
    expect((run as unknown as { isInternal?: boolean }).isInternal).toBe(true);
    expect((run as unknown as { isPublic?: boolean }).isPublic).toBeUndefined();
  });

  it("deletes finished jobs past their retention", async () => {
    const t = convexTest(schema, modules);
    await t.run(async (ctx) => {
      await ctx.db.insert("jobRuns", { ownerId: "o", kind: "example", input: "", status: "succeeded", attempts: 1, updatedAt: 0 });
      await ctx.db.insert("jobRuns", { ownerId: "o", kind: "example", input: "", status: "queued", attempts: 0, updatedAt: 0 });
    });
    expect(await t.mutation(internal.jobs.internal.deleteFinished, {})).toBe(1);
  });
});
