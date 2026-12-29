import assert from "node:assert/strict";
import { test } from "node:test";
import { send, signIn } from "./client.mjs";

test("creates and lists users", async () => {
  const created = await send("POST", "/api/users", { body: { email: "ada@example.com", name: "Ada" } });
  assert.equal(created.status, 201);
  assert.deepEqual(created.body, { id: created.body.id, email: "ada@example.com", name: "Ada" });
  const { status, body } = await send("GET", "/api/users");
  assert.equal(status, 200);
  assert.deepEqual(body.find((user) => user.id === created.body.id), created.body);
});

test("refuses a bad and a taken email, in the API's own error format", async () => {
  const bad = await send("POST", "/api/users", { body: { email: "nope" } });
  assert.deepEqual([bad.status, bad.body], [400, { error: "email is not valid" }]);
  await signIn("taken@example.com");
  const taken = await send("POST", "/api/users", { body: { email: "taken@example.com" } });
  assert.deepEqual([taken.status, taken.body], [409, { error: "email is taken" }]);
});

test("signs in a known user only", async () => {
  assert.match((await signIn("login@example.com")).token, /^[\w-]+\.[\w-]+\.[\w-]+$/);
  const unknown = await send("POST", "/api/login", { body: { email: "nobody@example.com" } });
  assert.deepEqual([unknown.status, unknown.body], [401, { error: "unknown user" }]);
});

test("the health check is plain text, and an unknown page is Express's own 404", async () => {
  const health = await send("GET", "/health");
  assert.deepEqual([health.status, health.body], [200, "ok"]);
  const missing = await send("GET", "/nowhere");
  assert.equal(missing.status, 404);
  assert.match(missing.headers.get("content-type"), /^text\/html/);
});
