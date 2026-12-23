import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp } from "../../../_lib/client.mjs";

test("deleting archives the order instead of removing it", async () => {
  const { token } = await signUp("grow-archive");
  const kept = await api("/api/v1/orders", { method: "POST", token, body: { item: "kept", quantity: 1, priceCents: 100 } });
  const gone = await api("/api/v1/orders", { method: "POST", token, body: { item: "archived", quantity: 1, priceCents: 100 } });
  assert.equal(gone.status, 201, gone.text);

  const deleted = await api(`/api/v1/orders/${gone.body.id}`, { method: "DELETE", token });
  assert.equal(deleted.status, 204, deleted.text);

  const list = await api("/api/v1/orders?limit=100", { token });
  assert.deepEqual(list.body.items.map((order) => order.id), [kept.body.id]);

  const archived = await api("/api/v1/orders/archived", { token });
  assert.equal(archived.status, 200, archived.text);
  assert.deepEqual(archived.body.items.map((order) => order.id), [gone.body.id]);
});
