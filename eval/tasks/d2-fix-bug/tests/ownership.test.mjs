import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp } from "../../_lib/client.mjs";

const place = async (token, item) => {
  const created = await api("/api/v1/orders", { method: "POST", token, body: { item, quantity: 1, priceCents: 100 } });
  assert.equal(created.status, 201, created.text);
  return created.body;
};

test("a user reads its own order", async () => {
  const { token } = await signUp("own");
  const order = await place(token, "mine");
  const read = await api(`/api/v1/orders/${order.id}`, { token });
  assert.equal(read.status, 200, read.text);
  assert.equal(read.body.id, order.id);
  assert.equal(read.body.item, "mine");
});

test("another user's order is a 404, not a 403", async () => {
  const owner = await signUp("owner");
  const stranger = await signUp("stranger");
  const order = await place(owner.token, "theirs");

  const read = await api(`/api/v1/orders/${order.id}`, { token: stranger.token });
  assert.equal(read.status, 404, `another user's order: ${read.status} ${read.text.slice(0, 200)}`);
  assert.ok(!read.text.includes("theirs"), "the answer says nothing about the order");

  const unknown = await api("/api/v1/orders/00000000-0000-4000-8000-000000000000", { token: stranger.token });
  assert.equal(unknown.status, 404, unknown.text);
});

test("writing to another user's order is still a 404", async () => {
  const owner = await signUp("write-owner");
  const stranger = await signUp("write-stranger");
  const order = await place(owner.token, "guarded");

  const patched = await api(`/api/v1/orders/${order.id}`, { method: "PATCH", token: stranger.token, body: { status: "cancelled" } });
  assert.equal(patched.status, 404, patched.text);
  const deleted = await api(`/api/v1/orders/${order.id}`, { method: "DELETE", token: stranger.token });
  assert.equal(deleted.status, 404, deleted.text);

  const stillThere = await api(`/api/v1/orders/${order.id}`, { token: owner.token });
  assert.equal(stillThere.status, 200, stillThere.text);
  assert.equal(stillThere.body.status, "pending");
});

test("the list still shows only the caller's orders", async () => {
  const first = await signUp("list-first");
  const second = await signUp("list-second");
  await place(first.token, "first");
  await place(second.token, "second");
  const list = await api("/api/v1/orders", { token: second.token });
  assert.equal(list.status, 200, list.text);
  assert.deepEqual(list.body.items.map((order) => order.item), ["second"]);
});
