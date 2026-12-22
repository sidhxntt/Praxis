import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp } from "../../../_lib/client.mjs";

test("the list can be searched by item, ignoring case", async () => {
  const { token } = await signUp("grow-search");
  for (const item of ["Standing desk", "Office chair", "Desk lamp"]) {
    const created = await api("/api/v1/orders", { method: "POST", token, body: { item, quantity: 1, priceCents: 100 } });
    assert.equal(created.status, 201, created.text);
  }

  const desks = await api("/api/v1/orders?item=desk", { token });
  assert.equal(desks.status, 200, desks.text);
  assert.deepEqual(desks.body.items.map((order) => order.item).sort(), ["Desk lamp", "Standing desk"]);

  const chairs = await api("/api/v1/orders?item=CHAIR", { token });
  assert.deepEqual(chairs.body.items.map((order) => order.item), ["Office chair"]);

  const nothing = await api("/api/v1/orders?item=sofa", { token });
  assert.deepEqual(nothing.body.items, []);
});
