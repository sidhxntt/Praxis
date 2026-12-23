import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DatabaseAdapter } from "../../src/platform/database.js";
import { createIdempotencyStore, type IdempotencyStore } from "../../src/platform/idempotency.js";
import { buildApp, readError, route, withServer } from "../support/app.js";
import { connect } from "./support.js";

let database: DatabaseAdapter;
let store: IdempotencyStore;

beforeAll(async () => {
  database = await connect();
  store = createIdempotencyStore(database.client);
});

afterAll(async () => {
  if (database) await database.client.$executeRaw`DELETE FROM idempotency_keys WHERE scope LIKE 'test-%'`;
  await database?.stop!();
});

const input = (overrides: Partial<{ scope: string; key: string; fingerprint: string; ttlSeconds: number; lockSeconds: number }> = {}) => ({
  scope: `test-${randomUUID()}`,
  key: randomUUID(),
  fingerprint: "a".repeat(64),
  ttlSeconds: 3_600,
  lockSeconds: 30,
  ...overrides,
});

describe("PostgreSQL idempotency store", () => {
  it("claims a key once, then replays the stored response", async () => {
    const request = input();
    expect(await store.begin(request)).toEqual({ kind: "started" });
    expect(await store.begin(request)).toEqual({ kind: "in_progress" });
    await store.complete({ ...request, response: { status: 201, body: '{"id":1}', contentType: "application/json; charset=utf-8" } });
    expect(await store.begin(request)).toEqual({
      kind: "replay",
      response: { status: 201, body: '{"id":1}', contentType: "application/json; charset=utf-8" },
    });
  });

  it("reports a different request under the same key as a mismatch", async () => {
    const request = input();
    await store.begin(request);
    expect(await store.begin({ ...request, fingerprint: "b".repeat(64) })).toEqual({ kind: "mismatch" });
  });

  it("lets exactly one of many concurrent requests claim a key", async () => {
    const request = input();
    const results = await Promise.all(Array.from({ length: 10 }, () => store.begin(request)));
    expect(results.filter((result) => result.kind === "started")).toHaveLength(1);
    expect(results.filter((result) => result.kind === "in_progress")).toHaveLength(9);
  });

  it("frees a released key and lets a retry take over a crashed request after its lock expires", async () => {
    const released = input();
    await store.begin(released);
    await store.release(released);
    expect(await store.begin(released)).toEqual({ kind: "started" });

    const crashed = input({ lockSeconds: 1 });
    await store.begin(crashed);
    expect(await store.begin(crashed)).toEqual({ kind: "in_progress" });
    await new Promise((resolve) => setTimeout(resolve, 1_200));
    expect(await store.begin(crashed)).toEqual({ kind: "started" });
  });

  it("forgets keys after their TTL and purges expired rows", async () => {
    const request = input();
    await store.begin(request);
    await store.complete({ ...request, response: { status: 200, body: "", contentType: null } });
    await database.client.$executeRaw`UPDATE idempotency_keys SET expires_at = now() - interval '1 second' WHERE scope = ${request.scope}`;
    expect(await store.purgeExpired()).toBeGreaterThanOrEqual(1);
    expect(await store.begin({ ...request, fingerprint: "c".repeat(64) })).toEqual({ kind: "started" });
  });
});

describe("Idempotency-Key over HTTP with the PostgreSQL store", () => {
  it("replays a retried POST and refuses a reused key for another body", async () => {
    let created = 0;
    const create = route("POST", "/api/v1/_test/payments", (request, response) => {
      created += 1;
      response.status(201).json({ id: created, amount: request.body.amount });
    });
    const { app } = buildApp({ idempotency: store, middleware: [create] });
    await withServer(app, async (url) => {
      const key = randomUUID();
      const send = (amount: number) =>
        fetch(`${url}/api/v1/_test/payments`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "Idempotency-Key": key },
          body: JSON.stringify({ amount }),
        });
      const first = await send(100);
      const retry = await send(100);
      expect(first.status).toBe(201);
      expect(retry.status).toBe(201);
      expect(retry.headers.get("idempotent-replayed")).toBe("true");
      expect(await retry.json()).toEqual(await first.json());
      const conflict = await send(250);
      expect(conflict.status).toBe(409);
      expect((await readError(conflict)).code).toBe("idempotency_key_reused");
      expect(created).toBe(1);
    });
    await database.client.$executeRaw`DELETE FROM idempotency_keys WHERE scope = 'anonymous'`;
  });
});
