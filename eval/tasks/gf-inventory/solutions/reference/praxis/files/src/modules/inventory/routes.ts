import { Router } from "express";
import { requireAuth, type AuthConfig } from "../../http/middleware/auth.js";
import { parse } from "../../http/validation.js";
import { createItemSchema, createReservationSchema } from "./schemas.js";
import type { InventoryService } from "./service.js";

/**
 * Transport only: parse and validate, call the service, map the result.
 *
 *   POST   /api/v1/items                    201 item   (signed in)
 *   GET    /api/v1/items                    200 { items }
 *   GET    /api/v1/items/:id                200 item
 *   POST   /api/v1/items/:id/reservations   201 reservation   (signed in)
 *
 * A reservation sent with an Idempotency-Key header is made safe to retry by
 * the application's idempotency middleware, before this router is reached.
 */
export function createInventoryRoutes(service: InventoryService, config: AuthConfig): Router {
  const router = Router({ strict: true, caseSensitive: true });

  router.post("/items", requireAuth(config), (request, response) => {
    response.status(201).json(service.createItem(parse(createItemSchema, request.body)));
  });

  router.get("/items", (_request, response) => {
    response.json({ items: service.listItems() });
  });

  router.post("/items/:id/reservations", requireAuth(config), (request, response) => {
    response.status(201).json(service.reserve(String(request.params.id), parse(createReservationSchema, request.body)));
  });

  router.get("/items/:id", (request, response) => {
    response.json(service.getItem(String(request.params.id)));
  });

  return router;
}
