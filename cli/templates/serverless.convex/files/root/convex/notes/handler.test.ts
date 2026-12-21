// convex-test + Vitest for every public function of the notes feature:
// success, unauthenticated refused, other user refused, validation failure.
// Provider calls are stubbed through fetch.
import { convexTest } from "convex-test";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import schema from "../schema";
import { modules } from "../test.setup";

const ALICE = { subject: "user_alice", issuer: "https://issuer.example.test" };
const BOB = { subject: "user_bob", issuer: "https://issuer.example.test" };
const WEBHOOK_SECRET = process.env.WEBHOOK_SECRET ?? "";

function setup() {
  const t = convexTest(schema, modules);
  return { t, alice: t.withIdentity(ALICE), bob: t.withIdentity(BOB) };
}

async function createNote(as: ReturnType<typeof setup>["alice"], title = "First note") {
  return await as.mutation(api.notes.mutations.create, { title, body: "Body text" });
}

const refusedWith = (code: string) => expect.objectContaining({ data: expect.objectContaining({ code }) });

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("notes.queries.list", () => {
  it("lists only the caller's notes, newest first", async () => {
    const { alice, bob } = setup();
    await createNote(alice, "Older");
    await createNote(alice, "Newer");
    await createNote(bob, "Bob's");
    const page = await alice.query(api.notes.queries.list, { paginationOpts: { numItems: 10, cursor: null } });
    expect(page.page.map((note) => note.title)).toEqual(["Newer", "Older"]);
    expect(page.isDone).toBe(true);
  });

  it("refuses an unauthenticated caller", async () => {
    const { t } = setup();
    await expect(
      t.query(api.notes.queries.list, { paginationOpts: { numItems: 10, cursor: null } }),
    ).rejects.toEqual(refusedWith("unauthenticated"));
  });

  it("returns nothing of another user's notes", async () => {
    const { alice, bob } = setup();
    await createNote(alice);
    const page = await bob.query(api.notes.queries.list, { paginationOpts: { numItems: 10, cursor: null } });
    expect(page.page).toEqual([]);
  });

  it("rejects arguments that fail the validator", async () => {
    const { alice } = setup();
    await expect(
      alice.query(api.notes.queries.list, { paginationOpts: { numItems: "ten", cursor: null } } as never),
    ).rejects.toThrow(/[Vv]alidator/);
  });
});

describe("notes.queries.get", () => {
  it("returns the owner's note without the owner id", async () => {
    const { alice } = setup();
    const created = await createNote(alice);
    const note = await alice.query(api.notes.queries.get, { noteId: created.id });
    expect(note).toMatchObject({ id: created.id, title: "First note", review: "none" });
    expect(note).not.toHaveProperty("ownerId");
  });

  it("refuses an unauthenticated caller", async () => {
    const { t, alice } = setup();
    const created = await createNote(alice);
    await expect(t.query(api.notes.queries.get, { noteId: created.id })).rejects.toEqual(
      refusedWith("unauthenticated"),
    );
  });

  it("answers not_found to another user", async () => {
    const { alice, bob } = setup();
    const created = await createNote(alice);
    await expect(bob.query(api.notes.queries.get, { noteId: created.id })).rejects.toEqual(
      refusedWith("not_found"),
    );
  });

  it("rejects an id from another table", async () => {
    const { alice } = setup();
    await expect(
      alice.query(api.notes.queries.get, { noteId: "not-an-id" as Id<"notes"> }),
    ).rejects.toThrow();
  });
});

