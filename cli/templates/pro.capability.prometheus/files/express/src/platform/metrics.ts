import { collectDefaultMetrics, Counter, Histogram, Registry } from "@prometheus-io/client";
import type { LifecycleComponent } from "./lifecycle.js";

/**
 * The Prometheus metrics this process exposes at GET /metrics: the HTTP
 * request counter and latency histogram (the same names and labels as the Go
 * and Django services), plus Node.js's process metrics once the lifecycle has
 * started. One registry per process, like Go's promauto: metrics are cheap to
 * create and must not be registered twice.
 */

/** The methods counted by name; anything else is OTHER, so a client cannot create unbounded series. */
const COUNTED_METHODS = new Set(["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]);

export interface HttpMetrics {
  readonly registry: Registry;
  /** Records one finished request. `route` is the route template, never the raw path. */
  observe(request: { method: string; route: string; status: number; durationSeconds: number }): void;
}

export function createHttpMetrics(registry = new Registry()): HttpMetrics {
  const requests = new Counter({
    name: "http_requests_total",
    help: "HTTP requests by method, route template and status code.",
    labelNames: ["method", "route", "status"] as const,
    registers: [registry],
  });
  const duration = new Histogram({
    name: "http_request_duration_seconds",
    help: "HTTP request latency by method and route template.",
    labelNames: ["method", "route"] as const,
    // Prometheus's default buckets, as the Go client uses.
    buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5, 10],
    registers: [registry],
  });
  return {
    registry,
    observe({ method, route, status, durationSeconds }) {
      const label = COUNTED_METHODS.has(method) ? method : "OTHER";
      requests.inc({ method: label, route, status: String(status) });
      duration.observe({ method: label, route }, durationSeconds);
    },
  };
}

/** The process's metrics, shared by the HTTP middleware (src/app.ts) and the lifecycle component. */
export const httpMetrics = createHttpMetrics();

/** Registries that already collect the process metrics; a metric cannot be registered twice. */
const collecting = new WeakSet<Registry>();

/**
 * Adds Node.js's process and runtime metrics (CPU, memory, event loop lag,
 * garbage collection) to the registry when the lifecycle starts. They are
 * read on each scrape, so there is nothing to stop.
 */
export function createProcessMetrics(metrics: HttpMetrics = httpMetrics): LifecycleComponent {
  return {
    name: "metrics",
    async start() {
      if (collecting.has(metrics.registry)) return;
      collectDefaultMetrics({ register: metrics.registry });
      collecting.add(metrics.registry);
    },
  };
}
