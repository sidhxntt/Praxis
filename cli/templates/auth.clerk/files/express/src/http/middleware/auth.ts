import { clerkMiddleware, getAuth } from "@clerk/express";
import type { RequestHandler, Response } from "express";
import type { AppConfig } from "../../config/index.js";
import { UnauthorizedError } from "../errors.js";

/**
 * Authentication with Clerk (auth provider clerk). The frontend's Clerk SDK
 * signs users in; the API verifies the session token it sends as
 * `Authorization: Bearer <token>` (from `getToken()`), or the Clerk session
 * cookie on the same origin. Any route that needs a signed-in user adds
 * `requireAuth(config.auth)` and reads `principalOf(response)`.
 */

export type AuthConfig = AppConfig["auth"];

/** Who is calling: set on response.locals by requireAuth. */
export interface Principal {
  /** The Clerk user id. */
  id: string;
}

const unauthorized = () =>
  new UnauthorizedError("A valid Clerk session is required.", "unauthorized", { headers: { "WWW-Authenticate": "Bearer" } });

// A malformed or forged token makes Clerk throw while decoding it. That is the
// caller's fault, so it is a 401; configuration errors still reach the error handler.
function isTokenError(error: unknown): boolean {
  return error instanceof SyntaxError
    || (error instanceof Error && /token|jwt|jws|signature/i.test(`${error.name} ${error.message}`));
}

/**
 * Lets the request through only with a valid Clerk session, and records its
 * principal; otherwise 401 `unauthorized` in the error envelope. The keys come
 * from the typed config (src/config), never from the environment directly.
 */
export function requireAuth(config: AuthConfig): RequestHandler {
  const clerk = clerkMiddleware({ secretKey: config.secretKey, publishableKey: config.publishableKey });
  return (request, response, next) => {
    const done = (error?: unknown) => {
      if (error !== undefined) {
        next(isTokenError(error) ? unauthorized() : error);
        return;
      }
      const userId = getAuth(request).userId;
      if (!userId) {
        next(unauthorized());
        return;
      }
      response.locals.principal = { id: userId } satisfies Principal;
      next();
    };
    Promise.resolve(clerk(request, response, done)).catch(done);
  };
}

/** The principal requireAuth recorded for this request. */
export function principalOf(response: Response): Principal {
  const principal = response.locals.principal as Principal | undefined;
  if (!principal) throw new UnauthorizedError();
  return principal;
}
