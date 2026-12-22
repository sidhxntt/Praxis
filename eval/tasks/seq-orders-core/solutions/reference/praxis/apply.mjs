// The sequence's reference is the state the repository is in after all eight
// steps: the module files replaced by the version that has every change, the
// quota as a setting in config/, and the shared rate-limit middleware able to
// count per user instead of per address.

export default async function apply({ helpers }) {
  helpers.replace(
    "src/http/middleware/rate-limit.ts",
    `import type { RequestHandler } from "express";`,
    `import type { Request, RequestHandler, Response } from "express";`,
  );
  helpers.replace(
    "src/http/middleware/rate-limit.ts",
    `export interface RateLimiterOptions extends RateLimitConfig {
  /** Distinguishes the limiter's counters in a shared store ("global", "auth"). */
  name: string;
  store?: RateLimitStoreFactory;
}`,
    `export interface RateLimiterOptions extends RateLimitConfig {
  /** Distinguishes the limiter's counters in a shared store ("global", "auth"). */
  name: string;
  store?: RateLimitStoreFactory;
  /**
   * What the counters are kept per. The default is the client address
   * (req.ip); a route behind requireAuth counts per user instead.
   */
  keyGenerator?: (request: Request, response: Response) => string;
}`,
  );
  helpers.replace(
    "src/http/middleware/rate-limit.ts",
    `    store: (options.store ?? memoryRateLimitStore)(options.name),`,
    `    store: (options.store ?? memoryRateLimitStore)(options.name),
    ...(options.keyGenerator === undefined ? {} : { keyGenerator: options.keyGenerator }),`,
  );

  helpers.insertBefore(
    "src/config/index.ts",
    "// @praxis:config",
    `ORDER_CREATE_LIMIT: withDefault(integer(1, 1_000_000), 60),`,
  );
  helpers.insertBefore(
    "src/config/index.ts",
    "// @praxis:config-shape",
    `/** Orders (src/modules/orders): how many a user may create per minute. */
orders: { createLimitPerMinute: number };`,
  );
  helpers.insertBefore(
    "src/config/index.ts",
    "// @praxis:config-values",
    `orders: { createLimitPerMinute: env.ORDER_CREATE_LIMIT },`,
  );

  return { note: "cumulative: the state after step 8" };
}
