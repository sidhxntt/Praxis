import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp } from "../../../_lib/client.mjs";

const LIMIT = Number(process.env.EVAL_ORDER_CREATE_LIMIT ?? 25);

const create = (token) => api("/api/v1/orders", { method: "POST", token, body: { item: "desk", quantity: 1, priceCents: 100 } });

test("the quota stops one user and leaves another alone", async () => {
  const first = await signUp("seq-quota");
  for (let index = 0; index < LIMIT; index += 1) {
    const answer = await create(first.token);
    assert.equal(answer.status, 201, `request ${index + 1}: ${answer.text.slice(0, 140)}`);
  }
  const over = await create(first.token);
  assert.equal(over.status, 429, over.text);
  const retryAfter = Number(over.headers.get("retry-after"));
  assert.ok(Number.isFinite(retryAfter) && retryAfter >= 1, `Retry-After is a number of seconds, got ${over.headers.get("retry-after")}`);

  const second = await signUp("seq-quota-other");
  const theirs = await create(second.token);
  assert.equal(theirs.status, 201, `the second user has its own allowance: ${theirs.text.slice(0, 140)}`);

  const read = await api("/api/v1/orders?limit=100", { token: first.token });
  assert.equal(read.status, 200, "reading is never limited");
  assert.equal(read.body.items.length, LIMIT, "the refused request created nothing");
});
