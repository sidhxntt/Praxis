import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp } from "../../../_lib/client.mjs";

test("statistics need a token and count only the caller's orders", async () => {
  const anonymous = await api("/api/v1/orders/stats");
  assert.equal(anonymous.status, 401, anonymous.text);

  const mine = await signUp("seq-stats");
  const theirs = await signUp("seq-stats-other");
  await api("/api/v1/orders", { method: "POST", token: mine.token, body: { item: "desk", quantity: 2, priceCents: 500 } });
  await api("/api/v1/orders", { method: "POST", token: theirs.token, body: { item: "chair", quantity: 9, priceCents: 9000 } });

  const stats = await api("/api/v1/orders/stats", { token: mine.token });
  assert.equal(stats.status, 200, stats.text);
  assert.equal(stats.body.count, 1);
  assert.equal(stats.body.totalCents, 1000);
});
