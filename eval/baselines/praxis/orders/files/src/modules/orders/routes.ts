import { Router } from "express";
import { principalOf, requireAuth, type AuthConfig } from "../../http/middleware/auth.js";
import { parse } from "../../http/validation.js";
import { createOrderSchema, updateOrderSchema } from "./schemas.js";
import type { OrdersService } from "./service.js";

/**
 * Transport only: parse and validate, call the service, map the result.
 *
 *   GET    /api/v1/orders/stats   200 { count, totalCents }   (public)
 *   POST   /api/v1/orders         201 order
 *   GET    /api/v1/orders         200 { items }
 *   GET    /api/v1/orders/:id     200 order
 *   PATCH  /api/v1/orders/:id     200 order
 *   DELETE /api/v1/orders/:id     204
 *
 * /orders/stats is registered before /orders/:id, or it would be read as an id.
 * The module carries the full base path and src/http/router.ts mounts it with
 * `router.use(createOrdersRouter(deps))`, as `praxiflow add resource` does.
 */
export function createOrdersRoutes(service: OrdersService, config: AuthConfig): Router {
  const router = Router({ strict: true, caseSensitive: true });

  // @praxis:endpoints

  router.get("/orders/stats", (_request, response) => {
    response.json(service.stats());
  });

  router.post("/orders", requireAuth(config), (request, response) => {
    response.status(201).json(service.create(principalOf(response).id, parse(createOrderSchema, request.body)));
  });

  router.get("/orders", requireAuth(config), (_request, response) => {
    response.json({ items: service.list(principalOf(response).id) });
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
