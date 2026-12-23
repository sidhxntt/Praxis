import { Router, type CookieOptions, type Request } from "express";
import { parse } from "../../http/validation.js";
import { callbackQuerySchema, providerParamsSchema } from "./schemas.js";
import { STATE_TTL_SECONDS, type SocialService } from "./service.js";

/**
 * Transport only: parse and validate, call the service, map the result.
 *
 *   GET /api/v1/auth/social/{provider}            302 to the provider, sets the state cookie
 *   GET /api/v1/auth/social/{provider}/callback   200 { provider, subject, email }
 *
 * Navigate the browser to the first route (not fetch): the provider sends it
 * back to the second. Both are under /api/v1/auth, so they get the stricter
 * AUTH_RATE_LIMIT_* limit (src/app.ts).
 */

/** The cookie that carries the sealed state from the redirect to the callback. */
export const STATE_COOKIE = "praxis_oauth_state";

export function createSocialRoutes(service: SocialService, options: { secureCookies: boolean }): Router {
  const router = Router({ strict: true, caseSensitive: true });
  // Sent only to the social routes; Lax, so the provider's top-level redirect back carries it.
  const cookie: CookieOptions = { httpOnly: true, secure: options.secureCookies, sameSite: "lax", path: "/api/v1/auth/social/" };

  router.get("/auth/social/:provider", (request, response) => {
    const { provider } = parse(providerParamsSchema, request.params);
    const { location, sealedState } = service.start(provider);
    response
      .cookie(STATE_COOKIE, sealedState, { ...cookie, maxAge: STATE_TTL_SECONDS * 1000 })
      .set("Cache-Control", "no-store")
      .redirect(302, location);
  });

  router.get("/auth/social/:provider/callback", async (request, response) => {
    const { provider } = parse(providerParamsSchema, request.params);
    const query = parse(callbackQuerySchema, request.query);
    // A state is used once: the cookie is cleared whatever the outcome.
    response.clearCookie(STATE_COOKIE, cookie).set("Cache-Control", "no-store");
    response.json(await service.finish(provider, query, readCookie(request, STATE_COOKIE)));
  });

  return router;
}

/** One cookie's value from the Cookie header. */
function readCookie(request: Request, name: string): string | undefined {
  for (const part of (request.headers.cookie ?? "").split(";")) {
    const separator = part.indexOf("=");
    if (separator > 0 && part.slice(0, separator).trim() === name) {
      try {
        return decodeURIComponent(part.slice(separator + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}
