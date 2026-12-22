import { Router, type Request, type RequestHandler } from "express";
import type { HttpMetrics } from "../../platform/metrics.js";

/** Where Prometheus scrapes, as on the Go and Django services and in ops/prometheus and k8s. */
export const METRICS_PATH = "/metrics";

/**
 * The route template a request matched (`/api/v1/orders/:id`), or "unmatched"
 * for a 404. Never the raw path: ids and probes in paths would create a new
 * time series per request.
 */
export function routeTemplate(request: Request): string {
  const route = request.route as { path?: unknown } | undefined;
  if (!route || typeof route.path !== "string") return "unmatched";
  return `${request.baseUrl}${route.path}` || "/";
}

/**
 * Counts every request and observes its latency when the response finishes
 * (or the client goes away). src/app.ts registers it first, before the health
 * probes, so they are counted too.
 */
export function requestMetrics(metrics: HttpMetrics): RequestHandler {
  return (request, response, next) => {
    const started = process.hrtime.bigint();
    let recorded = false;
    const record = () => {
      if (recorded) return;
      recorded = true;
      metrics.observe({
        method: request.method,
        route: routeTemplate(request),
        status: response.statusCode,
        durationSeconds: Number(process.hrtime.bigint() - started) / 1e9,
      });
    };
    response.on("finish", record);
    response.on("close", record);
    next();
  };
}

/** GET /metrics in the Prometheus text format. It is unauthenticated, as on the other stacks: keep it off the public edge. */
export function createMetricsRouter(metrics: HttpMetrics): Router {
  const router = Router({ strict: true, caseSensitive: true });
  router.get(METRICS_PATH, async (_request, response) => {
    response.setHeader("Cache-Control", "no-store");
    response.type(metrics.registry.contentType).send(await metrics.registry.metrics());
  });
  return router;
}
