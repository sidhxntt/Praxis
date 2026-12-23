import assert from "node:assert/strict";
import test from "node:test";
import { api, hasErrorEnvelope, signUp } from "../../_lib/client.mjs";

const place = async (token, quantity, priceCents) => {
  const created = await api("/api/v1/orders", { method: "POST", token, body: { item: "desk", quantity, priceCents } });
  assert.equal(created.status, 201, created.text);
  return created.body;
};

test("statistics need a token", async () => {
  const anonymous = await api("/api/v1/orders/stats");
  assert.equal(anonymous.status, 401, anonymous.text);
  assert.ok(hasErrorEnvelope(anonymous.body), "the 401 carries the error envelope");
  const forged = await api("/api/v1/orders/stats", { token: "not.a.token" });
  assert.equal(forged.status, 401, forged.text);
});

test("statistics count only the caller's orders", async () => {
  const mine = await signUp("stats-mine");
  const theirs = await signUp("stats-theirs");
  await place(mine.token, 2, 500);
  await place(mine.token, 1, 250);
  await place(theirs.token, 10, 10_000);

  const answer = await api("/api/v1/orders/stats", { token: mine.token });
  assert.equal(answer.status, 200, answer.text);
  assert.equal(answer.body.count, 2);
  assert.equal(answer.body.totalCents, 1250);

  const other = await api("/api/v1/orders/stats", { token: theirs.token });
  assert.equal(other.status, 200, other.text);
  assert.equal(other.body.count, 1);
  assert.equal(other.body.totalCents, 100_000);
});

test("the rest of the orders API is unchanged", async () => {
  const { token } = await signUp("stats-rest");
  const order = await place(token, 1, 100);
  const read = await api(`/api/v1/orders/${order.id}`, { token });
  assert.equal(read.status, 200, read.text);
  const list = await api("/api/v1/orders", { token });
  assert.equal(list.status, 200, list.text);
  assert.ok(Array.isArray(list.body.items), "the list still answers with items");
});
