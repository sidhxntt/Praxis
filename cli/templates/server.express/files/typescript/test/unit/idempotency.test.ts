import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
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
      expect((await readError(reused))).toMatchObject({ status: 409, code: "idempotency_key_reused" });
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
      await new Promise<void>((resolve) => { release = resolve; });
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
