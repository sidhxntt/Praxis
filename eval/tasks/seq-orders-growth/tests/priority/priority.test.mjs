import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp } from "../../../_lib/client.mjs";

const base = { item: "desk", quantity: 1, priceCents: 100 };

test("a priority is accepted, defaulted and validated", async () => {
  const { token } = await signUp("grow-priority");
  const given = await api("/api/v1/orders", { method: "POST", token, body: { ...base, priority: 5 } });
  assert.equal(given.status, 201, given.text);
  assert.equal(given.body.priority, 5);

  const read = await api(`/api/v1/orders/${given.body.id}`, { token });
  assert.equal(read.body.priority, 5);

  const defaulted = await api("/api/v1/orders", { method: "POST", token, body: base });
  assert.equal(defaulted.body.priority, 3);

  for (const priority of [0, 6, 2.5, "4"]) {
    const refused = await api("/api/v1/orders", { method: "POST", token, body: { ...base, priority } });
    assert.equal(refused.status, 422, `${JSON.stringify(priority)}: ${refused.status} ${refused.text.slice(0, 140)}`);
  }
});
