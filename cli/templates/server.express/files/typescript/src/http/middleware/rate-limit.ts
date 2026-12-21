import type { RequestHandler } from "express";
import { MemoryStore, rateLimit, type AugmentedRequest, type Store } from "express-rate-limit";
import type { RateLimitConfig } from "../../config/index.js";
import { RateLimitedError } from "../errors.js";

/**
 * Where a limiter keeps its counters. The default keeps them in this process's
 * memory, which is right for one instance. With several instances, a shared
 * store makes the limit global: the redis-cache capability passes a factory
 * that returns a Redis store (the platform anchor in src/server.ts).
 */
export type RateLimitStoreFactory = (name: string) => Store;

export const memoryRateLimitStore: RateLimitStoreFactory = () => new MemoryStore();

export interface RateLimiterOptions extends RateLimitConfig {
  /** Distinguishes the limiter's counters in a shared store ("global", "auth"). */
  name: string;
  store?: RateLimitStoreFactory;
}

/**
 * Limits requests per client IP (req.ip, which honours TRUSTED_PROXIES) per
 * window. Responses carry the IETF RateLimit and RateLimit-Policy headers;
 * over the limit, the error handler answers 429 rate_limited with Retry-After.
 */
export function rateLimiter(options: RateLimiterOptions): RequestHandler {
  return rateLimit({
    windowMs: options.windowMs,
    limit: options.limit,
    identifier: options.name,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    store: (options.store ?? memoryRateLimitStore)(options.name),
    handler: (request, _response, next) => {
      const resetTime = (request as AugmentedRequest).rateLimit?.resetTime;
      const retryAfterMs = resetTime ? resetTime.getTime() - Date.now() : options.windowMs;
      next(new RateLimitedError(retryAfterMs / 1000));
    },
  });
}
