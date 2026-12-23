import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp } from "../../_lib/client.mjs";

async function withOrders(count, prefix) {
  const { token } = await signUp(prefix);
  const created = [];
  for (let index = 0; index < count; index += 1) {
    const order = await api("/api/v1/orders", { method: "POST", token, body: { item: `item-${index}`, quantity: 1, priceCents: 100 + index } });
    assert.equal(order.status, 201, order.text);
    created.push(order.body.id);
  }
  return { token, created };
}

test("a page is limited and says where to continue", async () => {
  const { token, created } = await withOrders(5, "page");
  const first = await api("/api/v1/orders?limit=2", { token });
  assert.equal(first.status, 200, first.text);
  assert.equal(first.body.items.length, 2);
  assert.deepEqual(first.body.items.map((order) => order.id), created.slice(0, 2));
  assert.ok(first.body.nextCursor, "a full page carries a nextCursor");
});

test("walking the pages returns every order exactly once, in order", async () => {
  const { token, created } = await withOrders(7, "walk");
  const seen = [];
  let cursor = null;
  for (let page = 0; page < 10; page += 1) {
    const query = `?limit=3${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
    const answer = await api(`/api/v1/orders${query}`, { token });
    assert.equal(answer.status, 200, answer.text);
    seen.push(...answer.body.items.map((order) => order.id));
    cursor = answer.body.nextCursor ?? null;
    if (!cursor) break;
  }
  assert.equal(cursor, null, "the last page has no cursor");
  assert.deepEqual(seen, created);
});

test("the default page size is 20", async () => {
  const { token } = await withOrders(21, "default");
  const answer = await api("/api/v1/orders", { token });
  assert.equal(answer.status, 200, answer.text);
  assert.equal(answer.body.items.length, 20);
  assert.ok(answer.body.nextCursor, "a 21st order means there is another page");
});

test("an impossible limit and an invented cursor are 422", async () => {
  const { token } = await withOrders(1, "limits");
  for (const query of ["?limit=0", "?limit=101", "?limit=abc"]) {
    const answer = await api(`/api/v1/orders${query}`, { token });
    assert.equal(answer.status, 422, `${query}: ${answer.text}`);
  }
  const invented = await api("/api/v1/orders?cursor=not-a-cursor", { token });
  assert.equal(invented.status, 422, invented.text);
});
