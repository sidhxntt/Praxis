import type { ErrorRequestHandler } from "express";
import type { Logger } from "../platform/logger.js";
import { AppError } from "./errors.js";
import { errorHandler } from "./middleware/error-handler.js";

/**
 * The error format this API had before it adopted Praxis, which its clients
 * read: { "error": "text" }. Modules from before throw HttpError. New ones
 * throw an AppError and get Praxis's envelope (errors.ts).
 */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export function apiErrorHandler(options: { logger: Logger; isProduction: boolean }): ErrorRequestHandler {
  const envelope = errorHandler(options);
  return (error, request, response, next) => {
    if (error instanceof AppError) return envelope(error, request, response, next);
    const status = error instanceof HttpError ? error.status : 500;
    if (status === 500) (request.log ?? options.logger).error({ err: error }, "request failed");
    if (response.headersSent) return next(error);
    response.status(status).json({ error: status === 500 ? "internal error" : error.message });
  };
}
