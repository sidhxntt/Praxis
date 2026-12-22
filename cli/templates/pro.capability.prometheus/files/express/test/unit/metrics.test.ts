import { Registry } from "@prometheus-io/client";
import express, { Router } from "express";
import { describe, expect, it } from "vitest";
import { createMetricsRouter, requestMetrics } from "../../src/http/middleware/metrics.js";
import { createHttpMetrics, createProcessMetrics } from "../../src/platform/metrics.js";
import { buildApp, withServer } from "../support/app.js";

async function scrape(url: string): Promise<string> {
  const response = await fetch(`${url}/metrics`);
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toMatch(/^text\/plain/);
  return response.text();
}

describe("GET /metrics", () => {
  it("counts the health probes by route template", async () => {
    await withServer(buildApp().app, async (url) => {
      expect((await fetch(`${url}/api/v1/health/live`)).status).toBe(200);
      const text = await scrape(url);
      expect(text).toMatch(/^http_requests_total\{method="GET",route="\/api\/v1\/health\/live",status="200"\} \d+$/m);
      expect(text).toMatch(/^http_request_duration_seconds_bucket\{le="0\.005",method="GET",route="\/api\/v1\/health\/live"\} \d+$/m);
    });
  });

  it("labels unmatched requests as unmatched, never with their raw path", async () => {
    await withServer(buildApp().app, async (url) => {
      expect((await fetch(`${url}/api/v1/_test/metrics-probe-12345`)).status).toBe(404);
      const text = await scrape(url);
      expect(text).toMatch(/^http_requests_total\{method="GET",route="unmatched",status="404"\} \d+$/m);
      expect(text).not.toContain("metrics-probe-12345");
    });
  });
});

describe("requestMetrics", () => {
  it("labels a request with the full template of the route it matched, through nested routers", async () => {
    const metrics = createHttpMetrics(new Registry());
    const orders = Router();
    orders.get("/:id", (_request, response) => {
      response.json({ ok: true });
    });
    const api = Router();
    api.use("/orders", orders);
    const app = express();
    app.use(requestMetrics(metrics));
    app.use(createMetricsRouter(metrics));
    app.use("/api/v1", api);
    await withServer(app, async (url) => {
      expect((await fetch(`${url}/api/v1/orders/42`)).status).toBe(200);
      const text = await scrape(url);
      expect(text).toMatch(/^http_requests_total\{method="GET",route="\/api\/v1\/orders\/:id",status="200"\} 1$/m);
      expect(text).not.toContain("/orders/42");
    });
  });

  it("labels a route's errors with the same full template as its successes", async () => {
    const metrics = createHttpMetrics(new Registry());
    const orders = Router();
    orders.get("/async/:id", async () => {
      throw new Error("boom");
    });
    orders.get("/:id", () => {
      throw new Error("boom");
    });
    const account = Router();
    account.get("/me", (request, response, next) => {
      if (!request.get("authorization")) {
        next(Object.assign(new Error("unauthenticated"), { status: 401 }));
        return;
      }
      response.json({ ok: true });
    });
    const api = Router();
    api.use("/orders", orders);
    api.use(account);
    const app = express();
    app.use(requestMetrics(metrics));
    app.use(createMetricsRouter(metrics));
    app.use("/api/v1", api);
    app.use(((error, _request, response, _next) => {
      response.status((error as { status?: number }).status ?? 500).json({ error: "failed" });
    }) as express.ErrorRequestHandler);
    await withServer(app, async (url) => {
      expect((await fetch(`${url}/api/v1/orders/42`)).status).toBe(500);
      expect((await fetch(`${url}/api/v1/orders/async/42`)).status).toBe(500);
      expect((await fetch(`${url}/api/v1/me`)).status).toBe(401);
      expect((await fetch(`${url}/api/v1/me`, { headers: { Authorization: "Bearer x" } })).status).toBe(200);
      const text = await scrape(url);
      expect(text).toMatch(/^http_requests_total\{method="GET",route="\/api\/v1\/orders\/:id",status="500"\} 1$/m);
      expect(text).toMatch(/^http_requests_total\{method="GET",route="\/api\/v1\/orders\/async\/:id",status="500"\} 1$/m);
      expect(text).toMatch(/^http_requests_total\{method="GET",route="\/api\/v1\/me",status="401"\} 1$/m);
      expect(text).toMatch(/^http_requests_total\{method="GET",route="\/api\/v1\/me",status="200"\} 1$/m);
      expect(text).not.toMatch(/route="\/(:id|me|async\/:id)"/);
    });
  });

  it("adds the Node.js process metrics once the lifecycle starts them, and only once", async () => {
    const metrics = createHttpMetrics(new Registry());
    await createProcessMetrics(metrics).start!();
    await createProcessMetrics(metrics).start!();
    const text = await metrics.registry.metrics();
    expect(text).toContain("process_cpu_user_seconds_total");
    expect(text).toContain("nodejs_eventloop_lag_seconds");
  });
});
