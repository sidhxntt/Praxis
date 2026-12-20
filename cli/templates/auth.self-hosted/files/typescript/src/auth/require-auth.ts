import type { NextFunction, Request, Response } from "express";
import { verifyToken } from "./tokens.js";

/** Rejects requests without a valid `Authorization: Bearer <token>` header. */
export function requireAuth(request: Request, response: Response, next: NextFunction): void {
  const match = /^Bearer\s+(\S+)$/i.exec(request.headers.authorization ?? "");
  const userId = match ? verifyToken(match[1]) : undefined;
  if (!userId) {
    response.status(401).json({ error: "Unauthorized" });
    return;
  }
  response.locals.userId = userId;
  next();
}
