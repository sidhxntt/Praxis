// @praxis:public Liveness check for uptime monitors; it reads nothing private and is rate-limited per hashed client IP.
//
// Transport only: reads configuration, wires dependencies and hands the
// request to handler.ts. Deno.serve runs only when this file is the entry
// point, so tests import createServer without starting a server.

import {
  ConfigError,
  denoEnv,
  type EnvSource,
  loadPlatformConfig,
  rateLimitPolicy,
  requireEnv,
} from "../_shared/config.ts";
import { serviceClient } from "../_shared/clients.ts";
import { errorResponse, HttpError } from "../_shared/http.ts";
import { createLogger, type LogSink, requestIdFrom } from "../_shared/observability.ts";
import { databaseRateLimiter, type RateLimiter, type RpcCall } from "../_shared/rate_limit.ts";
import { handleHealth, type HealthDeps, RATE_LIMIT_POLICY_KEY } from "./handler.ts";

export const FUNCTION_NAME = "health";

export interface ServerOptions {
  sink?: LogSink;
  /** Replaces the database limiter (tests). */
  rateLimiter?: RateLimiter;
}

export function createServer(env: EnvSource, options: ServerOptions = {}): (request: Request) => Promise<Response> {
  let shared: Omit<HealthDeps, "logger"> | undefined;
  const load = (): Omit<HealthDeps, "logger"> => {
    if (shared) return shared;
    const config = loadPlatformConfig(env);
    const rateLimitSecret = requireEnv(env, "RATE_LIMIT_HASH_SECRET", { minLength: 32 });
    let rateLimiter = options.rateLimiter;
    if (!rateLimiter) {
      const client = serviceClient(config);
      const rpc: RpcCall = (fn, args) => client.rpc(fn, args);
      rateLimiter = databaseRateLimiter(rpc);
    }
    shared = {
      allowedOrigins: config.allowedOrigins,
      rateLimiter,
      rateLimitSecret,
      rateLimitPolicy: rateLimitPolicy(RATE_LIMIT_POLICY_KEY),
    };
    return shared;
  };

  return (request) => {
    const logger = createLogger({ fn: FUNCTION_NAME, requestId: requestIdFrom(request), sink: options.sink });
    let deps: Omit<HealthDeps, "logger">;
    try {
      deps = load();
    } catch (error) {
      logger.error("config_invalid", { key: error instanceof ConfigError ? error.key : "unknown" });
      return Promise.resolve(
        errorResponse(new HttpError(500, "misconfigured", "The function is not configured."), logger.requestId),
      );
    }
    return handleHealth(request, { ...deps, logger });
  };
}

if (import.meta.main) {
  Deno.serve(createServer(denoEnv()));
}
