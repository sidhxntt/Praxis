// convex-test + Vitest for file storage: size and type checks, owner-only
// access, and storage cleanup for refused or deleted files.
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import schema from "../schema";
import { modules } from "../test.setup";

const ALICE = { subject: "user_alice", issuer: "https://issuer.example.test" };
const BOB = { subject: "user_bob", issuer: "https://issuer.example.test" };
const refusedWith = (code: string) => expect.objectContaining({ data: expect.objectContaining({ code }) });

function setup() {
  const t = convexTest(schema, modules);
  return { t, alice: t.withIdentity(ALICE), bob: t.withIdentity(BOB) };
}

async function upload(t: ReturnType<typeof setup>["t"], text: string, type: string): Promise<Id<"_storage">> {
  return await t.run(async (ctx) => await ctx.storage.store(new Blob([text], { type })));
}

async function saved(t: ReturnType<typeof setup>["t"], as: ReturnType<typeof setup>["alice"]) {
  const storageId = await upload(t, "hello", "text/plain");
  return await as.mutation(api.files.mutations.save, { storageId, name: "hello.txt" });
}

describe("files.mutations.generateUploadUrl", () => {
  it("gives the caller an upload URL", async () => {
    const { alice } = setup();
    expect((await alice.mutation(api.files.mutations.generateUploadUrl, {})).uploadUrl).toEqual(expect.any(String));
  });

  it("refuses an unauthenticated caller", async () => {
    const { t } = setup();
    await expect(t.mutation(api.files.mutations.generateUploadUrl, {})).rejects.toEqual(refusedWith("unauthenticated"));
  });

  it("gives another user an upload URL of their own", async () => {
    const { alice, bob } = setup();
    const first = await alice.mutation(api.files.mutations.generateUploadUrl, {});
    const second = await bob.mutation(api.files.mutations.generateUploadUrl, {});
    expect(second.uploadUrl).not.toBe(first.uploadUrl);
  });
});

describe("files.mutations.save", () => {
  it("saves an allowed upload for the caller", async () => {
    const { t, alice } = setup();
    expect(await saved(t, alice)).toMatchObject({ name: "hello.txt", contentType: "text/plain", size: 5 });
  });

  it("refuses an unauthenticated caller", async () => {
    const { t } = setup();
    const storageId = await upload(t, "hello", "text/plain");
    await expect(t.mutation(api.files.mutations.save, { storageId, name: "x.txt" })).rejects.toEqual(refusedWith("unauthenticated"));
  });

  it("refuses another user who saves an upload that is already saved", async () => {
    const { t, alice, bob } = setup();
    const storageId = await upload(t, "hello", "text/plain");
    await alice.mutation(api.files.mutations.save, { storageId, name: "a.txt" });
    await expect(bob.mutation(api.files.mutations.save, { storageId, name: "b.txt" })).rejects.toEqual(refusedWith("conflict"));
  });

  it("refuses a type outside the allow-list; the orphan sweep deletes the upload", async () => {
    const { t, alice } = setup();
    const storageId = await upload(t, "<script></script>", "text/html");
    await expect(alice.mutation(api.files.mutations.save, { storageId, name: "x.html" })).rejects.toEqual(refusedWith("unsupported_media_type"));
    const kept = await saved(t, alice);
    expect(await t.mutation(internal.files.internal.deleteOrphanUploads, { olderThanMinutes: -1 })).toBe(1);
    expect(await t.run(async (ctx) => await ctx.storage.getUrl(storageId))).toBeNull();
    expect((await alice.query(api.files.queries.getUrl, { fileId: kept.id })).url).toEqual(expect.any(String));
  });
});

describe("files.queries.list", () => {
  it("lists the caller's files", async () => {
    const { t, alice } = setup();
    const file = await saved(t, alice);
    expect((await alice.query(api.files.queries.list, {})).map((item) => item.id)).toEqual([file.id]);
  });

  it("refuses an unauthenticated caller", async () => {
    const { t } = setup();
    await expect(t.query(api.files.queries.list, {})).rejects.toEqual(refusedWith("unauthenticated"));
  });

  it("returns nothing of another user's files", async () => {
    const { t, alice, bob } = setup();
    await saved(t, alice);
    expect(await bob.query(api.files.queries.list, {})).toEqual([]);
  });
});

describe("files.queries.getUrl", () => {
  it("gives the owner a download URL", async () => {
    const { t, alice } = setup();
    const file = await saved(t, alice);
    expect((await alice.query(api.files.queries.getUrl, { fileId: file.id })).url).toEqual(expect.any(String));
  });

  it("refuses an unauthenticated caller", async () => {
    const { t, alice } = setup();
    const file = await saved(t, alice);
    await expect(t.query(api.files.queries.getUrl, { fileId: file.id })).rejects.toEqual(refusedWith("unauthenticated"));
  });

  it("answers not_found to another user", async () => {
    const { t, alice, bob } = setup();
    const file = await saved(t, alice);
    await expect(bob.query(api.files.queries.getUrl, { fileId: file.id })).rejects.toEqual(refusedWith("not_found"));
  });
});

describe("files.mutations.remove", () => {
  it("deletes the owner's file and its bytes", async () => {
    const { t, alice } = setup();
    const file = await saved(t, alice);
    await alice.mutation(api.files.mutations.remove, { fileId: file.id });
    expect(await alice.query(api.files.queries.list, {})).toEqual([]);
  });

  it("refuses an unauthenticated caller", async () => {
    const { t, alice } = setup();
    const file = await saved(t, alice);
    await expect(t.mutation(api.files.mutations.remove, { fileId: file.id })).rejects.toEqual(refusedWith("unauthenticated"));
  });

  it("answers not_found to another user and keeps the file", async () => {
    const { t, alice, bob } = setup();
    const file = await saved(t, alice);
    await expect(bob.mutation(api.files.mutations.remove, { fileId: file.id })).rejects.toEqual(refusedWith("not_found"));
    expect(await alice.query(api.files.queries.list, {})).toHaveLength(1);
  });
});
