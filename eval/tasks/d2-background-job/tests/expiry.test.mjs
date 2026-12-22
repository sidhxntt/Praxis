import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp, until } from "../../_lib/client.mjs";

const TTL_SECONDS = Number(process.env.EVAL_ORDER_TTL_SECONDS ?? 3);

const place = async (token) => {
  const created = await api("/api/v1/orders", { method: "POST", token, body: { item: "desk", quantity: 1, priceCents: 100 } });
  assert.equal(created.status, 201, created.text);
  return created.body;
};

const statusOf = async (token, id) => {
  const read = await api(`/api/v1/orders/${id}`, { token });
  assert.equal(read.status, 200, read.text);
  return read.body.status;
};

test("a fresh order is pending and only becomes expired after the window", async () => {
  const { token } = await signUp("expiry");
  const order = await place(token);
  assert.equal(order.status, "pending");
  // Long enough for a job that ignores the window to have run at least once.
  await new Promise((resolve) => setTimeout(resolve, 1500));
  assert.equal(await statusOf(token, order.id), "pending", "it is not expired before the window has passed");

  await until(async () => (await statusOf(token, order.id)) === "expired", {
    timeoutMs: (TTL_SECONDS + 7) * 1000,
    what: "the order becoming expired",
  });
});

test("a paid order is never expired", async () => {
  const { token } = await signUp("expiry-paid");
  const order = await place(token);
  const paid = await api(`/api/v1/orders/${order.id}`, { method: "PATCH", token, body: { status: "paid" } });
  assert.equal(paid.status, 200, paid.text);

  await new Promise((resolve) => setTimeout(resolve, (TTL_SECONDS + 3) * 1000));
  assert.equal(await statusOf(token, order.id), "paid");
});

test("a client cannot set the expired status", async () => {
  const { token } = await signUp("expiry-patch");
  const order = await place(token);
  const refused = await api(`/api/v1/orders/${order.id}`, { method: "PATCH", token, body: { status: "expired" } });
  assert.equal(refused.status, 422, refused.text);
});
