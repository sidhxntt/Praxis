// Structured logs: one JSON line per outcome with a fixed schema key, the
// function name, the event, the request id and the elapsed time. Every log in
// convex/ goes through logEvent(), which redacts sensitive fields. Never log
// tokens, keys, secrets, raw phone numbers or emails, message bodies or
// provider payloads. Convex keeps these lines in its log stream
// (dashboard Logs, `npx convex logs`, or a configured log stream).
import type { ActionMeta, MutationMeta, QueryMeta } from "convex/server";
import { AppError, asAppError } from "./errors";

export const LOG_SCHEMA = "praxis.log.v1";

export type LogFields = {
  fn: string;
  event: string;
  requestId: string | null;
  elapsedMs: number | null;
  [field: string]: unknown;
};

const SENSITIVE_FIELD =
  /token|secret|password|passwd|authorization|cookie|signature|api_?key|private|phone|email|^body$|payload/i;

export const REDACTED = "[redacted]";

/** A copy of fields with every sensitive key replaced, at any depth. */
export function redact(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(redact);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, field]) => [
        key,
        SENSITIVE_FIELD.test(key) ? REDACTED : redact(field),
      ]),
    );
  }
  return value;
}

export function logEvent(fields: LogFields): void {
  const line = JSON.stringify({ schema: LOG_SCHEMA, ...(redact(fields) as LogFields) });
  if (fields.event === "error" || fields.event === "config_missing") console.error(line);
  else console.log(line);
}

type AnyMeta = QueryMeta | MutationMeta | ActionMeta;

/**
 * The Convex request id of the current execution. Mutations, actions and HTTP
 * actions have one; queries do not expose it, so they report null.
 */
export async function requestIdOf(ctx: { meta: AnyMeta }): Promise<string | null> {
  if (!("getRequestMetadata" in ctx.meta)) return null;
  try {
    return (await ctx.meta.getRequestMetadata()).requestId;
  } catch {
    return null;
  }
}

/**
 * Runs one mutation, action or HTTP action body and writes its outcome line.
 * An AppError is re-thrown stamped with the request id; anything else is
 * logged by name only and re-thrown as internal_error, so internal messages
 * and stack traces never reach the client. Not for queries: they are
 * deterministic and must not read the clock.
 */
export async function observe<T>(
  ctx: { meta: AnyMeta },
  fn: string,
  work: (requestId: string | null) => Promise<T>,
): Promise<T> {
  const requestId = await requestIdOf(ctx);
  const startedAt = Date.now();
  try {
    const result = await work(requestId);
    logEvent({ fn, event: "ok", requestId, elapsedMs: Date.now() - startedAt });
    return result;
  } catch (error) {
    const elapsedMs = Date.now() - startedAt;
    const appError = asAppError(error);
    if (appError) {
      logEvent({ fn, event: appError.status >= 500 ? "error" : "refused", requestId, elapsedMs, code: appError.code });
      throw appError.withRequestId(requestId);
    }
    logEvent({
      fn,
      event: "error",
      requestId,
      elapsedMs,
      code: "internal_error",
      errorName: error instanceof Error ? error.name : typeof error,
    });
    throw new AppError("internal_error", "Something went wrong.", { requestId });
  }
}
