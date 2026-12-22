import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp } from "../../../_lib/client.mjs";

const valid = { item: "desk", quantity: 2, priceCents: 1500 };

test("the create rules are enforced", async () => {
  const { token } = await signUp("seq-validation");
  const created = await api("/api/v1/orders", { method: "POST", token, body: valid });
  assert.equal(created.status, 201, created.text);

  const bodies = [
    { ...valid, item: "" },
    { ...valid, item: "x".repeat(121) },
    { ...valid, quantity: 0 },
    { ...valid, quantity: 101 },
    { ...valid, quantity: 1.5 },
    { ...valid, priceCents: -1 },
    { ...valid, colour: "red" },
    {},
  ];
  for (const body of bodies) {
    const refused = await api("/api/v1/orders", { method: "POST", token, body });
    assert.equal(refused.status, 422, `${JSON.stringify(body).slice(0, 60)}: ${refused.status} ${refused.text.slice(0, 140)}`);
  }

  const list = await api("/api/v1/orders?limit=100", { token });
  assert.equal(list.body.items.length, 1, "only the valid order was created");
});
