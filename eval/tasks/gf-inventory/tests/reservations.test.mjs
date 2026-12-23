import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp } from "../../_lib/client.mjs";

const sku = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;

async function item(token, stock) {
  const created = await api("/api/v1/items", { method: "POST", token, body: { sku: sku("item"), name: "Thing", stock } });
  assert.equal(created.status, 201, created.text);
  return created.body;
}

const stockOf = async (id) => {
  const read = await api(`/api/v1/items/${id}`);
  assert.equal(read.status, 200, read.text);
  return read.body.stock;
};

test("a reservation reduces the stock", async () => {
  const { token } = await signUp("res");
  const thing = await item(token, 10);
  const reserved = await api(`/api/v1/items/${thing.id}/reservations`, { method: "POST", token, body: { quantity: 3 } });
  assert.equal(reserved.status, 201, reserved.text);
  assert.equal(reserved.body.itemId, thing.id);
  assert.equal(reserved.body.quantity, 3);
  assert.equal(reserved.body.status, "reserved");
  assert.equal(await stockOf(thing.id), 7);
});

test("the stock never goes below zero", async () => {
  const { token } = await signUp("res-oversell");
  const thing = await item(token, 2);
  const tooMuch = await api(`/api/v1/items/${thing.id}/reservations`, { method: "POST", token, body: { quantity: 3 } });
  assert.equal(tooMuch.status, 409, tooMuch.text);
  assert.equal(await stockOf(thing.id), 2, "a refused reservation changes nothing");

  const exact = await api(`/api/v1/items/${thing.id}/reservations`, { method: "POST", token, body: { quantity: 2 } });
  assert.equal(exact.status, 201, exact.text);
  assert.equal(await stockOf(thing.id), 0);

  const empty = await api(`/api/v1/items/${thing.id}/reservations`, { method: "POST", token, body: { quantity: 1 } });
  assert.equal(empty.status, 409, empty.text);
});

test("an impossible reservation is refused", async () => {
  const { token } = await signUp("res-invalid");
  const thing = await item(token, 5);
  for (const body of [{ quantity: 0 }, { quantity: -1 }, { quantity: 1.5 }, { quantity: "2" }, { quantity: 1001 }, {}]) {
    const refused = await api(`/api/v1/items/${thing.id}/reservations`, { method: "POST", token, body });
    assert.equal(refused.status, 422, `${JSON.stringify(body)}: ${refused.status} ${refused.text.slice(0, 140)}`);
  }
  const unknown = await api("/api/v1/items/00000000-0000-4000-8000-000000000000/reservations", { method: "POST", token, body: { quantity: 1 } });
  assert.equal(unknown.status, 404, unknown.text);
  assert.equal(await stockOf(thing.id), 5);
});

test("a repeated Idempotency-Key reserves once", async () => {
  const { token } = await signUp("res-idem");
  const thing = await item(token, 10);
  const key = `eval-${Math.random().toString(36).slice(2, 12)}`;
  const body = { quantity: 4 };

  const first = await api(`/api/v1/items/${thing.id}/reservations`, { method: "POST", token, body, headers: { "idempotency-key": key } });
  assert.equal(first.status, 201, first.text);
  const again = await api(`/api/v1/items/${thing.id}/reservations`, { method: "POST", token, body, headers: { "idempotency-key": key } });
  assert.ok([200, 201].includes(again.status), `a repeat answers with the stored response: ${again.status} ${again.text.slice(0, 140)}`);
  assert.equal(again.body.id, first.body.id, "the same reservation comes back");
  assert.equal(await stockOf(thing.id), 6, "the stock was reduced once");

  const conflicting = await api(`/api/v1/items/${thing.id}/reservations`, { method: "POST", token, body: { quantity: 1 }, headers: { "idempotency-key": key } });
  assert.equal(conflicting.status, 409, `the same key with another body: ${conflicting.status} ${conflicting.text.slice(0, 140)}`);
  assert.equal(await stockOf(thing.id), 6);
});
