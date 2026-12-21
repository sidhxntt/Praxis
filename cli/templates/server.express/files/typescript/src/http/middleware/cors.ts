import cors from "cors";
import type { RequestHandler } from "express";

/**
 * Cross-origin access for the browser origins in CORS_ORIGIN. An empty list
 * sends no CORS headers, so only same-origin callers work. "*" is accepted
 * outside production only (src/config refuses it in production).
 */
export function corsPolicy(origins: string[]): RequestHandler {
  const origin = origins.includes("*") ? "*" : origins.length > 0 ? origins : false;
  return cors({
    origin,
    methods: ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE"],
    allowedHeaders: ["Authorization", "Content-Type", "Idempotency-Key", "X-Request-ID"],
    exposedHeaders: ["X-Request-ID", "Idempotent-Replayed", "RateLimit", "RateLimit-Policy", "Retry-After"],
    maxAge: 600,
  });
}
