import { verifyToken } from "./tokens.js";

/**
 * Rejects requests without a valid `Authorization: Bearer <token>` header.
 * @param {import("express").Request} request
 * @param {import("express").Response} response
 * @param {import("express").NextFunction} next
 */
export function requireAuth(request, response, next) {
  const match = /^Bearer\s+(\S+)$/i.exec(request.headers.authorization ?? "");
  const userId = match ? verifyToken(match[1]) : undefined;
  if (!userId) {
    response.status(401).json({ error: "Unauthorized" });
    return;
  }
  response.locals.userId = userId;
  next();
}
