import { Router, type Response } from "express";
import type { ListenAddress } from "../config/index.js";
import { withTimeout } from "../platform/lifecycle.js";
import type { Logger } from "../platform/logger.js";

/**
 * The three probes, identical on every Praxis stack (no trailing slash):
 *
 *   GET /api/v1/health/live     200 {"status":"ok"} while the process runs
 *   GET /api/v1/health/ready    200 {"status":"ready"}, or 503 {"status":"unavailable"}
 *                               when a dependency check fails, before startup
 *                               finishes or while shutting down
 *   GET /api/v1/health/startup  200 {"status":"ready"} once startup has finished,
 *                               503 {"status":"unavailable"} until then
 *
 * src/app.ts mounts them before every other middleware, so they never depend
 * on authentication, rate limits or a module.
 */
export const HEALTH_PATHS = {
  live: "/api/v1/health/live",
  ready: "/api/v1/health/ready",
  startup: "/api/v1/health/startup",
} as const;

/** What the composition root knows about the process: started, and whether it is shutting down. */
export interface RuntimeState {
  started: boolean;
  shuttingDown: boolean;
}

export function createRuntimeState(): RuntimeState {
  return { started: false, shuttingDown: false };
}

export interface ReadinessCheck {
  /** Named in the log line when the check fails ("database", "cache"). */
  name: string;
  check(): Promise<void>;
}

export interface HealthOptions {
  state: RuntimeState;
  checks: ReadinessCheck[];
  /** Longest a check may take before it counts as failed. */
  timeoutMs: number;
  logger: Logger;
}

export function createHealthRouter(options: HealthOptions): Router {
  const { state, checks, timeoutMs, logger } = options;
  const router = Router({ strict: true, caseSensitive: true });

  const send = (response: Response, status: 200 | 503, body: { status: "ok" | "ready" | "unavailable" }) => {
    response.setHeader("Cache-Control", "no-store");
    response.status(status).json(body);
  };

  router.get(HEALTH_PATHS.live, (_request, response) => {
    send(response, 200, { status: "ok" });
  });

  router.get(HEALTH_PATHS.ready, async (_request, response) => {
    if (!state.started || state.shuttingDown) {
      send(response, 503, { status: "unavailable" });
      return;
    }
    const results = await Promise.allSettled(
      checks.map((item) => withTimeout(item.check(), timeoutMs, `readiness check ${item.name}`)),
    );
    const failed = results.flatMap((result, index) => (result.status === "rejected" ? [{ name: checks[index]!.name, error: result.reason as unknown }] : []));
    if (failed.length > 0) {
      for (const failure of failed) logger.warn({ check: failure.name, err: failure.error }, "readiness check failed");
      send(response, 503, { status: "unavailable" });
      return;
    }
    send(response, 200, { status: "ready" });
  });

  router.get(HEALTH_PATHS.startup, (_request, response) => {
    if (state.started) send(response, 200, { status: "ready" });
    else send(response, 503, { status: "unavailable" });
  });

  return router;
}

/**
 * The container HEALTHCHECK (`node dist/server.js healthcheck`): asks this
 * process's own live probe over loopback and resolves to the exit code.
 */
export async function probeLiveness(address: ListenAddress, timeoutMs = 2_000): Promise<number> {
  const host = !address.host || address.host === "0.0.0.0" || address.host === "::" ? "127.0.0.1" : address.host;
  const url = new URL(HEALTH_PATHS.live, `http://${host.includes(":") ? `[${host}]` : host}:${address.port}`);
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(timeoutMs) });
    return response.status === 200 ? 0 : 1;
  } catch {
    return 1;
  }
}