describe("notes.mutations.create", () => {
  it("creates a note owned by the caller", async () => {
    const { t, alice } = setup();
    const note = await createNote(alice, "  Trimmed  ");
    expect(note).toMatchObject({ title: "Trimmed", body: "Body text", review: "none" });
    const stored = await t.run(async (ctx) => await ctx.db.get("notes", note.id));
    expect(stored?.ownerId).toContain(ALICE.subject);
  });

  it("refuses an unauthenticated caller and writes nothing", async () => {
    const { t } = setup();
    await expect(t.mutation(api.notes.mutations.create, { title: "x", body: "y" })).rejects.toEqual(
      refusedWith("unauthenticated"),
    );
    expect(await t.run(async (ctx) => await ctx.db.query("notes").take(1))).toEqual([]);
  });

  it("fails validation with field details", async () => {
    const { alice } = setup();
    await expect(alice.mutation(api.notes.mutations.create, { title: "   ", body: "y" })).rejects.toEqual(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 422,
          code: "validation_failed",
          details: { title: ["Enter a title."] },
        }),
      }),
    );
  });

  it("replays an idempotent create and refuses the key for a different request", async () => {
    const { t, alice } = setup();
    const key = "create-note-key-0001";
    const first = await alice.mutation(api.notes.mutations.create, { title: "Once", body: "b", idempotencyKey: key });
    const replay = await alice.mutation(api.notes.mutations.create, { title: "Once", body: "b", idempotencyKey: key });
    expect(replay).toEqual(first);
    expect(await t.run(async (ctx) => (await ctx.db.query("notes").take(10)).length)).toBe(1);
    await expect(
      alice.mutation(api.notes.mutations.create, { title: "Other", body: "b", idempotencyKey: key }),
    ).rejects.toEqual(refusedWith("idempotency_conflict"));
  });

  it("keeps one user's idempotency keys away from another user", async () => {
    const { alice, bob } = setup();
    const key = "shared-key-value-0001";
    const fromAlice = await alice.mutation(api.notes.mutations.create, { title: "A", body: "b", idempotencyKey: key });
    const fromBob = await bob.mutation(api.notes.mutations.create, { title: "A", body: "b", idempotencyKey: key });
    expect(fromBob.id).not.toEqual(fromAlice.id);
  });
});

describe("notes.mutations.update", () => {
  it("updates the owner's note", async () => {
    const { alice } = setup();
    const created = await createNote(alice);
    const updated = await alice.mutation(api.notes.mutations.update, { noteId: created.id, body: "New body" });
    expect(updated).toMatchObject({ title: "First note", body: "New body" });
  });

  it("refuses an unauthenticated caller", async () => {
    const { t, alice } = setup();
    const created = await createNote(alice);
    await expect(t.mutation(api.notes.mutations.update, { noteId: created.id, body: "x" })).rejects.toEqual(
      refusedWith("unauthenticated"),
    );
  });

  it("answers not_found to another user and changes nothing", async () => {
    const { alice, bob } = setup();
    const created = await createNote(alice);
    await expect(bob.mutation(api.notes.mutations.update, { noteId: created.id, body: "x" })).rejects.toEqual(
      refusedWith("not_found"),
    );
    expect((await alice.query(api.notes.queries.get, { noteId: created.id })).body).toBe("Body text");
  });

  it("fails validation with field details", async () => {
    const { alice } = setup();
    const created = await createNote(alice);
    await expect(
      alice.mutation(api.notes.mutations.update, { noteId: created.id, title: "x".repeat(201) }),
    ).rejects.toEqual(refusedWith("validation_failed"));
  });
});

describe("notes.mutations.remove", () => {
  it("deletes the owner's note", async () => {
    const { alice } = setup();
    const created = await createNote(alice);
    await alice.mutation(api.notes.mutations.remove, { noteId: created.id });
    await expect(alice.query(api.notes.queries.get, { noteId: created.id })).rejects.toEqual(
      refusedWith("not_found"),
    );
  });

  it("refuses an unauthenticated caller", async () => {
    const { t, alice } = setup();
    const created = await createNote(alice);
    await expect(t.mutation(api.notes.mutations.remove, { noteId: created.id })).rejects.toEqual(
      refusedWith("unauthenticated"),
    );
  });

  it("answers not_found to another user and keeps the note", async () => {
    const { alice, bob } = setup();
    const created = await createNote(alice);
    await expect(bob.mutation(api.notes.mutations.remove, { noteId: created.id })).rejects.toEqual(
      refusedWith("not_found"),
    );
    expect(await alice.query(api.notes.queries.get, { noteId: created.id })).toMatchObject({ id: created.id });
  });

  it("rejects arguments that fail the validator", async () => {
    const { alice } = setup();
    await expect(alice.mutation(api.notes.mutations.remove, {} as never)).rejects.toThrow();
  });
});

