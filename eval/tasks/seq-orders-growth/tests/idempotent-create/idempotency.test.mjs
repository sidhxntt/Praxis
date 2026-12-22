import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp } from "../../../_lib/client.mjs";

const body = { item: "desk", quantity: 1, priceCents: 100 };

test("a repeated Idempotency-Key creates one order", async () => {
  const { token } = await signUp("grow-idem");
  const key = `eval-${Math.random().toString(36).slice(2, 12)}`;

  const first = await api("/api/v1/orders", { method: "POST", token, body, headers: { "idempotency-key": key } });
  assert.equal(first.status, 201, first.text);
  const again = await api("/api/v1/orders", { method: "POST", token, body, headers: { "idempotency-key": key } });
  assert.ok([200, 201].includes(again.status), `a repeat answers with the stored response: ${again.status} ${again.text.slice(0, 140)}`);
  assert.equal(again.body.id, first.body.id, "the same order comes back");

  const list = await api("/api/v1/orders?limit=100", { token });
  assert.equal(list.body.items.length, 1, "only one order was created");

  const conflicting = await api("/api/v1/orders", { method: "POST", token, body: { ...body, quantity: 9 }, headers: { "idempotency-key": key } });
  assert.equal(conflicting.status, 409, `the same key with another body: ${conflicting.status} ${conflicting.text.slice(0, 140)}`);
});
