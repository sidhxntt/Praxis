// The limit in the Praxis layout: the shared rate-limit middleware learns to
// count by something other than the client address, the setting goes through
// config/, and the orders module applies the limiter to its create route only.

export default async function apply({ helpers }) {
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
    `import type { RequestHandler } from "express";`,
    `import type { Request, RequestHandler, Response } from "express";`,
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

  helpers.replace(
    "src/modules/orders/index.ts",
    `export interface OrdersModuleDependencies {
  config: Pick<AppConfig, "auth">;
}

export function createOrdersRouter(deps: OrdersModuleDependencies): Router {
  return createOrdersRoutes(service, deps.config.auth);
}`,
    `export interface OrdersModuleDependencies {
  config: Pick<AppConfig, "auth" | "orders">;
}

export function createOrdersRouter(deps: OrdersModuleDependencies): Router {
  return createOrdersRoutes(service, deps.config.auth, deps.config.orders);
}`,
  );

  helpers.replace(
    "src/modules/orders/routes.ts",
    `import { principalOf, requireAuth, type AuthConfig } from "../../http/middleware/auth.js";`,
    `import type { AppConfig } from "../../config/index.js";
import { principalOf, requireAuth, type AuthConfig } from "../../http/middleware/auth.js";
import { rateLimiter } from "../../http/middleware/rate-limit.js";`,
  );
  helpers.replace(
    "src/modules/orders/routes.ts",
    `export function createOrdersRoutes(service: OrdersService, config: AuthConfig): Router {
  const router = Router({ strict: true, caseSensitive: true });`,
    `export function createOrdersRoutes(service: OrdersService, config: AuthConfig, orders: AppConfig["orders"]): Router {
  const router = Router({ strict: true, caseSensitive: true });

  // Counted per signed-in user, so one customer cannot use up another's allowance.
  const createLimit = rateLimiter({
    name: "orders-create",
    windowMs: 60_000,
    limit: orders.createLimitPerMinute,
    keyGenerator: (_request, response) => principalOf(response).id,
  });`,
  );
  helpers.replace(
    "src/modules/orders/routes.ts",
    `  router.post("/orders", requireAuth(config), (request, response) => {`,
    `  router.post("/orders", requireAuth(config), createLimit, (request, response) => {`,
  );
}
