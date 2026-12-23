import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp } from "../../../_lib/client.mjs";

test("the totals endpoint sums the caller's orders by status", async () => {
  const { token } = await signUp("grow-totals");
  const first = await api("/api/v1/orders", { method: "POST", token, body: { item: "desk", quantity: 2, priceCents: 500 } });
  assert.equal(first.status, 201, first.text);
  const second = await api("/api/v1/orders", { method: "POST", token, body: { item: "chair", quantity: 1, priceCents: 250 } });
  assert.equal(second.status, 201, second.text);
  const paid = await api(`/api/v1/orders/${second.body.id}`, { method: "PATCH", token, body: { status: "paid" } });
  assert.equal(paid.status, 200, paid.text);

  const totals = await api("/api/v1/orders/totals", { token });
  assert.equal(totals.status, 200, totals.text);
  assert.equal(totals.body.count, 2);
  assert.equal(totals.body.totalCents, 1250);
  assert.equal(totals.body.byStatus.pending, 1);
  assert.equal(totals.body.byStatus.paid, 1);
  assert.equal(totals.body.byStatus.cancelled, 0);

  const anonymous = await api("/api/v1/orders/totals");
  assert.equal(anonymous.status, 401, anonymous.text);
});
