import assert from "node:assert/strict";
import test from "node:test";
import { api, hasErrorEnvelope, signUp } from "../../_lib/client.mjs";

const LIMIT = Number(process.env.EVAL_ORDER_CREATE_LIMIT ?? 5);

const create = (token) => api("/api/v1/orders", { method: "POST", token, body: { item: "desk", quantity: 1, priceCents: 100 } });

test("the limit allows the first requests and refuses the next", async () => {
  const { token } = await signUp("limit");
  for (let index = 0; index < LIMIT; index += 1) {
    const answer = await create(token);
    assert.equal(answer.status, 201, `request ${index + 1}: ${answer.text.slice(0, 160)}`);
  }
  const over = await create(token);
  assert.equal(over.status, 429, over.text);
  assert.ok(hasErrorEnvelope(over.body), "the 429 carries the error envelope");
  const retryAfter = Number(over.headers.get("retry-after"));
  assert.ok(Number.isFinite(retryAfter) && retryAfter >= 1, `Retry-After is a number of seconds, got ${over.headers.get("retry-after")}`);

  const list = await api("/api/v1/orders?limit=100", { token });
  assert.equal(list.status, 200, list.text);
  assert.equal(list.body.items.length, LIMIT, "the refused request created nothing");
});

test("the limit is per user and reading is never limited", async () => {
  const first = await signUp("limit-first");
  const second = await signUp("limit-second");
  for (let index = 0; index < LIMIT + 2; index += 1) await create(first.token);

  const theirs = await create(second.token);
  assert.equal(theirs.status, 201, `the second user has its own allowance: ${theirs.text.slice(0, 160)}`);

  for (let index = 0; index < LIMIT + 3; index += 1) {
    const read = await api("/api/v1/orders", { token: first.token });
    assert.equal(read.status, 200, `reading stays open: ${read.text.slice(0, 160)}`);
  }
});
