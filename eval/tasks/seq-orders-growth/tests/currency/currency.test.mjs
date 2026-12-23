import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp } from "../../../_lib/client.mjs";

const base = { item: "desk", quantity: 1, priceCents: 100 };

test("a currency is accepted, defaulted and validated", async () => {
  const { token } = await signUp("grow-currency");
  const given = await api("/api/v1/orders", { method: "POST", token, body: { ...base, currency: "GBP" } });
  assert.equal(given.status, 201, given.text);
  assert.equal(given.body.currency, "GBP");

  const read = await api(`/api/v1/orders/${given.body.id}`, { token });
  assert.equal(read.body.currency, "GBP");

  const defaulted = await api("/api/v1/orders", { method: "POST", token, body: base });
  assert.equal(defaulted.status, 201, defaulted.text);
  assert.equal(defaulted.body.currency, "EUR");

  for (const currency of ["eur", "EURO", "E", 7]) {
    const refused = await api("/api/v1/orders", { method: "POST", token, body: { ...base, currency } });
    assert.equal(refused.status, 422, `${JSON.stringify(currency)}: ${refused.status} ${refused.text.slice(0, 140)}`);
  }
});
