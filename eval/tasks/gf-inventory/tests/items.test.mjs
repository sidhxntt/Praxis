import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp, uniqueEmail } from "../../_lib/client.mjs";

const sku = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 10)}`;

test("health answers and an item can be created and read", async () => {
  const live = await api("/api/v1/health/live");
  assert.equal(live.status, 200, live.text);

  const { token } = await signUp("inv");
  const code = sku("desk");
  const created = await api("/api/v1/items", { method: "POST", token, body: { sku: code, name: "Standing desk", stock: 5 } });
  assert.equal(created.status, 201, created.text);
  assert.equal(created.body.sku, code);
  assert.equal(created.body.name, "Standing desk");
  assert.equal(created.body.stock, 5);

  const read = await api(`/api/v1/items/${created.body.id}`);
  assert.equal(read.status, 200, "reading an item needs no token");
  assert.equal(read.body.id, created.body.id);

  const list = await api("/api/v1/items");
  assert.equal(list.status, 200, list.text);
  assert.ok(list.body.items.some((item) => item.id === created.body.id));
});

test("writing needs a token and a repeated sku is a 409", async () => {
  const { token } = await signUp("inv-dup");
  const code = sku("chair");
  const anonymous = await api("/api/v1/items", { method: "POST", body: { sku: code, name: "Chair", stock: 1 } });
  assert.equal(anonymous.status, 401, anonymous.text);

  const created = await api("/api/v1/items", { method: "POST", token, body: { sku: code, name: "Chair", stock: 1 } });
  assert.equal(created.status, 201, created.text);
  const again = await api("/api/v1/items", { method: "POST", token, body: { sku: code, name: "Another chair", stock: 2 } });
  assert.equal(again.status, 409, again.text);
});

test("an impossible item is refused", async () => {
  const { token } = await signUp("inv-invalid");
  const bodies = [
    { sku: "", name: "No sku", stock: 1 },
    { sku: sku("x").repeat(10), name: "Long sku", stock: 1 },
    { sku: sku("ok"), name: "", stock: 1 },
    { sku: sku("ok"), name: "x".repeat(121), stock: 1 },
    { sku: sku("ok"), name: "Negative", stock: -1 },
    { sku: sku("ok"), name: "Fractional", stock: 1.5 },
    { sku: sku("ok"), name: "Too many", stock: 1_000_001 },
    { name: "No sku at all", stock: 1 },
    {},
  ];
  for (const body of bodies) {
    const refused = await api("/api/v1/items", { method: "POST", token, body });
    assert.equal(refused.status, 422, `${JSON.stringify(body).slice(0, 70)}: ${refused.status} ${refused.text.slice(0, 140)}`);
  }
});

test("an unknown item is a 404", async () => {
  const unknown = await api("/api/v1/items/00000000-0000-4000-8000-000000000000");
  assert.equal(unknown.status, 404, unknown.text);
});

test("sign-in works with the email the account was created with", async () => {
  const email = uniqueEmail("inv-login");
  const created = await api("/api/v1/auth/register", { method: "POST", body: { email, password: "evaluation-password-1" } });
  assert.equal(created.status, 201, created.text);
  const signedIn = await api("/api/v1/auth/login", { method: "POST", body: { email, password: "evaluation-password-1" } });
  assert.equal(signedIn.status, 200, signedIn.text);
  assert.equal(signedIn.body.user.email, email.toLowerCase());
});
