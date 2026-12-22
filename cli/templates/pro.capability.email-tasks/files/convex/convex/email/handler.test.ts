// convex-test + Vitest for email: the row records the intent, delivery runs
// in an internal action with fetch stubbed, and only the sender sees the row.
import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";
import { modules } from "../test.setup";
import { deliver } from "./internal";

const ALICE = { subject: "user_alice", issuer: "https://issuer.example.test" };
const BOB = { subject: "user_bob", issuer: "https://issuer.example.test" };
const MESSAGE = { to: "friend@example.test", subject: "Hello", text: "A short message." };
const refusedWith = (code: string) => expect.objectContaining({ data: expect.objectContaining({ code }) });

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("email.mutations.send", () => {
  it("with the gate off, records the message as skipped and sends nothing", async () => {
    vi.useFakeTimers();
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const t = convexTest(schema, modules);
    const queued = await t.withIdentity(ALICE).mutation(api.email.mutations.send, MESSAGE);
    expect(queued).toMatchObject({ status: "queued", to: "friend@example.test" });
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await t.withIdentity(ALICE).query(api.email.queries.get, { messageId: queued.id })).status).toBe("skipped");
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("with the gate on, calls the provider and records its message id", async () => {
    vi.useFakeTimers();
    vi.stubEnv("EMAIL_ENABLED", "true");
    vi.stubEnv("EMAIL_PROVIDER_URL", "https://email-provider.example.test/emails");
    vi.stubEnv("EMAIL_PROVIDER_KEY", "test-only-email-key");
    vi.stubEnv("EMAIL_FROM", "noreply@example.test");
    const fetchSpy = vi.fn(async () => new Response(JSON.stringify({ id: "provider-message-1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    const t = convexTest(schema, modules);
    const queued = await t.withIdentity(ALICE).mutation(api.email.mutations.send, MESSAGE);
    await t.finishAllScheduledFunctions(vi.runAllTimers);
    expect((await t.withIdentity(ALICE).query(api.email.queries.get, { messageId: queued.id })).status).toBe("sent");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const stored = await t.run(async (ctx) => await ctx.db.get("emailMessages", queued.id));
    expect(stored).toMatchObject({ providerMessageId: "provider-message-1", text: "" });
  });

  it("refuses an unauthenticated caller and records nothing", async () => {
    const t = convexTest(schema, modules);
    await expect(t.mutation(api.email.mutations.send, MESSAGE)).rejects.toEqual(refusedWith("unauthenticated"));
    expect(await t.run(async (ctx) => await ctx.db.query("emailMessages").take(1))).toEqual([]);
  });

  it("keeps the message away from another user", async () => {
    const t = convexTest(schema, modules);
    const queued = await t.withIdentity(ALICE).mutation(api.email.mutations.send, MESSAGE);
    await expect(t.withIdentity(BOB).query(api.email.queries.get, { messageId: queued.id })).rejects.toEqual(refusedWith("not_found"));
  });

  it("fails validation with field details", async () => {
    const t = convexTest(schema, modules);
    await expect(t.withIdentity(ALICE).mutation(api.email.mutations.send, { to: "nobody", subject: " ", text: "" })).rejects.toEqual(
      expect.objectContaining({ data: expect.objectContaining({ code: "validation_failed", details: { to: ["Use an email address."], subject: ["Enter a subject."] } }) }),
    );
  });
});

describe("email.queries.get", () => {
  it("returns the sender's message without its body", async () => {
    const t = convexTest(schema, modules);
    const queued = await t.withIdentity(ALICE).mutation(api.email.mutations.send, MESSAGE);
    const found = await t.withIdentity(ALICE).query(api.email.queries.get, { messageId: queued.id });
    expect(found).toMatchObject({ id: queued.id, subject: "Hello" });
    expect(found).not.toHaveProperty("text");
  });

  it("refuses an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);
    const queued = await t.withIdentity(ALICE).mutation(api.email.mutations.send, MESSAGE);
    await expect(t.query(api.email.queries.get, { messageId: queued.id })).rejects.toEqual(refusedWith("unauthenticated"));
  });

  it("answers not_found to another user", async () => {
    const t = convexTest(schema, modules);
    const queued = await t.withIdentity(ALICE).mutation(api.email.mutations.send, MESSAGE);
    await expect(t.withIdentity(BOB).query(api.email.queries.get, { messageId: queued.id })).rejects.toEqual(refusedWith("not_found"));
  });
});

describe("email.internal.deliver", () => {
  it("is internal: no client can call it", () => {
    expect((deliver as unknown as { isInternal?: boolean }).isInternal).toBe(true);
    expect((deliver as unknown as { isPublic?: boolean }).isPublic).toBeUndefined();
  });
});
