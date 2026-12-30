import type { ErrorRequestHandler, RequestHandler } from "express";
import type { Logger } from "../../platform/logger.js";
import { NotFoundError, toAppError, toEnvelope } from "../errors.js";

/** Every request no route answered: 404 not_found in the error envelope. */
export function notFound(): RequestHandler {
  return (request, _response, next) => {
    next(new NotFoundError(`No route matches ${request.method} ${request.originalUrl.split("?")[0]}.`, "route_not_found"));
  };
}

/**
 * The last middleware: turns any error into the envelope (src/http/errors.ts).
 * Server errors are logged with their stack and the request ID; client errors
 * at debug level. Outside production a 500 carries the error's message to
 * help debugging; in production it is generic. Stacks are never sent.
 */
export function errorHandler(options: { logger: Logger; isProduction: boolean }): ErrorRequestHandler {
  return (error, request, response, next) => {
    const appError = toAppError(error, { exposeInternalMessage: !options.isProduction });
    const log = request.log ?? options.logger;
    if (appError.status >= 500) {
      log.error({ err: error }, "request failed");
    } else {
      log.debug({ code: appError.code, status: appError.status }, appError.message);
    }
    if (response.headersSent) {
      // Too late for an envelope: let Express close the connection.
      next(error);
      return;
    }
    for (const [name, value] of Object.entries(appError.headers)) response.setHeader(name, value);
    response.status(appError.status).json(toEnvelope(appError, String(request.id ?? "unknown")));
  };
}
