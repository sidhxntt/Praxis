import { Router } from "express";
import type { AppConfig } from "../../config/index.js";
import { principalOf, requireAuth, type AuthConfig } from "../../http/middleware/auth.js";
import { rateLimiter } from "../../http/middleware/rate-limit.js";
import { parsePageRequest } from "../../http/pagination.js";
import { parse } from "../../http/validation.js";
import { createOrderSchema, listOrdersQuerySchema, orderCursorSchema, updateOrderSchema } from "./schemas.js";
import type { OrdersService } from "./service.js";

/**
 * Transport only: parse and validate, call the service, map the result.
 *
 *   GET    /api/v1/orders/stats        200 { count, totalCents }  (the caller's own)
 *   POST   /api/v1/orders              201 order                  (quota per user)
 *   GET    /api/v1/orders              200 { items, nextCursor }  (?limit=&cursor=&status=)
 *   GET    /api/v1/orders/:id/receipt  200 receipt
 *   POST   /api/v1/orders/:id/cancel   200 order
 *   GET    /api/v1/orders/:id          200 order
 *   PATCH  /api/v1/orders/:id          200 order
 *   DELETE /api/v1/orders/:id          204
 *
 * Fixed paths are registered before /orders/:id, or they would be read as ids.
 */
export function createOrdersRoutes(service: OrdersService, config: AuthConfig, orders: AppConfig["orders"]): Router {
  const router = Router({ strict: true, caseSensitive: true });

  // Counted per signed-in user, so one customer cannot use up another's allowance.
  const createQuota = rateLimiter({
    name: "orders-create",
    windowMs: 60_000,
    limit: orders.createLimitPerMinute,
    keyGenerator: (_request, response) => principalOf(response).id,
  });

  router.get("/orders/stats", requireAuth(config), (_request, response) => {
    response.json(service.stats(principalOf(response).id));
  });

  router.post("/orders", requireAuth(config), createQuota, (request, response) => {
    response.status(201).json(service.create(principalOf(response).id, parse(createOrderSchema, request.body)));
  });

  router.get("/orders", requireAuth(config), (request, response) => {
    response.json(service.list(
      principalOf(response).id,
      parsePageRequest(request.query, orderCursorSchema),
      parse(listOrdersQuerySchema, { status: request.query.status }),
    ));
  });

  router.get("/orders/:id/receipt", requireAuth(config), (request, response) => {
    response.json(service.receipt(principalOf(response).id, String(request.params.id)));
  });

  router.post("/orders/:id/cancel", requireAuth(config), (request, response) => {
    response.json(service.cancel(principalOf(response).id, String(request.params.id)));
  });

  router.get("/orders/:id", requireAuth(config), (request, response) => {
    response.json(service.get(principalOf(response).id, String(request.params.id)));
  });

  router.patch("/orders/:id", requireAuth(config), (request, response) => {
    response.json(service.update(principalOf(response).id, String(request.params.id), parse(updateOrderSchema, request.body)));
  });

  router.delete("/orders/:id", requireAuth(config), (request, response) => {
    service.remove(principalOf(response).id, String(request.params.id));
    response.status(204).end();
  });

  return router;
}
