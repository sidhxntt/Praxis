import { randomUUID } from "node:crypto";
import type { RequestHandler, Response } from "express";
import jwt from "jsonwebtoken";
import type { AppConfig } from "../../config/index.js";
import { UnauthorizedError } from "../errors.js";

/**
 * Authentication with JSON Web Tokens the API issues itself (auth provider
 * jwt). Two kinds of token, both HS256 JWTs signed with JWT_SIGNING_KEY:
 *
 *   access   sent as `Authorization: Bearer <token>`, valid for JWT_TTL_SECONDS
 *   refresh  exchanged once at POST /api/v1/auth/token/refresh for a new pair,
 *            valid for JWT_REFRESH_TTL_SECONDS; revoked at /token/revoke
 *
 * Each carries a random id (jti) and its kind (token_type), so one kind is
 * never accepted as the other. The auth module (src/modules/auth) signs them
 * and keeps the revocation list; any route that needs a signed-in user adds
 * `requireAuth(config.auth)` and reads `principalOf(response)`.
 */

export type AuthConfig = AppConfig["auth"];

/** Who is calling: set on response.locals by identify or requireAuth. */
export interface Principal {
  /** The user's id (the token's subject). */
  id: string;
  email: string;
}

export type TokenType = "access" | "refresh";

/** A verified refresh token: whose it is, its id on the revocation list, and when it expires. */
export interface RefreshClaims {
  principal: Principal;
  id: string;
  expiresAt: Date;
}

const ALGORITHM = "HS256";
/** Tokens this API did not issue are refused even when signed with the same key. */
const ISSUER = "{{projectName}}-api";

function sign(config: AuthConfig, principal: Principal, type: TokenType): string {
  return jwt.sign({ email: principal.email, token_type: type }, config.signingKey, {
    algorithm: ALGORITHM,
    subject: principal.id,
    issuer: ISSUER,
    jwtid: randomUUID(),
    expiresIn: type === "access" ? config.tokenTtlSeconds : config.refreshTtlSeconds,
  });
}

export function signAccessToken(config: AuthConfig, principal: Principal): string {
  return sign(config, principal, "access");
}

export function signRefreshToken(config: AuthConfig, principal: Principal): string {
  return sign(config, principal, "refresh");
}

/** The verified claims of a token of the given kind, or undefined: bad signature, expired, another issuer or kind. */
function verify(config: AuthConfig, token: string, type: TokenType): RefreshClaims | undefined {
  try {
    const payload = jwt.verify(token, config.signingKey, { algorithms: [ALGORITHM], issuer: ISSUER });
    if (
      typeof payload === "string" ||
      payload.token_type !== type ||
      typeof payload.sub !== "string" ||
      typeof payload.email !== "string" ||
      typeof payload.jti !== "string" ||
      typeof payload.exp !== "number"
    )
      return undefined;
    return { principal: { id: payload.sub, email: payload.email }, id: payload.jti, expiresAt: new Date(payload.exp * 1000) };
  } catch {
    return undefined;
  }
}

/** The principal of a valid, unexpired access token, or undefined. A refresh token is refused. */
export function verifyAccessToken(config: AuthConfig, token: string): Principal | undefined {
  return verify(config, token, "access")?.principal;
}

/** The claims of a valid, unexpired refresh token, or undefined. Whether it was used or revoked is the auth module's question. */
export function verifyRefreshToken(config: AuthConfig, token: string): RefreshClaims | undefined {
  return verify(config, token, "refresh");
}

/** The token of an `Authorization: Bearer <token>` header. */
export function bearerToken(header: string | undefined): string | undefined {
  return /^Bearer\s+(\S+)$/i.exec(header ?? "")?.[1];
}

const unauthorized = () =>
  new UnauthorizedError("A valid access token is required.", "unauthorized", {
    headers: { "WWW-Authenticate": "Bearer" },
  });

/**
 * The identify step (AppDependencies.authenticate in src/app.ts): runs on
 * every request before Idempotency-Key and never refuses one. A valid access
 * token records its principal, so Idempotency-Key scopes keys to the caller;
 * an Authorization header that is not one marks the request
 * (response.locals.authenticationFailed), so its 401 is never stored.
 */
export function identify(config: AuthConfig): RequestHandler {
  return (request, response, next) => {
    const header = request.headers.authorization;
    if (header === undefined) return next();
    const token = bearerToken(header);
    const principal = token ? verifyAccessToken(config, token) : undefined;
    if (principal) response.locals.principal = principal;
    else response.locals.authenticationFailed = true;
    next();
  };
}

/**
 * Lets the request through only with a valid access token, and records its
 * principal; otherwise 401 `unauthorized` in the error envelope. When identify
 * already verified the token, its principal is used as it is.
 */
export function requireAuth(config: AuthConfig): RequestHandler {
  return (request, response, next) => {
    if (response.locals.principal !== undefined) return next();
    const token = bearerToken(request.headers.authorization);
    const principal = token ? verifyAccessToken(config, token) : undefined;
    if (!principal) {
      next(unauthorized());
      return;
    }
    response.locals.principal = principal;
    next();
  };
}

/** The principal requireAuth recorded for this request. */
export function principalOf(response: Response): Principal {
  const principal = response.locals.principal as Principal | undefined;
  if (!principal) throw new UnauthorizedError();
  return principal;
}
