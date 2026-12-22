import { createClient } from "@supabase/supabase-js";
import type { RequestHandler, Response } from "express";
import type { AppConfig } from "../../config/index.js";
import { UnauthorizedError } from "../errors.js";

/**
 * Authentication with Supabase Auth (auth provider supabase). The frontend's
 * supabase-js signs users in; the API checks the access token it sends as
 * `Authorization: Bearer <token>` with Supabase. Any route that needs a
 * signed-in user adds `requireAuth(config.auth)` and reads `principalOf(response)`.
 */

export type AuthConfig = AppConfig["auth"];

/** Who is calling: set on response.locals by identify or requireAuth. */
export interface Principal {
  /** The Supabase user id. */
  id: string;
  email: string | null;
}

const unauthorized = () =>
  new UnauthorizedError("A valid Supabase access token is required.", "unauthorized", { headers: { "WWW-Authenticate": "Bearer" } });

/** The token of an `Authorization: Bearer <token>` header. */
export function bearerToken(header: string | undefined): string | undefined {
  return /^Bearer\s+(\S+)$/i.exec(header ?? "")?.[1];
}

/**
 * The identify step (AppDependencies.authenticate in src/app.ts): runs before
 * Idempotency-Key and never refuses a request. Only a POST or PATCH with an
 * Idempotency-Key and a bearer token is checked with Supabase here (each check
 * is a call to Supabase Auth): a valid token records its principal, so the key
 * is scoped to the caller; a refused one marks the request
 * (response.locals.authenticationFailed), so its 401 is never stored. Every
 * other request is left to requireAuth on the routes that need it.
 */
export function identify(config: AuthConfig): RequestHandler {
  const supabase = createClient(config.url, config.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return async (request, response, next) => {
    if (
      request.headers.authorization === undefined ||
      request.get("Idempotency-Key") === undefined ||
      !["POST", "PATCH"].includes(request.method)
    ) {
      next();
      return;
    }
    const token = bearerToken(request.headers.authorization);
    const { data, error } = token ? await supabase.auth.getUser(token) : { data: { user: null }, error: null };
    if (!error && data.user) response.locals.principal = { id: data.user.id, email: data.user.email ?? null } satisfies Principal;
    else response.locals.authenticationFailed = true;
    next();
  };
}

/**
 * Lets the request through only when Supabase accepts its access token, and
 * records the principal; otherwise 401 `unauthorized` in the error envelope.
 * The service role key stays on the server; it is never sent to a browser.
 * When identify already accepted the token, its principal is used as it is.
 */
export function requireAuth(config: AuthConfig): RequestHandler {
  const supabase = createClient(config.url, config.serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return async (request, response, next) => {
    if (response.locals.principal !== undefined) {
      next();
      return;
    }
    const token = bearerToken(request.headers.authorization);
    if (!token) {
      next(unauthorized());
      return;
    }
    const { data, error } = await supabase.auth.getUser(token);
    if (error || !data.user) {
      next(unauthorized());
      return;
    }
    response.locals.principal = { id: data.user.id, email: data.user.email ?? null } satisfies Principal;
    next();
  };
}

/** The principal requireAuth recorded for this request. */
export function principalOf(response: Response): Principal {
  const principal = response.locals.principal as Principal | undefined;
  if (!principal) throw new UnauthorizedError();
  return principal;
}
