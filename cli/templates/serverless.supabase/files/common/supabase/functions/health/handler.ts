// health: a public liveness check, rate-limited per hashed client IP.
// Logic only: dependencies arrive as arguments; nothing here reads the
// environment or starts a server.

import type { RateLimitPolicy } from "../_shared/config.ts";
import { assertMethod, corsHeaders, errorResponse, HttpError, json, preflight } from "../_shared/http.ts";
import type { Logger } from "../_shared/observability.ts";
import { clientIp, enforceRateLimit, type RateLimiter } from "../_shared/rate_limit.ts";

export const RATE_LIMIT_POLICY_KEY = "health";

export interface HealthDeps {
  allowedOrigins: readonly string[];
  rateLimiter: RateLimiter;
  rateLimitSecret: string;
  rateLimitPolicy: RateLimitPolicy;
  logger: Logger;
}

export async function handleHealth(request: Request, deps: HealthDeps): Promise<Response> {
  const { logger } = deps;
  const cors = corsHeaders(request, deps.allowedOrigins);
  const answeredPreflight = preflight(request, deps.allowedOrigins);
  if (answeredPreflight) return answeredPreflight;

  try {
    assertMethod(request, ["GET", "HEAD"]);

    try {
      await enforceRateLimit({
        limiter: deps.rateLimiter,
        secret: deps.rateLimitSecret,
        policyKey: RATE_LIMIT_POLICY_KEY,
        policy: deps.rateLimitPolicy,
        parts: [clientIp(request)],
      });
    } catch (error) {
      if (error instanceof HttpError) throw error;
      // A liveness probe must not fail because the limiter's database is
      // unreachable: answer, and leave a warning for the logs.
      logger.warn("rate_limit_unavailable", { error });
    }

    logger.info("health_ok", { status: 200 });
    cors.set("x-request-id", logger.requestId);
    return json({ status: "ok" }, 200, cors);
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    logger.log(status >= 500 ? "error" : "warn", "request_failed", {
      status,
      code: error instanceof HttpError ? error.code : "internal_error",
      ...(status >= 500 ? { error } : {}),
    });
    return errorResponse(error, logger.requestId, cors);
  }
}
