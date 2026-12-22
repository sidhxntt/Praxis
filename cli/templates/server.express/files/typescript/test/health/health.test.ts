import { describe, expect, it } from "vitest";
import { createRuntimeState, probeLiveness } from "../../src/http/health.js";
import { buildApp, withServer } from "../support/app.js";

const healthy = { name: "database", check: async () => undefined };
const failing = {
  name: "database",
  check: async () => {
    throw new Error("connection refused");
  },
};

async function get(url: string, path: string) {
  const response = await fetch(`${url}${path}`);
  return { status: response.status, body: await response.json(), headers: response.headers };
}

describe("health probes", () => {
  it("live answers 200 {status: ok}", async () => {
    await withServer(buildApp().app, async (url) => {
      expect(await get(url, "/api/v1/health/live")).toMatchObject({ status: 200, body: { status: "ok" } });
    });
  });

  it("ready answers 200 when every check passes and 503 {status: unavailable} when one fails", async () => {
    await withServer(buildApp({ checks: [healthy] }).app, async (url) => {
      expect(await get(url, "/api/v1/health/ready")).toMatchObject({ status: 200, body: { status: "ready" } });
    });
    await withServer(buildApp({ checks: [healthy, failing] }).app, async (url) => {
      const ready = await get(url, "/api/v1/health/ready");
      expect(ready.status).toBe(503);
      expect(ready.body).toEqual({ status: "unavailable" });
      // Liveness does not depend on dependencies.
      expect((await get(url, "/api/v1/health/live")).status).toBe(200);
    });
  });

  it("ready fails when a check hangs past HEALTH_CHECK_TIMEOUT_MS", async () => {
    const hanging = { name: "database", check: () => new Promise<void>(() => undefined) };
    await withServer(buildApp({ checks: [hanging], env: { HEALTH_CHECK_TIMEOUT_MS: "50" } }).app, async (url) => {
      expect((await get(url, "/api/v1/health/ready")).status).toBe(503);
    });
  });

  it("ready and startup are 503 before startup finishes; ready is 503 while shutting down", async () => {
    const state = createRuntimeState();
    await withServer(buildApp({ state, checks: [healthy] }).app, async (url) => {
      expect(await get(url, "/api/v1/health/startup")).toMatchObject({ status: 503, body: { status: "unavailable" } });
      expect((await get(url, "/api/v1/health/ready")).status).toBe(503);
      state.started = true;
      expect(await get(url, "/api/v1/health/startup")).toMatchObject({ status: 200, body: { status: "ready" } });
      expect((await get(url, "/api/v1/health/ready")).status).toBe(200);
      state.shuttingDown = true;
      expect((await get(url, "/api/v1/health/ready")).status).toBe(503);
      expect((await get(url, "/api/v1/health/live")).status).toBe(200);
    });
  });

  it("matches the paths exactly: no trailing slash, no other case", async () => {
    await withServer(buildApp().app, async (url) => {
      expect((await get(url, "/api/v1/health/live/")).status).toBe(404);
      expect((await get(url, "/api/v1/Health/live")).status).toBe(404);
    });
  });

  it("runs before every other middleware: no rate limit, no request ID, not cached", async () => {
    await withServer(buildApp({ env: { RATE_LIMIT_MAX: "1" } }).app, async (url) => {
      for (let i = 0; i < 5; i += 1) {
        const live = await get(url, "/api/v1/health/live");
        expect(live.status).toBe(200);
        expect(live.headers.get("x-request-id")).toBeNull();
        expect(live.headers.get("cache-control")).toBe("no-store");
      }
    });
  });

  it("the container healthcheck probe exits 0 against a live server and 1 otherwise", async () => {
    await withServer(buildApp().app, async (url) => {
      const port = Number(new URL(url).port);
      expect(await probeLiveness({ host: undefined, port })).toBe(0);
    });
    expect(await probeLiveness({ host: "127.0.0.1", port: 1 }, 500)).toBe(1);
  });
});
