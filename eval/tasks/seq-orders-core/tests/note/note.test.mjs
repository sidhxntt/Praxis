import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp } from "../../../_lib/client.mjs";

const base = { item: "desk", quantity: 2, priceCents: 1500 };

test("a note is stored, returned and changeable", async () => {
  const { token } = await signUp("seq-note");
  const created = await api("/api/v1/orders", { method: "POST", token, body: { ...base, note: "back door" } });
  assert.equal(created.status, 201, created.text);
  assert.equal(created.body.note, "back door");

  const read = await api(`/api/v1/orders/${created.body.id}`, { token });
  assert.equal(read.body.note, "back door");

  const changed = await api(`/api/v1/orders/${created.body.id}`, { method: "PATCH", token, body: { note: "ring the bell" } });
  assert.equal(changed.status, 200, changed.text);
  assert.equal(changed.body.note, "ring the bell");
  assert.equal(changed.body.status, "pending");
});

test("an order without a note carries null, and a bad note is 422", async () => {
  const { token } = await signUp("seq-note-null");
  const created = await api("/api/v1/orders", { method: "POST", token, body: base });
  assert.equal(created.status, 201, created.text);
  assert.equal(created.body.note, null);

  for (const note of [42, "x".repeat(281)]) {
    const refused = await api("/api/v1/orders", { method: "POST", token, body: { ...base, note } });
    assert.equal(refused.status, 422, `${JSON.stringify(note).slice(0, 30)}: ${refused.status} ${refused.text.slice(0, 140)}`);
  }
});
