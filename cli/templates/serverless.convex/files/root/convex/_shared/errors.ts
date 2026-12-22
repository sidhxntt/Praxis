// One error envelope, the same shape and codes as the server stacks:
//   { "error": { "status", "code", "message", "details", "requestId" } }
//
// AppError extends ConvexError, so the envelope reaches the client as
// `error.data` (an ordinary Error is redacted to "Server Error" in production).
// HTTP routes send the same object as the JSON body under "error".
import { ConvexError } from "convex/values";

export const ERROR_STATUS = {
  bad_request: 400,
  validation_failed: 422,
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  method_not_allowed: 405,
  conflict: 409,
  idempotency_conflict: 409,
  payload_too_large: 413,
  unsupported_media_type: 415,
  rate_limited: 429,
  internal_error: 500,
  config_missing: 500,
  service_unavailable: 503,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS;

/** Field name → messages, as the server stacks return validation details. */
export type ErrorDetails = Record<string, string[]>;

export type ErrorEnvelope = {
  status: number;
  code: ErrorCode;
  message: string;
  details: ErrorDetails | null;
  requestId: string | null;
};

export class AppError extends ConvexError<ErrorEnvelope> {
  constructor(
    code: ErrorCode,
    message: string,
    options: { details?: ErrorDetails; requestId?: string | null } = {},
  ) {
    super({
      status: ERROR_STATUS[code],
      code,
      message,
      details: options.details ?? null,
      requestId: options.requestId ?? null,
    });
    this.name = "AppError";
  }

  get code(): ErrorCode {
    return this.data.code;
  }

  get status(): number {
    return this.data.status;
  }

  /** The same error, stamped with the request id once it is known. */
  withRequestId(requestId: string | null): AppError {
    if (this.data.requestId !== null || requestId === null) return this;
    return new AppError(this.data.code, this.data.message, {
      details: this.data.details ?? undefined,
      requestId,
    });
  }
}

export function isAppError(error: unknown): error is AppError {
  return error instanceof AppError;
}

function isEnvelope(data: unknown): data is ErrorEnvelope {
  if (data === null || typeof data !== "object") return false;
  const value = data as Record<string, unknown>;
  return typeof value.code === "string" && value.code in ERROR_STATUS && typeof value.message === "string";
}

/**
 * The AppError a thrown value carries. An AppError thrown inside a mutation or
 * query that an action or HTTP action called (ctx.runMutation, ctx.runQuery)
 * arrives as a plain ConvexError with the envelope as its data: it is the same
 * error, rebuilt here so its code and status survive the function boundary.
 */
export function asAppError(error: unknown): AppError | undefined {
  if (error instanceof AppError) return error;
  if (error instanceof ConvexError && isEnvelope(error.data)) {
    const data = error.data;
    return new AppError(data.code, data.message, { details: data.details ?? undefined, requestId: data.requestId ?? null });
  }
  return undefined;
}

/**
 * The envelope for any thrown value. Unknown errors become internal_error with
 * a fixed message: stack traces and internal messages never reach a client.
 */
export function toEnvelope(error: unknown, requestId: string | null): ErrorEnvelope {
  const appError = asAppError(error);
  if (appError) return { ...appError.data, requestId: appError.data.requestId ?? requestId };
  return {
    status: 500,
    code: "internal_error",
    message: "Something went wrong.",
    details: null,
    requestId,
  };
}

export const unauthenticated = (message = "Sign in to continue.") =>
  new AppError("unauthenticated", message);
export const forbidden = (message = "You do not have access to this resource.") =>
  new AppError("forbidden", message);
export const notFound = (message = "Not found.") => new AppError("not_found", message);
export const validationFailed = (details: ErrorDetails, message = "The request is invalid.") =>
  new AppError("validation_failed", message, { details });
