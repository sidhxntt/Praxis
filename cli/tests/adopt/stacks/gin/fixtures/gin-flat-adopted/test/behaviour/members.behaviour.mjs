import assert from "node:assert/strict";
import { test } from "node:test";
import { admin, ask, member } from "./client.mjs";

test("the probe answers in plain text", async () => {
  const { status, text, headers } = await ask("GET", "/healthz");
  assert.deepEqual([status, text], [200, "ok"]);
  assert.match(headers.get("content-type"), /^text\/plain/);
});

test("an unknown page is Gin's own 404", async () => {
  assert.deepEqual(await ask("GET", "/nowhere").then(({ status, text }) => [status, text]), [404, "404 page not found"]);
});

test("registers once, and signs in with the pin", async () => {
  const name = `ada-${process.pid}`;
  const created = await ask("POST", "/api/members", { body: { name, pin: "123456" } });
  assert.equal(created.status, 201);
  assert.deepEqual([created.json.name, created.json.role], [name, "member"]);
  assert.deepEqual(await ask("POST", "/api/members", { body: { name, pin: "654321" } }).then(({ status, json }) => [status, json]), [409, { error: "this name is taken" }]);
  assert.deepEqual(await ask("POST", "/api/members", { body: { name: "x", pin: "1" } }).then(({ status, json }) => [status, json]), [400, { error: "name and a pin of six characters are required" }]);
  assert.deepEqual(await ask("POST", "/api/login", { body: { name, pin: "000000" } }).then(({ status, json }) => [status, json]), [401, { error: "wrong name or pin" }]);
  const { status, json } = await ask("POST", "/api/login", { body: { name, pin: "123456" } });
  assert.equal(status, 200);
  assert.match(json.token, /^[0-9a-f]{48}$/);
  assert.equal(json.member.id, created.json.id);
});

test("the keeper is the admin", async () => {
  assert.equal((await admin()).role, "admin");
  assert.equal((await member()).role, "member");
});
