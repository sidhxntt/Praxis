import { Router } from "express";
import { principalOf, requireAuth, type AuthConfig } from "../../http/middleware/auth.js";
import { parse } from "../../http/validation.js";
import { loginSchema, registerSchema } from "./schemas.js";
import type { AuthService } from "./service.js";

/**
 * Transport only: parse and validate, call the service, map the result.
 *
 *   POST /api/v1/auth/register   201 { user, token }
 *   POST /api/v1/auth/login      200 { user, token }
 *   GET  /api/v1/me              200 { user }       (Authorization: Bearer <token>)
 *
 * Register and login are under /api/v1/auth, so they also get the stricter
 * AUTH_RATE_LIMIT_* limit (src/app.ts).
 */
export function createAuthRoutes(service: AuthService, config: AuthConfig): Router {
  const router = Router({ strict: true, caseSensitive: true });

  router.post("/auth/register", async (request, response) => {
    response.status(201).json(await service.register(parse(registerSchema, request.body)));
  });

  router.post("/auth/login", async (request, response) => {
    response.json(await service.login(parse(loginSchema, request.body)));
  });

  router.get("/me", requireAuth(config), async (_request, response) => {
    response.json({ user: await service.me(principalOf(response)) });
  });

  return router;
}
