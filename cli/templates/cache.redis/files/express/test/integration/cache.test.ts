import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createCache, redisRateLimitStore, type CacheAdapter } from "../../src/platform/cache.js";
import { createLogger } from "../../src/platform/logger.js";
import { buildApp, readError, withServer } from "../support/app.js";
import { integrationConfig } from "./support.js";

// Like DATABASE_URL, a missing Redis fails the run instead of skipping it.
if (!process.env.REDIS_URL) {
  throw new Error("The redis-cache integration tests need REDIS_URL, for example: docker run -d -p 6379:6379 redis:8.8.6-alpine");
}

let cache: CacheAdapter;

beforeAll(async () => {
  cache = createCache(integrationConfig({ REDIS_URL: process.env.REDIS_URL! }).redis, createLogger({ level: "silent", service: "test" }));
  await cache.start!();
});

afterAll(async () => {
  await cache?.stop!();
});

describe("Redis cache adapter", () => {
  it("answers the readiness check and stores values with an expiry", async () => {
    await expect(cache.check()).resolves.toBeUndefined();
    const key = `test:${randomUUID()}`;
    await cache.set(key, "value", 60);
    expect(await cache.get(key)).toBe("value");
    expect(await cache.client.ttl(key)).toBeGreaterThan(0);
    await cache.delete(key);
    expect(await cache.get(key)).toBeNull();
  });

  it("keeps rate-limit counters in Redis, shared by every app instance", async () => {
    const store = redisRateLimitStore(cache, `test:${randomUUID()}:`);
    const env = { RATE_LIMIT_MAX: "2", RATE_LIMIT_WINDOW_MS: "60000" };
    const first = buildApp({ env, rateLimitStore: store });
    const second = buildApp({ env, rateLimitStore: store });
    const statuses: number[] = [];
    for (const { app } of [first, second, first]) {
      await withServer(app, async (base) => {
        const response = await fetch(`${base}/api/v1/_test/not-a-route`);
        statuses.push(response.status);
        if (response.status === 429) expect((await readError(response)).code).toBe("rate_limited");
      });
    }
    // Two instances, one limit: the third request is over it whichever instance serves it.
    expect(statuses).toEqual([404, 404, 429]);
  });
});
