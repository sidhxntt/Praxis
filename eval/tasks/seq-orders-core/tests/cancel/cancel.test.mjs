import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp } from "../../../_lib/client.mjs";

test("an order can be cancelled once", async () => {
  const { token } = await signUp("seq-cancel");
  const created = await api("/api/v1/orders", { method: "POST", token, body: { item: "desk", quantity: 1, priceCents: 100 } });
  assert.equal(created.status, 201, created.text);

  const cancelled = await api(`/api/v1/orders/${created.body.id}/cancel`, { method: "POST", token });
  assert.equal(cancelled.status, 200, cancelled.text);
  assert.equal(cancelled.body.status, "cancelled");

  const again = await api(`/api/v1/orders/${created.body.id}/cancel`, { method: "POST", token });
  assert.equal(again.status, 409, `cancelling twice: ${again.status} ${again.text.slice(0, 140)}`);
});

test("another user cannot cancel an order", async () => {
  const owner = await signUp("seq-cancel-owner");
  const stranger = await signUp("seq-cancel-other");
  const created = await api("/api/v1/orders", { method: "POST", token: owner.token, body: { item: "desk", quantity: 1, priceCents: 100 } });
  const theirs = await api(`/api/v1/orders/${created.body.id}/cancel`, { method: "POST", token: stranger.token });
  assert.equal(theirs.status, 404, theirs.text);
});
