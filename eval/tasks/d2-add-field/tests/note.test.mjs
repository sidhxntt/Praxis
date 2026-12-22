import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp } from "../../_lib/client.mjs";

const base = { item: "desk", quantity: 2, priceCents: 1500 };

test("a note is accepted, stored and returned everywhere", async () => {
  const { token } = await signUp("note");
  const created = await api("/api/v1/orders", { method: "POST", token, body: { ...base, note: "leave at the back door" } });
  assert.equal(created.status, 201, created.text);
  assert.equal(created.body.note, "leave at the back door");

  const read = await api(`/api/v1/orders/${created.body.id}`, { token });
  assert.equal(read.status, 200, read.text);
  assert.equal(read.body.note, "leave at the back door");

  const list = await api("/api/v1/orders", { token });
  assert.equal(list.status, 200, list.text);
  const listed = list.body.items.find((order) => order.id === created.body.id);
  assert.ok(listed, "the order is in the list");
  assert.equal(listed.note, "leave at the back door");
});

test("an order without a note carries null", async () => {
  const { token } = await signUp("note-null");
  const created = await api("/api/v1/orders", { method: "POST", token, body: base });
  assert.equal(created.status, 201, created.text);
  assert.ok("note" in created.body, "the response carries the note field");
  assert.equal(created.body.note, null);
  const read = await api(`/api/v1/orders/${created.body.id}`, { token });
  assert.equal(read.body.note, null);
});

test("PATCH changes the note, alone or with the status", async () => {
  const { token } = await signUp("note-patch");
  const created = await api("/api/v1/orders", { method: "POST", token, body: base });
  const noted = await api(`/api/v1/orders/${created.body.id}`, { method: "PATCH", token, body: { note: "ring the bell" } });
  assert.equal(noted.status, 200, noted.text);
  assert.equal(noted.body.note, "ring the bell");
  assert.equal(noted.body.status, "pending", "the status is untouched");

  const both = await api(`/api/v1/orders/${created.body.id}`, { method: "PATCH", token, body: { status: "paid", note: "paid in cash" } });
  assert.equal(both.status, 200, both.text);
  assert.equal(both.body.status, "paid");
  assert.equal(both.body.note, "paid in cash");
});

test("an impossible note is refused and changes nothing", async () => {
  const { token } = await signUp("note-invalid");
  const created = await api("/api/v1/orders", { method: "POST", token, body: { ...base, note: "keep" } });
  for (const note of [42, { text: "x" }, "x".repeat(281)]) {
    const refusedCreate = await api("/api/v1/orders", { method: "POST", token, body: { ...base, note } });
    assert.equal(refusedCreate.status, 422, `create with ${JSON.stringify(note).slice(0, 40)}: ${refusedCreate.text.slice(0, 160)}`);
    const refusedPatch = await api(`/api/v1/orders/${created.body.id}`, { method: "PATCH", token, body: { note } });
    assert.equal(refusedPatch.status, 422, `patch with ${JSON.stringify(note).slice(0, 40)}: ${refusedPatch.text.slice(0, 160)}`);
  }
  const read = await api(`/api/v1/orders/${created.body.id}`, { token });
  assert.equal(read.body.note, "keep");
});

test("a note of exactly 280 characters is accepted", async () => {
  const { token } = await signUp("note-edge");
  const created = await api("/api/v1/orders", { method: "POST", token, body: { ...base, note: "n".repeat(280) } });
  assert.equal(created.status, 201, created.text);
  assert.equal(created.body.note.length, 280);
});
