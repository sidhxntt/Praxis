import { randomUUID } from "node:crypto";
import type { Request, RequestHandler, Response } from "express";
import { describe, expect, it } from "vitest";
import { principalScope } from "../../src/http/middleware/idempotency.js";
import { buildApp, readError, route, withServer } from "../support/app.js";
import { createMemoryIdempotencyStore } from "../support/memory-idempotency-store.js";

function counterApp(status = 201) {
  let calls = 0;
  const create = route("POST", "/api/v1/_test/orders", (request, response) => {
    calls += 1;
    response.status(status).json({ id: calls, item: request.body?.item });
  });
  const store = createMemoryIdempotencyStore();
  const { app } = buildApp({ idempotency: store, middleware: [create] });
  return { app, store, calls: () => calls };
}

const post = (url: string, key: string | undefined, body: unknown) =>
  fetch(`${url}/api/v1/_test/orders`, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...(key ? { "Idempotency-Key": key } : {}) },
    body: JSON.stringify(body),
  });

describe("Idempotency-Key middleware", () => {
  it("runs a request once and replays its response for a retry", async () => {
    const { app, calls } = counterApp();
    await withServer(app, async (url) => {
      const key = randomUUID();
      const first = await post(url, key, { item: "book" });
      const retry = await post(url, key, { item: "book" });
      expect(first.status).toBe(201);
      expect(retry.status).toBe(201);
      expect(await retry.json()).toEqual(await first.json());
      expect(retry.headers.get("idempotent-replayed")).toBe("true");
      expect(first.headers.get("idempotent-replayed")).toBeNull();
      expect(calls()).toBe(1);
    });
  });

  it("treats the same body with keys in another order as the same request", async () => {
    const { app, calls } = counterApp();
    await withServer(app, async (url) => {
      const key = randomUUID();
      await post(url, key, { item: "book", quantity: 1 });
      const retry = await post(url, key, { quantity: 1, item: "book" });
      expect(retry.headers.get("idempotent-replayed")).toBe("true");
      expect(calls()).toBe(1);
    });
  });

  it("refuses the same key for a different request with 409 idempotency_key_reused", async () => {
    const { app, calls } = counterApp();
    await withServer(app, async (url) => {
      const key = randomUUID();
      await post(url, key, { item: "book" });
      const reused = await post(url, key, { item: "lamp" });
      expect(reused.status).toBe(409);
      expect(await readError(reused)).toMatchObject({ status: 409, code: "idempotency_key_reused" });
      expect(calls()).toBe(1);
    });
  });

  it("does not store a 5xx, so the retry runs again", async () => {
    const { app, store, calls } = counterApp(503);
    await withServer(app, async (url) => {
      const key = randomUUID();
      await post(url, key, { item: "book" });
      expect(store.size()).toBe(0);
      await post(url, key, { item: "book" });
      expect(calls()).toBe(2);
    });
  });

  it("answers 409 idempotency_request_in_progress while the first request runs", async () => {
    let release: () => void = () => undefined;
    const slow = route("POST", "/api/v1/_test/orders", async (_request, response) => {
      await new Promise<void>((resolve) => {
        release = resolve;
      });
      response.status(201).json({ ok: true });
    });
    const { app } = buildApp({ middleware: [slow] });
    await withServer(app, async (url) => {
      const key = randomUUID();
      const first = post(url, key, { item: "book" });
      await new Promise((resolve) => setTimeout(resolve, 50));
      const concurrent = await post(url, key, { item: "book" });
      expect(concurrent.status).toBe(409);
      expect(concurrent.headers.get("retry-after")).toBe("1");
      expect((await readError(concurrent)).code).toBe("idempotency_request_in_progress");
      release();
      expect((await first).status).toBe(201);
    });
  });

  it("refuses a malformed key and leaves requests without a key, and GETs, alone", async () => {
    const { app, calls } = counterApp();
    await withServer(app, async (url) => {
      const malformed = await post(url, "has spaces", { item: "book" });
      expect(malformed.status).toBe(400);
      expect((await readError(malformed)).code).toBe("invalid_idempotency_key");
      await post(url, undefined, { item: "book" });
      await post(url, undefined, { item: "book" });
      expect(calls()).toBe(2);
      const get = await fetch(`${url}/api/v1/_test/orders`, { headers: { "Idempotency-Key": "k" } });
      expect(get.status).toBe(404);
    });
  });
});

