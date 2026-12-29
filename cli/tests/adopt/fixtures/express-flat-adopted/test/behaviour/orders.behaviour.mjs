import assert from "node:assert/strict";
import { test } from "node:test";
import { send, signIn } from "./client.mjs";

test("orders need a signed-in user", async () => {
  for (const [method, route] of [["GET", "/api/orders"], ["POST", "/api/orders"], ["GET", "/api/orders/1"], ["POST", "/api/orders/1/close"]]) {
    assert.deepEqual([method, (await send(method, route)).status, (await send(method, route)).body], [method, 401, { error: "sign in first" }]);
  }
  assert.equal((await send("GET", "/api/orders", { token: "nonsense" })).status, 401);
});

test("a user creates, reads and closes an order", async () => {
  const { token } = await signIn("orders@example.com");
  assert.deepEqual((await send("GET", "/api/orders", { token })).body, { orders: [] });

  const created = await send("POST", "/api/orders", { token, body: { title: "Paper", price: 1999 } });
  const { id } = created.body;
  assert.equal(created.status, 201);
  assert.equal(created.headers.get("x-order-id"), String(id));
  assert.deepEqual(created.body, { id, title: "Paper", price: "19.99", status: "open" });

  assert.deepEqual((await send("GET", `/api/orders/${id}`, { token })).body, created.body);
  const closed = await send("POST", `/api/orders/${id}/close`, { token });
  assert.deepEqual([closed.status, closed.body], [200, { ...created.body, status: "closed" }]);
  assert.deepEqual((await send("GET", "/api/orders", { token })).body, { orders: [closed.body] });
});

test("another user can read an order by its id but does not see it in the list", async () => {
  const owner = await signIn("owner@example.com");
  const other = await signIn("other@example.com");
  const { body: order } = await send("POST", "/api/orders", { token: owner.token, body: { title: "Ink", price: 5 } });
  assert.equal((await send("GET", `/api/orders/${order.id}`, { token: other.token })).status, 200);
  assert.deepEqual((await send("GET", "/api/orders", { token: other.token })).body, { orders: [] });
});

test("bad and missing orders", async () => {
  const { token } = await signIn("errors@example.com");
  const bad = await send("POST", "/api/orders", { token, body: { title: "No price" } });
  assert.deepEqual([bad.status, bad.body], [400, { error: "title and price are required" }]);
  for (const [method, route] of [["GET", "/api/orders/999999"], ["GET", "/api/orders/abc"], ["POST", "/api/orders/999999/close"]]) {
    const missing = await send(method, route, { token });
    assert.deepEqual([missing.status, missing.body], [404, { error: "no such order" }]);
  }
});
