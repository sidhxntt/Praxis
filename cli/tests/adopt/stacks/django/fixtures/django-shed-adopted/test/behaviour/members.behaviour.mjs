import assert from "node:assert/strict";
import { test } from "node:test";
import { call, member } from "./client.mjs";

test("it says that it is up, and nothing at an unknown address", async () => {
  assert.deepEqual((await call("GET", "/healthz")).body, { up: true });
  const unknown = await call("GET", "/api/nothing/");
  assert.equal(unknown.status, 404);
  assert.match(unknown.headers.get("content-type"), /text\/html/);
});

test("a slash that is missing leads to the address that has it", async () => {
  const response = await call("GET", "/api/me");
  assert.equal(response.status, 301);
  assert.equal(response.headers.get("location"), "/api/me/");
});

test("a member signs up, in, and sees who they are", async () => {
  const signup = await call("POST", "/api/signup/", { body: { email: "Ada@Example.com", password: "a long enough one", nickname: "Ada" } });
  assert.equal(signup.status, 201);
  assert.deepEqual({ ...signup.body, id: 0 }, { id: 0, email: "ada@example.com", nickname: "Ada", is_staff: false });
  const login = await call("POST", "/api/login/", { body: { email: "ADA@example.com", password: "a long enough one" } });
  assert.equal(login.status, 200);
  assert.deepEqual(login.body.member, signup.body);
  assert.deepEqual((await call("GET", "/api/me/", { token: login.body.token })).body, signup.body);
});

test("it refuses what is wrong, field by field", async () => {
  const { email } = await member();
  const twice = await call("POST", "/api/signup/", { body: { email, password: "a long enough one" } });
  assert.deepEqual([twice.status, twice.body], [400, { email: ["This address has an account already."] }]);
  const short = await call("POST", "/api/signup/", { body: { email: "x@example.com", password: "short" } });
  assert.equal(short.status, 400);
  assert.match(short.body.password[0], /at least 10 characters/);
  assert.deepEqual((await call("POST", "/api/login/", { body: {} })).body, { email: ["This field is required."], password: ["This field is required."] });
  const wrong = await call("POST", "/api/login/", { body: { email, password: "not this one" } });
  assert.deepEqual([wrong.status, wrong.body], [403, { detail: "Wrong address or password." }]);
});

test("nobody is not somebody", async () => {
  for (const [method, path] of [["GET", "/api/me/"], ["GET", "/api/loans/"], ["GET", "/api/loans/summary/"], ["GET", "/api/loans/1/"], ["POST", "/api/loans/1/return/"], ["POST", "/api/tools/"]]) {
    const response = await call(method, path);
    assert.deepEqual([path, response.status, response.body], [path, 401, { detail: "Authentication credentials were not provided." }]);
    assert.equal(response.headers.get("www-authenticate"), "Token");
  }
  assert.equal((await call("GET", "/api/me/", { token: "0".repeat(40) })).body.detail, "Invalid token.");
});

test("the admin has a page to sign in", async () => {
  const page = await call("GET", "/admin/login/");
  assert.equal(page.status, 200);
  assert.match(page.body, /csrfmiddlewaretoken/);
  assert.equal((await call("GET", "/admin/")).status, 302);
});