describe("notes.actions.requestReview", () => {
  it("with the provider gate off, marks the note requested and sends nothing", async () => {
    const { alice } = setup();
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const created = await createNote(alice);
    expect(await alice.action(api.notes.actions.requestReview, { noteId: created.id })).toEqual({ sent: false });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect((await alice.query(api.notes.queries.get, { noteId: created.id })).review).toBe("requested");
  });

  it("with the gate on, calls the provider and the status webhook updates the same note", async () => {
    const { t, alice } = setup();
    vi.stubEnv("REVIEW_PROVIDER_ENABLED", "true");
    vi.stubEnv("REVIEW_PROVIDER_URL", "https://review-provider.example.test/requests");
    vi.stubEnv("REVIEW_PROVIDER_KEY", "test-only-provider-key");
    const fetchSpy = vi.fn(async () => Response.json({ requestId: "provider-request-0001" }));
    vi.stubGlobal("fetch", fetchSpy);
    const created = await createNote(alice);

    expect(await alice.action(api.notes.actions.requestReview, { noteId: created.id })).toEqual({ sent: true });
    expect(fetchSpy).toHaveBeenCalledTimes(1);

    const response = await t.fetch("/webhooks/review", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-Webhook-Secret": WEBHOOK_SECRET },
      body: JSON.stringify({ eventId: "evt_review_000000001", providerRequestId: "provider-request-0001", verdict: "approved" }),
    });
    expect(response.status).toBe(200);
    expect((await alice.query(api.notes.queries.get, { noteId: created.id })).review).toBe("approved");
  });

  it("retries a failing provider a bounded number of times, then answers service_unavailable", async () => {
    const { alice } = setup();
    vi.stubEnv("REVIEW_PROVIDER_ENABLED", "true");
    vi.stubEnv("REVIEW_PROVIDER_URL", "https://review-provider.example.test/requests");
    vi.stubEnv("REVIEW_PROVIDER_KEY", "test-only-provider-key");
    const fetchSpy = vi.fn(async () => new Response("unavailable", { status: 503 }));
    vi.stubGlobal("fetch", fetchSpy);
    const created = await createNote(alice);
    await expect(alice.action(api.notes.actions.requestReview, { noteId: created.id })).rejects.toEqual(
      refusedWith("service_unavailable"),
    );
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect((await alice.query(api.notes.queries.get, { noteId: created.id })).review).toBe("none");
  });

  it("refuses an unauthenticated caller", async () => {
    const { t, alice } = setup();
    const created = await createNote(alice);
    await expect(t.action(api.notes.actions.requestReview, { noteId: created.id })).rejects.toEqual(
      refusedWith("unauthenticated"),
    );
  });

  it("answers not_found to another user and changes nothing", async () => {
    const { alice, bob } = setup();
    const created = await createNote(alice);
    await expect(bob.action(api.notes.actions.requestReview, { noteId: created.id })).rejects.toEqual(
      refusedWith("not_found"),
    );
    expect((await alice.query(api.notes.queries.get, { noteId: created.id })).review).toBe("none");
  });

  it("rejects arguments that fail the validator", async () => {
    const { alice } = setup();
    await expect(alice.action(api.notes.actions.requestReview, { noteId: 42 } as never)).rejects.toThrow();
  });
});
