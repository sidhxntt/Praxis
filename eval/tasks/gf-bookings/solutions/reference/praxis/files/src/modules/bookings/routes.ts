import { Router } from "express";
import { principalOf, requireAuth, type AuthConfig } from "../../http/middleware/auth.js";
import { parse } from "../../http/validation.js";
import { createBookingSchema } from "./schemas.js";
import type { BookingsService } from "./service.js";

/**
 * Transport only: parse and validate, call the service, map the result.
 *
 *   POST   /api/v1/bookings             201 booking
 *   GET    /api/v1/bookings             200 { items }
 *   POST   /api/v1/bookings/:id/cancel  200 booking
 *   GET    /api/v1/bookings/:id         200 booking
 *
 * The module carries the full base path and src/http/router.ts mounts it with
 * `router.use(createBookingsRouter(deps))`.
 */
export function createBookingsRoutes(service: BookingsService, config: AuthConfig): Router {
  const router = Router({ strict: true, caseSensitive: true });

  router.post("/bookings", requireAuth(config), (request, response) => {
    response.status(201).json(service.create(principalOf(response).id, parse(createBookingSchema, request.body)));
  });

  router.get("/bookings", requireAuth(config), (_request, response) => {
    response.json({ items: service.list(principalOf(response).id) });
  });

  router.post("/bookings/:id/cancel", requireAuth(config), (request, response) => {
    response.json(service.cancel(principalOf(response).id, String(request.params.id)));
  });

  router.get("/bookings/:id", requireAuth(config), (request, response) => {
    response.json(service.get(principalOf(response).id, String(request.params.id)));
  });

  return router;
}
