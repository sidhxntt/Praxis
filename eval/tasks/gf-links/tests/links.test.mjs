import assert from "node:assert/strict";
import test from "node:test";
import { api, signUp } from "../../_lib/client.mjs";

const slug = (prefix) => `${prefix}-${Math.random().toString(36).slice(2, 8)}`;

test("health answers and a link is created, read and listed", async () => {
  const live = await api("/api/v1/health/live");
  assert.equal(live.status, 200, live.text);

  const { token } = await signUp("links");
  const name = slug("docs");
  const created = await api("/api/v1/links", { method: "POST", token, body: { target: "https://example.com/a/long/path", slug: name } });
  assert.equal(created.status, 201, created.text);
  assert.equal(created.body.slug, name);
  assert.equal(created.body.target, "https://example.com/a/long/path");
  assert.equal(created.body.clicks, 0);

  const read = await api(`/api/v1/links/${name}`);
  assert.equal(read.status, 200, "reading one link needs no token");
  assert.equal(read.body.slug, name);

  const list = await api("/api/v1/links", { token });
  assert.equal(list.status, 200, list.text);
  assert.ok(list.body.items.some((link) => link.slug === name));
});

test("a slug is made when none is given, and a taken one is a 409", async () => {
  const { token } = await signUp("links-slug");
  const made = await api("/api/v1/links", { method: "POST", token, body: { target: "https://example.com/" } });
  assert.equal(made.status, 201, made.text);
  assert.match(made.body.slug, /^[a-z0-9-]{3,40}$/, `the generated slug is usable: ${made.body.slug}`);

  const taken = await api("/api/v1/links", { method: "POST", token, body: { target: "https://example.com/other", slug: made.body.slug } });
  assert.equal(taken.status, 409, taken.text);
});

test("an impossible link is refused", async () => {
  const { token } = await signUp("links-invalid");
  const bodies = [
    { target: "not-a-url" },
    { target: "ftp://example.com/file" },
    { target: "javascript:alert(1)" },
    { target: "" },
    { target: "https://example.com/", slug: "ab" },
    { target: "https://example.com/", slug: "Has Capitals" },
    { target: "https://example.com/", slug: "x".repeat(41) },
    {},
  ];
  for (const body of bodies) {
    const refused = await api("/api/v1/links", { method: "POST", token, body });
    assert.equal(refused.status, 422, `${JSON.stringify(body).slice(0, 60)}: ${refused.status} ${refused.text.slice(0, 140)}`);
  }
  const anonymous = await api("/api/v1/links", { method: "POST", body: { target: "https://example.com/" } });
  assert.equal(anonymous.status, 401, anonymous.text);
});

test("the redirect answers 302 and counts the visit", async () => {
  const { token } = await signUp("links-redirect");
  const name = slug("go");
  const created = await api("/api/v1/links", { method: "POST", token, body: { target: "https://example.com/destination", slug: name } });
  assert.equal(created.status, 201, created.text);

  const redirect = await api(`/api/v1/r/${name}`);
  assert.equal(redirect.status, 302, `the redirect is a 302: ${redirect.status} ${redirect.text.slice(0, 140)}`);
  assert.equal(redirect.headers.get("location"), "https://example.com/destination");

  const once = await api(`/api/v1/links/${name}`);
  assert.equal(once.body.clicks, 1);
  await api(`/api/v1/r/${name}`);
  await api(`/api/v1/r/${name}`);
  const thrice = await api(`/api/v1/links/${name}`);
  assert.equal(thrice.body.clicks, 3, "every visit counts once");
});

test("an unknown slug is a 404 everywhere", async () => {
  const unknown = slug("missing");
  const read = await api(`/api/v1/links/${unknown}`);
  assert.equal(read.status, 404, read.text);
  const redirect = await api(`/api/v1/r/${unknown}`);
  assert.equal(redirect.status, 404, redirect.text);
});

test("a link belongs to the caller who made it", async () => {
  const first = await signUp("links-first");
  const second = await signUp("links-second");
  const name = slug("private");
  const created = await api("/api/v1/links", { method: "POST", token: first.token, body: { target: "https://example.com/x", slug: name } });
  assert.equal(created.status, 201, created.text);
  const list = await api("/api/v1/links", { token: second.token });
  assert.equal(list.status, 200, list.text);
  assert.ok(!list.body.items.some((link) => link.slug === name), "the other user's link is not listed");
});
