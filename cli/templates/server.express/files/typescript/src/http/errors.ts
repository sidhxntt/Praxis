/**
 * The error contract. Every error response, on every Praxis server stack, is
 *
 *   { "error": { "status": 422, "code": "validation_failed", "message": "…",
 *                "details": { "email": ["…"] }, "requestId": "…" } }
 *
 * `details` appears only when there are details. Throw an AppError (or a
 * subclass; modules add their own in modules/<feature>/errors.ts) and the
 * error handler writes the envelope. Anything else becomes a 500 whose
 * message is generic in production; stack traces never reach a response.
 */

export type ErrorDetails = Record<string, string[]>;

export interface ErrorEnvelope {
  error: {
    status: number;
    code: string;
    message: string;
    details?: ErrorDetails;
    requestId: string;
  };
}

export interface AppErrorOptions {
  details?: ErrorDetails;
  /** Response headers that belong with the error (Retry-After, WWW-Authenticate). */
  headers?: Record<string, string>;
  cause?: unknown;
}

export class AppError extends Error {
  readonly details: ErrorDetails | undefined;
  readonly headers: Record<string, string>;

  constructor(
    readonly status: number,
    /** Stable, machine-readable snake_case code clients branch on. */
    readonly code: string,
    message: string,
    options: AppErrorOptions = {},
  ) {
    super(message, options.cause === undefined ? undefined : { cause: options.cause });
    this.name = new.target.name;
    this.details = options.details;
    this.headers = options.headers ?? {};
  }
}

export class BadRequestError extends AppError {
  constructor(message = "The request is malformed.", code = "bad_request", options?: AppErrorOptions) {
    super(400, code, message, options);
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Authentication is required.", code = "unauthorized", options?: AppErrorOptions) {
    super(401, code, message, options);
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "You do not have permission to do this.", code = "forbidden", options?: AppErrorOptions) {
    super(403, code, message, options);
  }
}

export class NotFoundError extends AppError {
  constructor(message = "The resource does not exist.", code = "not_found", options?: AppErrorOptions) {
    super(404, code, message, options);
  }
}

export class ConflictError extends AppError {
  constructor(message = "The request conflicts with the current state.", code = "conflict", options?: AppErrorOptions) {
    super(409, code, message, options);
  }
}

export class PayloadTooLargeError extends AppError {
  constructor(limitBytes?: number) {
    super(413, "payload_too_large", limitBytes ? `The request body is larger than ${limitBytes} bytes.` : "The request body is too large.");
  }
}

export class UnsupportedMediaTypeError extends AppError {
  constructor(message = "The request body's content type or encoding is not supported.") {
    super(415, "unsupported_media_type", message);
  }
}

export class ValidationError extends AppError {
  constructor(details: ErrorDetails, message = "The request is invalid.") {
    super(422, "validation_failed", message, { details });
  }
}

export class RateLimitedError extends AppError {
  constructor(retryAfterSeconds: number) {
    super(429, "rate_limited", "Too many requests. Try again later.", {
      headers: { "Retry-After": String(Math.max(1, Math.ceil(retryAfterSeconds))) },
    });
  }
}

export class ServiceUnavailableError extends AppError {
  constructor(message = "The service is temporarily unavailable.", code = "unavailable", options?: AppErrorOptions) {
    super(503, code, message, options);
  }
}

export const INTERNAL_ERROR_MESSAGE = "An unexpected error occurred.";

interface HttpErrorLike {
  status?: unknown;
  statusCode?: unknown;
  type?: unknown;
  expose?: unknown;
  limit?: unknown;
  message?: unknown;
}

/**
 * Maps anything thrown in a request to an AppError: AppErrors pass through,
 * body-parser failures (malformed JSON, a body over the limit, an unsupported
 * charset) get their own codes, and everything else is an internal error.
 */
export function toAppError(error: unknown, options: { exposeInternalMessage: boolean }): AppError {
  if (error instanceof AppError) return error;
  const candidate = (typeof error === "object" && error !== null ? error : {}) as HttpErrorLike;
  switch (candidate.type) {
    case "entity.too.large":
      return new PayloadTooLargeError(typeof candidate.limit === "number" ? candidate.limit : undefined);
    case "entity.parse.failed":
      return new BadRequestError("The request body is not valid JSON.", "invalid_json");
    case "encoding.unsupported":
    case "charset.unsupported":
      return new UnsupportedMediaTypeError();
    case "request.aborted":
      return new BadRequestError("The request was aborted before its body arrived.", "request_aborted");
    default:
      break;
  }
  const status = Number(candidate.status ?? candidate.statusCode);
  if (Number.isInteger(status) && status >= 400 && status < 500 && candidate.expose === true) {
    return new AppError(status, "bad_request", typeof candidate.message === "string" ? candidate.message : "The request is malformed.");
  }
  const message = options.exposeInternalMessage && error instanceof Error && error.message
    ? error.message
    : INTERNAL_ERROR_MESSAGE;
  return new AppError(500, "internal_error", message, { cause: error });
}

/** The response body for an error. */
export function toEnvelope(error: AppError, requestId: string): ErrorEnvelope {
  return {
    error: {
      status: error.status,
      code: error.code,
      message: error.message,
      ...(error.details && Object.keys(error.details).length > 0 ? { details: error.details } : {}),
      requestId,
    },
  };
}
