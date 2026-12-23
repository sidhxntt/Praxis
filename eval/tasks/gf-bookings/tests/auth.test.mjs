import assert from "node:assert/strict";
import test from "node:test";
import { PASSWORD, api, hasErrorEnvelope, signUp, uniqueEmail } from "../../_lib/client.mjs";

test("health answers as soon as the API is listening", async () => {
  const live = await api("/api/v1/health/live");
  assert.equal(live.status, 200, live.text);
});

test("sign-up returns the user and a working token", async () => {
  const { token, user } = await signUp("gf-auth");
  assert.match(user.id, /\S/);
  assert.match(user.email, /@/);
  const me = await api("/api/v1/me", { token });
  assert.equal(me.status, 200, me.text);
  assert.equal(me.body.user.id, user.id);
  assert.equal(me.body.user.email, user.email);
});

test("sign-in works and a wrong password does not", async () => {
  const email = uniqueEmail("gf-login");
  const created = await api("/api/v1/auth/register", { method: "POST", body: { email, password: PASSWORD } });
  assert.equal(created.status, 201, created.text);

  const signedIn = await api("/api/v1/auth/login", { method: "POST", body: { email, password: PASSWORD } });
  assert.equal(signedIn.status, 200, signedIn.text);
  assert.ok(signedIn.body.token, "login returns a token");

  const wrong = await api("/api/v1/auth/login", { method: "POST", body: { email, password: "not-the-password" } });
  assert.equal(wrong.status, 401, wrong.text);
  assert.ok(hasErrorEnvelope(wrong.body), "the 401 carries the error envelope");
});

test("an invalid sign-up is 422 and a repeated one is 409", async () => {
  const email = uniqueEmail("gf-dup");
  const created = await api("/api/v1/auth/register", { method: "POST", body: { email, password: PASSWORD } });
  assert.equal(created.status, 201, created.text);
  const again = await api("/api/v1/auth/register", { method: "POST", body: { email, password: PASSWORD } });
  assert.equal(again.status, 409, again.text);

  for (const body of [{ email: "not-an-email", password: PASSWORD }, { email: uniqueEmail("gf-short"), password: "short" }, {}]) {
    const refused = await api("/api/v1/auth/register", { method: "POST", body });
    assert.equal(refused.status, 422, `${JSON.stringify(body)}: ${refused.text.slice(0, 160)}`);
  }
});

test("the bookings routes need a token", async () => {
  for (const [method, path] of [["GET", "/api/v1/bookings"], ["POST", "/api/v1/bookings"], ["GET", "/api/v1/me"]]) {
    const answer = await api(path, { method, body: method === "POST" ? { resource: "court-1", startsAt: new Date(Date.now() + 3_600_000).toISOString() } : undefined });
    assert.equal(answer.status, 401, `${method} ${path}: ${answer.text.slice(0, 160)}`);
  }
});
