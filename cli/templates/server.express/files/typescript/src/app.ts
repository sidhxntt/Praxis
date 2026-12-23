import express, { type Express, type RequestHandler } from "express";
import type { AppConfig } from "./config/index.js";
import { createHealthRouter, type ReadinessCheck, type RuntimeState } from "./http/health.js";
import { accessLog } from "./http/middleware/access-log.js";
import { jsonBody } from "./http/middleware/body-limit.js";
import { corsPolicy } from "./http/middleware/cors.js";
import { errorHandler, notFound } from "./http/middleware/error-handler.js";
import { idempotency } from "./http/middleware/idempotency.js";
import { rateLimiter, type RateLimitStoreFactory } from "./http/middleware/rate-limit.js";
import { requestId } from "./http/middleware/request-id.js";
import { securityHeaders } from "./http/middleware/security-headers.js";
import { createApiRouter, type ApiDependencies } from "./http/router.js";
import type { IdempotencyStore } from "./platform/idempotency.js";
import type { Logger } from "./platform/logger.js";

export const API_PREFIX = "/api/v1";
/** Routes under this prefix get the stricter AUTH_RATE_LIMIT_* limit as well as the global one. */
export const AUTH_PREFIX = `${API_PREFIX}/auth`;

export interface AppDependencies {
  config: AppConfig;
  logger: Logger;
  /** Startup/shutdown state and the readiness checks behind /api/v1/health/ready. */
  health: { state: RuntimeState; checks: ReadinessCheck[] };
  idempotency: IdempotencyStore;
  /** Where rate-limit counters live; this process's memory when omitted. */
  rateLimitStore?: RateLimitStoreFactory;
  /**
   * The auth provider's identify step (src/http/middleware/auth.ts), when auth
   * is selected: it records the principal of valid credentials and never
   * refuses a request (routes refuse with requireAuth). It runs right before
   * Idempotency-Key, which scopes keys to that principal.
   */
  authenticate?: RequestHandler;
  /** Middleware from capabilities (the middleware anchor in src/server.ts), run before the API routes. */
  middleware?: RequestHandler[];
  /** What module routers receive. */
  api: ApiDependencies;
}

/**
 * Builds the Express application without listening or connecting to anything,
 * so tests build it with fakes. The order is the contract:
 *
 *   1. health probes (before everything, so they never depend on the rest)
 *   2. request ID → access log → security headers → CORS
 *   3. rate limits (global, then the stricter auth limit) → JSON body limit
 *      → authenticate (when auth is selected) → Idempotency-Key, scoped to the principal
 *   4. capability middleware
 *   5. /api/v1 routes → 404 → error envelope
 */
export function createApp(deps: AppDependencies): Express {
  const { config, logger } = deps;
  const app = express();
  app.disable("x-powered-by");
  // /api/v1/health/live/ is not /api/v1/health/live: paths match exactly on every stack.
  app.set("strict routing", true);
  app.set("case sensitive routing", true);
  app.set("trust proxy", config.http.trustedProxies);

  app.use(createHealthRouter({ ...deps.health, timeoutMs: config.health.checkTimeoutMs, logger }));

  app.use(requestId(logger));
  app.use(accessLog());
  app.use(securityHeaders({ isProduction: config.isProduction }));
  app.use(corsPolicy(config.cors.origins));
  app.use(rateLimiter({ name: "global", ...config.rateLimit.global, store: deps.rateLimitStore }));
  app.use(AUTH_PREFIX, rateLimiter({ name: "auth", ...config.rateLimit.auth, store: deps.rateLimitStore }));
  app.use(jsonBody(config.http.bodyLimitBytes));
  if (deps.authenticate) app.use(deps.authenticate);
  app.use(
    idempotency({
      store: deps.idempotency,
      ttlSeconds: config.idempotency.ttlSeconds,
      lockSeconds: config.idempotency.lockSeconds,
    }),
  );
  for (const middleware of deps.middleware ?? []) app.use(middleware);

  app.use(API_PREFIX, createApiRouter(deps.api));

  app.use(notFound());
  app.use(errorHandler({ logger, isProduction: config.isProduction }));
  return app;
}
