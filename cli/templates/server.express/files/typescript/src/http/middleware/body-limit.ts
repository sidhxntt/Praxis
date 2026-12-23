import express, { type RequestHandler } from "express";

/**
 * Parses JSON bodies up to HTTP_BODY_LIMIT_BYTES. A larger body is refused
 * with 413 payload_too_large and malformed JSON with 400 invalid_json (see
 * toAppError in src/http/errors.ts) before any route runs.
 */
export function jsonBody(limitBytes: number): RequestHandler {
  return express.json({ limit: limitBytes, strict: true, type: ["application/json", "application/*+json"] });
}
