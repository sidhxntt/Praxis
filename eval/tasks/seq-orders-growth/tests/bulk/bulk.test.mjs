import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp } from "../../../_lib/client.mjs";

const order = (item) => ({ item, quantity: 1, priceCents: 100 });

test("several orders are created in one request", async () => {
  const { token } = await signUp("grow-bulk");
  const created = await api("/api/v1/orders/bulk", { method: "POST", token, body: { orders: [order("one"), order("two"), order("three")] } });
  assert.equal(created.status, 201, created.text);
  assert.deepEqual(created.body.items.map((row) => row.item), ["one", "two", "three"]);

  const list = await api("/api/v1/orders?limit=100", { token });
  assert.equal(list.body.items.length, 3);
});

test("an impossible bulk request creates nothing", async () => {
  const { token } = await signUp("grow-bulk-invalid");
  const bodies = [
    { orders: [] },
    { orders: Array.from({ length: 21 }, (_value, index) => order(`item-${index}`)) },
    { orders: [order("fine"), { item: "", quantity: 1, priceCents: 1 }] },
    { orders: "not-a-list" },
    {},
  ];
  for (const body of bodies) {
    const refused = await api("/api/v1/orders/bulk", { method: "POST", token, body });
    assert.equal(refused.status, 422, `${JSON.stringify(body).slice(0, 50)}: ${refused.status} ${refused.text.slice(0, 140)}`);
  }
  const list = await api("/api/v1/orders?limit=100", { token });
  assert.equal(list.body.items.length, 0, "nothing was created");
});
