import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp } from "../../../_lib/client.mjs";

test("the list can be filtered by status", async () => {
  const { token } = await signUp("seq-filter");
  const created = [];
  for (let index = 0; index < 3; index += 1) {
    const order = await api("/api/v1/orders", { method: "POST", token, body: { item: `item-${index}`, quantity: 1, priceCents: 100 } });
    assert.equal(order.status, 201, order.text);
    created.push(order.body.id);
  }
  const paid = await api(`/api/v1/orders/${created[0]}`, { method: "PATCH", token, body: { status: "paid" } });
  assert.equal(paid.status, 200, paid.text);
  const cancelled = await api(`/api/v1/orders/${created[1]}/cancel`, { method: "POST", token });
  assert.equal(cancelled.status, 200, cancelled.text);

  const onlyPaid = await api("/api/v1/orders?status=paid", { token });
  assert.equal(onlyPaid.status, 200, onlyPaid.text);
  assert.deepEqual(onlyPaid.body.items.map((order) => order.id), [created[0]]);

  const onlyPending = await api("/api/v1/orders?status=pending", { token });
  assert.deepEqual(onlyPending.body.items.map((order) => order.id), [created[2]]);

  const onlyCancelled = await api("/api/v1/orders?status=cancelled", { token });
  assert.deepEqual(onlyCancelled.body.items.map((order) => order.id), [created[1]]);

  const everything = await api("/api/v1/orders", { token });
  assert.equal(everything.body.items.length, 3, "without the filter every order is listed");

  const unknown = await api("/api/v1/orders?status=invented", { token });
  assert.equal(unknown.status, 422, unknown.text);
});
