import { Router } from "express";
import { principalOf, requireAuth, type AuthConfig } from "../../http/middleware/auth.js";

/**
 * Transport only. Clerk owns sign-up and sign-in; the API exposes who is calling.
 *
 *   GET /api/v1/me   200 { user: { id } }   (a Clerk session token)
 */
export function createAuthRoutes(config: AuthConfig): Router {
  const router = Router({ strict: true, caseSensitive: true });

  router.get("/me", requireAuth(config), (_request, response) => {
    response.json({ user: { id: principalOf(response).id } });
  });

  return router;
}
