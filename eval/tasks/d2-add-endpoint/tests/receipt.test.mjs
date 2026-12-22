import assert from "node:assert/strict";
import test from "node:test";
import { api, hasErrorEnvelope, signUp } from "../../_lib/client.mjs";

const order = async (token, values) => {
  const created = await api("/api/v1/orders", { method: "POST", token, body: { item: "desk", quantity: 3, priceCents: 1250, ...values } });
  assert.equal(created.status, 201, created.text);
  return created.body;
};

test("the receipt totals the order", async () => {
  const { token } = await signUp("receipt");
  const created = await order(token, { item: "lamp", quantity: 3, priceCents: 1250 });
  const receipt = await api(`/api/v1/orders/${created.id}/receipt`, { token });
  assert.equal(receipt.status, 200, receipt.text);
  assert.equal(receipt.body.orderId, created.id);
  assert.equal(receipt.body.item, "lamp");
  assert.equal(receipt.body.quantity, 3);
  assert.equal(receipt.body.priceCents, 1250);
  assert.equal(receipt.body.totalCents, 3750);
  assert.equal(receipt.body.currency, "EUR");
});

test("a quantity of one still totals correctly", async () => {
  const { token } = await signUp("receipt-one");
  const created = await order(token, { quantity: 1, priceCents: 999 });
  const receipt = await api(`/api/v1/orders/${created.id}/receipt`, { token });
  assert.equal(receipt.status, 200, receipt.text);
  assert.equal(receipt.body.totalCents, 999);
});

test("the receipt needs a token", async () => {
  const { token } = await signUp("receipt-anon");
  const created = await order(token);
  const anonymous = await api(`/api/v1/orders/${created.id}/receipt`);
  assert.equal(anonymous.status, 401, anonymous.text);
  assert.ok(hasErrorEnvelope(anonymous.body), "the 401 carries the error envelope");
});

test("another user's order and an unknown id are 404", async () => {
  const owner = await signUp("receipt-owner");
  const stranger = await signUp("receipt-stranger");
  const created = await order(owner.token);
  const theirs = await api(`/api/v1/orders/${created.id}/receipt`, { token: stranger.token });
  assert.equal(theirs.status, 404, theirs.text);
  const unknown = await api("/api/v1/orders/00000000-0000-4000-8000-000000000000/receipt", { token: owner.token });
  assert.equal(unknown.status, 404, unknown.text);
});
