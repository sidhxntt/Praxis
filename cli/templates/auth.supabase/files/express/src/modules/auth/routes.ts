import { Router } from "express";
import { principalOf, requireAuth, type AuthConfig } from "../../http/middleware/auth.js";

/**
 * Transport only. Supabase Auth owns sign-up and sign-in; the API exposes who is calling.
 *
 *   GET /api/v1/me   200 { user: { id, email } }   (a Supabase access token)
 */
export function createAuthRoutes(config: AuthConfig): Router {
  const router = Router({ strict: true, caseSensitive: true });

  router.get("/me", requireAuth(config), (_request, response) => {
    const { id, email } = principalOf(response);
    response.json({ user: { id, email } });
  });

  return router;
}
