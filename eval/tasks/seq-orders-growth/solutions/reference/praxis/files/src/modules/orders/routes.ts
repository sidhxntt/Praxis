import { Router } from "express";
import { principalOf, requireAuth, type AuthConfig } from "../../http/middleware/auth.js";
import { parse } from "../../http/validation.js";
import { createOrderSchema, createOrdersSchema, listOrdersQuerySchema, updateOrderSchema } from "./schemas.js";
import type { OrdersService } from "./service.js";

/**
 * Transport only: parse and validate, call the service, map the result.
 *
 *   GET    /api/v1/orders/stats     200 { count, totalCents }   (public)
 *   GET    /api/v1/orders/totals    200 { count, totalCents, byStatus }
 *   GET    /api/v1/orders/archived  200 { items }
 *   POST   /api/v1/orders/bulk      201 { items }
 *   POST   /api/v1/orders           201 order   (retry-safe with Idempotency-Key)
 *   GET    /api/v1/orders           200 { items }   (?item=&from=&to=)
 *   GET    /api/v1/orders/:id       200 order
 *   PATCH  /api/v1/orders/:id       200 order
 *   DELETE /api/v1/orders/:id       204   (archives)
 *
 * Retried creates are made safe by the application's Idempotency-Key
 * middleware, before this router is reached.
 */
export function createOrdersRoutes(service: OrdersService, config: AuthConfig): Router {
  const router = Router({ strict: true, caseSensitive: true });

  router.get("/orders/stats", (_request, response) => {
    response.json(service.stats());
  });

  router.get("/orders/totals", requireAuth(config), (_request, response) => {
    response.json(service.totals(principalOf(response).id));
  });

  router.get("/orders/archived", requireAuth(config), (_request, response) => {
    response.json({ items: service.listArchived(principalOf(response).id) });
  });

  router.post("/orders/bulk", requireAuth(config), (request, response) => {
    response.status(201).json({ items: service.createMany(principalOf(response).id, parse(createOrdersSchema, request.body)) });
  });

  router.post("/orders", requireAuth(config), (request, response) => {
    response.status(201).json(service.create(principalOf(response).id, parse(createOrderSchema, request.body)));
  });

  router.get("/orders", requireAuth(config), (request, response) => {
    response.json({ items: service.list(principalOf(response).id, parse(listOrdersQuerySchema, {
      item: request.query.item,
      from: request.query.from,
      to: request.query.to,
    })) });
  });

  router.get("/orders/:id", requireAuth(config), (request, response) => {
    response.json(service.get(principalOf(response).id, String(request.params.id)));
  });

  router.patch("/orders/:id", requireAuth(config), (request, response) => {
    response.json(service.update(principalOf(response).id, String(request.params.id), parse(updateOrderSchema, request.body)));
  });

  router.delete("/orders/:id", requireAuth(config), (request, response) => {
    service.archive(principalOf(response).id, String(request.params.id));
    response.status(204).end();
  });

  return router;
}
