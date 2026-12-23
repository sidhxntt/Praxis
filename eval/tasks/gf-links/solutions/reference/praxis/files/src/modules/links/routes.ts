import { Router } from "express";
import { principalOf, requireAuth, type AuthConfig } from "../../http/middleware/auth.js";
import { parse } from "../../http/validation.js";
import { createLinkSchema } from "./schemas.js";
import type { LinksService } from "./service.js";

/**
 * Transport only: parse and validate, call the service, map the result.
 *
 *   POST /api/v1/links         201 link   (signed in)
 *   GET  /api/v1/links         200 { items }   (signed in)
 *   GET  /api/v1/r/:slug       302 to the target
 *   GET  /api/v1/links/:slug   200 link
 */
export function createLinksRoutes(service: LinksService, config: AuthConfig): Router {
  const router = Router({ strict: true, caseSensitive: true });

  router.post("/links", requireAuth(config), (request, response) => {
    response.status(201).json(service.create(principalOf(response).id, parse(createLinkSchema, request.body)));
  });

  router.get("/links", requireAuth(config), (_request, response) => {
    response.json({ items: service.list(principalOf(response).id) });
  });

  router.get("/r/:slug", (request, response) => {
    response.redirect(302, service.visit(String(request.params.slug)));
  });

  router.get("/links/:slug", (request, response) => {
    response.json(service.get(String(request.params.slug)));
  });

  return router;
}
