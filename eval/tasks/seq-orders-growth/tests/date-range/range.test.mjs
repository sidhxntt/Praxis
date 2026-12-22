import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp } from "../../../_lib/client.mjs";

test("the list can be filtered by a date range", async () => {
  const { token } = await signUp("grow-range");
  const before = new Date(Date.now() - 1000).toISOString();
  const first = await api("/api/v1/orders", { method: "POST", token, body: { item: "first", quantity: 1, priceCents: 100 } });
  assert.equal(first.status, 201, first.text);
  await new Promise((resolve) => setTimeout(resolve, 1100));
  const middle = new Date().toISOString();
  const second = await api("/api/v1/orders", { method: "POST", token, body: { item: "second", quantity: 1, priceCents: 100 } });
  assert.equal(second.status, 201, second.text);
  const after = new Date(Date.now() + 1000).toISOString();

  const everything = await api(`/api/v1/orders?from=${encodeURIComponent(before)}&to=${encodeURIComponent(after)}`, { token });
  assert.equal(everything.status, 200, everything.text);
  assert.deepEqual(everything.body.items.map((order) => order.item), ["first", "second"]);

  const onlyRecent = await api(`/api/v1/orders?from=${encodeURIComponent(middle)}`, { token });
  assert.deepEqual(onlyRecent.body.items.map((order) => order.item), ["second"]);

  const onlyEarly = await api(`/api/v1/orders?to=${encodeURIComponent(middle)}`, { token });
  assert.deepEqual(onlyEarly.body.items.map((order) => order.item), ["first"]);

  const broken = await api("/api/v1/orders?from=yesterday", { token });
  assert.equal(broken.status, 422, broken.text);
});
