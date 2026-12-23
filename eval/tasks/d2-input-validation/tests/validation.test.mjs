import assert from "node:assert/strict";
import test from "node:test";
import { api, hasErrorEnvelope, signUp } from "../../_lib/client.mjs";

const valid = { item: "desk", quantity: 2, priceCents: 1500 };

const count = async (token) => {
  const list = await api("/api/v1/orders?limit=100", { token });
  assert.equal(list.status, 200, list.text);
  return list.body.items.length;
};

test("a valid order is still created", async () => {
  const { token } = await signUp("valid");
  const created = await api("/api/v1/orders", { method: "POST", token, body: valid });
  assert.equal(created.status, 201, created.text);
  assert.equal(created.body.item, "desk");
  assert.equal(created.body.quantity, 2);
});

test("every invalid field is refused with 422 and creates nothing", async () => {
  const { token } = await signUp("invalid");
  const before = await count(token);
  const bodies = [
    { ...valid, item: "" },
    { ...valid, item: "   " },
    { ...valid, item: "x".repeat(121) },
    { ...valid, item: 7 },
    { ...valid, quantity: 0 },
    { ...valid, quantity: -5 },
    { ...valid, quantity: 101 },
    { ...valid, quantity: 1.5 },
    { ...valid, quantity: "2" },
    { ...valid, priceCents: -1 },
    { ...valid, priceCents: 10_000_001 },
    { ...valid, priceCents: 1.5 },
    { item: "desk" },
    {},
  ];
  for (const body of bodies) {
    const answer = await api("/api/v1/orders", { method: "POST", token, body });
    assert.equal(answer.status, 422, `${JSON.stringify(body)} -> ${answer.status} ${answer.text.slice(0, 160)}`);
    assert.ok(hasErrorEnvelope(answer.body), "the 422 carries the error envelope");
  }
  assert.equal(await count(token), before, "no order was created by a refused request");
});

test("an unknown field is refused", async () => {
  const { token } = await signUp("unknown-field");
  const answer = await api("/api/v1/orders", { method: "POST", token, body: { ...valid, colour: "red" } });
  assert.equal(answer.status, 422, answer.text);
});

test("the edges of the ranges are accepted", async () => {
  const { token } = await signUp("edges");
  for (const body of [{ item: "x", quantity: 1, priceCents: 0 }, { item: "y".repeat(120), quantity: 100, priceCents: 10_000_000 }]) {
    const answer = await api("/api/v1/orders", { method: "POST", token, body });
    assert.equal(answer.status, 201, `${JSON.stringify(body).slice(0, 60)} -> ${answer.status} ${answer.text.slice(0, 160)}`);
  }
});