describe("Idempotency-Key scope", () => {
  /**
   * Stands in for the auth provider's identify step: "Bearer good-<id>" is a
   * valid credential for principal <id>, any other Authorization is refused.
   */
  const authenticate: RequestHandler = (request, response, next) => {
    const header = request.get("Authorization");
    if (header === undefined) return next();
    const id = /^Bearer good-(\w+)$/.exec(header)?.[1];
    if (id) response.locals.principal = { id };
    else response.locals.authenticationFailed = true;
    next();
  };

  function scopedApp() {
    let calls = 0;
    const create = route("POST", "/api/v1/_test/orders", (_request, response) => {
      calls += 1;
      if (response.locals.authenticationFailed) {
        response.status(401).json({ refused: true });
        return;
      }
      const principal = response.locals.principal as { id: string } | undefined;
      response.status(201).json({ id: calls, owner: principal?.id ?? null });
    });
    const store = createMemoryIdempotencyStore();
    const { app } = buildApp({ idempotency: store, authenticate, middleware: [create] });
    return { app, store, calls: () => calls };
  }

  const send = (url: string, key: string, authorization?: string) =>
    fetch(`${url}/api/v1/_test/orders`, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Idempotency-Key": key, ...(authorization ? { Authorization: authorization } : {}) },
      body: JSON.stringify({ item: "book" }),
    });

  it("keeps two principals' keys apart, and both apart from anonymous callers", async () => {
    const { app, calls } = scopedApp();
    await withServer(app, async (url) => {
      const key = randomUUID();
      const ada = await send(url, key, "Bearer good-ada");
      const grace = await send(url, key, "Bearer good-grace");
      const anonymous = await send(url, key);
      expect(await ada.json()).toEqual({ id: 1, owner: "ada" });
      expect(await grace.json()).toEqual({ id: 2, owner: "grace" });
      expect(await anonymous.json()).toEqual({ id: 3, owner: null });
      expect(grace.headers.get("idempotent-replayed")).toBeNull();
      // Each caller's retry replays only that caller's response.
      const retry = await send(url, key, "Bearer good-grace");
      expect(retry.headers.get("idempotent-replayed")).toBe("true");
      expect(await retry.json()).toEqual({ id: 2, owner: "grace" });
      expect(calls()).toBe(3);
    });
  });

  it("records nothing for refused credentials, so a 401 is never replayed", async () => {
    const { app, store, calls } = scopedApp();
    await withServer(app, async (url) => {
      const key = randomUUID();
      expect((await send(url, key, "Bearer forged")).status).toBe(401);
      expect(store.size()).toBe(0);
      const valid = await send(url, key, "Bearer good-ada");
      expect(valid.status).toBe(201);
      expect(valid.headers.get("idempotent-replayed")).toBeNull();
      expect(calls()).toBe(2);
    });
  });

  it("never replays an answer to a caller without the credentials it was given to", async () => {
    // A sign-in of the project's own: only the route checks it, and nothing records a principal before.
    const create = route("POST", "/api/v1/_test/orders", (request, response) => {
      if (request.get("Cookie") !== "session=ada") return void response.status(401).json({ error: "sign in" });
      response.status(201).json({ owner: "ada" });
    });
    const { app } = buildApp({ idempotency: createMemoryIdempotencyStore(), middleware: [create] });
    await withServer(app, async (url) => {
      const key = randomUUID();
      const ask = (headers: Record<string, string>) =>
        fetch(`${url}/api/v1/_test/orders`, { method: "POST", headers: { "Idempotency-Key": key, ...headers } });
      expect((await ask({ Cookie: "session=ada" })).status).toBe(201);
      expect((await ask({ Cookie: "session=ada" })).headers.get("idempotent-replayed")).toBe("true");
      expect((await ask({})).status).toBe(401);
      expect((await ask({ Cookie: "session=grace" })).status).toBe(401);
    });
  });

  it("scopes by principal id, then by the credentials, and to anonymous without any", () => {
    const response = (locals: Record<string, unknown>) => ({ locals }) as unknown as Response;
    const from = (headers: Record<string, string>) => ({ get: (name: string) => headers[name] }) as unknown as Request;
    const request = from({});
    expect(principalScope(from({ Cookie: "session=ada" }), response({ principal: { id: "u1" } }))).toBe("principal:u1");
    expect(principalScope(from({ Cookie: "session=ada" }), response({}))).toMatch(/^credential:[0-9a-f]{32}$/);
    expect(principalScope(from({ Authorization: "Bearer a" }), response({}))).not.toBe(
      principalScope(from({ Cookie: "Bearer a" }), response({})),
    );
    expect(principalScope(request, response({ principal: { id: "u1" } }))).toBe("principal:u1");
    expect(principalScope(request, response({}))).toBe("anonymous");
    expect(principalScope(request, response({ authenticationFailed: true }))).toBeUndefined();
  });
});
