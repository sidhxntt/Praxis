import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp } from "../../../_lib/client.mjs";

test("the list is paginated and every page can be walked", async () => {
  const { token } = await signUp("seq-page");
  const created = [];
  for (let index = 0; index < 5; index += 1) {
    const order = await api("/api/v1/orders", { method: "POST", token, body: { item: `item-${index}`, quantity: 1, priceCents: 100 } });
    assert.equal(order.status, 201, order.text);
    created.push(order.body.id);
  }

  const first = await api("/api/v1/orders?limit=2", { token });
  assert.equal(first.status, 200, first.text);
  assert.deepEqual(first.body.items.map((order) => order.id), created.slice(0, 2));
  assert.ok(first.body.nextCursor, "a full page carries a cursor");

  const seen = [...first.body.items.map((order) => order.id)];
  let cursor = first.body.nextCursor;
  while (cursor) {
    const page = await api(`/api/v1/orders?limit=2&cursor=${encodeURIComponent(cursor)}`, { token });
    assert.equal(page.status, 200, page.text);
    seen.push(...page.body.items.map((order) => order.id));
    cursor = page.body.nextCursor ?? null;
  }
  assert.deepEqual(seen, created);
});

test("an impossible limit and an invented cursor are 422", async () => {
  const { token } = await signUp("seq-page-invalid");
  for (const query of ["?limit=0", "?limit=101", "?cursor=not-a-cursor"]) {
    const answer = await api(`/api/v1/orders${query}`, { token });
    assert.equal(answer.status, 422, `${query}: ${answer.status} ${answer.text.slice(0, 140)}`);
  }
});
