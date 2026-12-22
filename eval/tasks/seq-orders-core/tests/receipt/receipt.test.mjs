import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp } from "../../../_lib/client.mjs";

test("the receipt totals the order and stays private", async () => {
  const owner = await signUp("seq-receipt");
  const stranger = await signUp("seq-receipt-other");
  const created = await api("/api/v1/orders", { method: "POST", token: owner.token, body: { item: "lamp", quantity: 3, priceCents: 1250 } });
  assert.equal(created.status, 201, created.text);

  const receipt = await api(`/api/v1/orders/${created.body.id}/receipt`, { token: owner.token });
  assert.equal(receipt.status, 200, receipt.text);
  assert.equal(receipt.body.orderId, created.body.id);
  assert.equal(receipt.body.totalCents, 3750);
  assert.equal(receipt.body.currency, "EUR");

  const theirs = await api(`/api/v1/orders/${created.body.id}/receipt`, { token: stranger.token });
  assert.equal(theirs.status, 404, theirs.text);
  const anonymous = await api(`/api/v1/orders/${created.body.id}/receipt`);
  assert.equal(anonymous.status, 401, anonymous.text);
});
