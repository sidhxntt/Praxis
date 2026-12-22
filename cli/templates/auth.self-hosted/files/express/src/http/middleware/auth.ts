import type { RequestHandler, Response } from "express";
import jwt from "jsonwebtoken";
import type { AppConfig } from "../../config/index.js";
import { UnauthorizedError } from "../errors.js";

/**
 * Authentication with JSON Web Tokens the API issues itself (auth provider
 * jwt). Access tokens are HS256 JWTs signed with JWT_SIGNING_KEY, valid for
 * JWT_TTL_SECONDS, sent as `Authorization: Bearer <token>`. The auth module
 * (src/modules/auth) signs them on register and login; any route that needs a
 * signed-in user adds `requireAuth(config.auth)` and reads `principalOf(response)`.
 */

export type AuthConfig = AppConfig["auth"];

/** Who is calling: set on response.locals by requireAuth. */
export interface Principal {
  /** The user's id (the token's subject). */
  id: string;
  email: string;
}

const ALGORITHM = "HS256";
/** Tokens this API did not issue are refused even when signed with the same key. */
const ISSUER = "{{projectName}}-api";

export function signAccessToken(config: AuthConfig, principal: Principal): string {
  return jwt.sign({ email: principal.email }, config.signingKey, {
    algorithm: ALGORITHM,
    subject: principal.id,
    issuer: ISSUER,
    expiresIn: config.tokenTtlSeconds,
  });
}

/** The principal of a valid, unexpired access token, or undefined. */
export function verifyAccessToken(config: AuthConfig, token: string): Principal | undefined {
  try {
    const payload = jwt.verify(token, config.signingKey, { algorithms: [ALGORITHM], issuer: ISSUER });
    if (typeof payload === "string" || typeof payload.sub !== "string" || typeof payload.email !== "string") return undefined;
    return { id: payload.sub, email: payload.email };
  } catch {
    return undefined;
  }
}

/** The token of an `Authorization: Bearer <token>` header. */
export function bearerToken(header: string | undefined): string | undefined {
  return /^Bearer\s+(\S+)$/i.exec(header ?? "")?.[1];
}

/**
 * Lets the request through only with a valid access token, and records its
 * principal; otherwise 401 `unauthorized` in the error envelope.
 */
export function requireAuth(config: AuthConfig): RequestHandler {
  return (request, response, next) => {
    const token = bearerToken(request.headers.authorization);
    const principal = token ? verifyAccessToken(config, token) : undefined;
    if (!principal) {
      next(new UnauthorizedError("A valid access token is required.", "unauthorized", {
        headers: { "WWW-Authenticate": "Bearer" },
      }));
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
