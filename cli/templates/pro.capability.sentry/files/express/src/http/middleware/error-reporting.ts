import type { ErrorRequestHandler } from "express";
import { reportRequestError } from "../../platform/sentry.js";
import { toAppError } from "../errors.js";

/**
 * Reports every error that becomes a 5xx to Sentry (src/platform/sentry.ts),
 * then hands it to the error handler, which logs it and answers with the
 * error envelope. Client errors (4xx) are expected and not reported.
 * src/app.ts registers it just before errorHandler.
 */
export function reportServerErrors(): ErrorRequestHandler {
  return (error, request, _response, next) => {
    if (toAppError(error, { exposeInternalMessage: false }).status >= 500) {
      reportRequestError(error, {
        id: request.id ?? "unknown",
        method: request.method,
        path: request.originalUrl.split("?")[0] ?? request.path,
        headers: request.headers,
      });
    }
    next(error);
  };
}
