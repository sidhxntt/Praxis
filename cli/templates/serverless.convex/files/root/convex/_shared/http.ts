// HTTP plumbing for httpAction routes: JSON responses, the error envelope,
// the method guard, body checks and CORS from an allow-list. Validation happens
// here, before any database or provider call.
import type { ActionMeta } from "convex/server";
import { corsAllowList, limits } from "./config";
import { AppError, toEnvelope } from "./errors";
import { observe, requestIdOf } from "./observability";

export const REQUEST_ID_HEADER = "X-Request-ID";

/** CORS headers for an allowed Origin; none when the origin is not listed. */
export function corsHeaders(request: Request, allowList: readonly string[] = corsAllowList()): Headers {
  const headers = new Headers();
  const origin = request.headers.get("origin");
  if (origin !== null && allowList.includes(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
  }
  return headers;
}

export function json(
  body: unknown,
  init: { status?: number; headers?: HeadersInit; requestId?: string | null } = {},
): Response {
  const headers = new Headers(init.headers);
  headers.set("Content-Type", "application/json; charset=utf-8");
  headers.set("Cache-Control", "no-store");
  headers.set("X-Content-Type-Options", "nosniff");
  if (init.requestId) headers.set(REQUEST_ID_HEADER, init.requestId);
  return new Response(JSON.stringify(body), { status: init.status ?? 200, headers });
}

/** The error envelope as a response: { "error": { status, code, message, details, requestId } }. */
export function errorResponse(error: unknown, requestId: string | null, headers?: HeadersInit): Response {
  const envelope = toEnvelope(error, requestId);
  const responseHeaders = new Headers(headers);
  if (envelope.code === "rate_limited" && envelope.details?.retryAfter?.[0]) {
    responseHeaders.set("Retry-After", envelope.details.retryAfter[0]);
  }
  return json({ error: envelope }, { status: envelope.status, headers: responseHeaders, requestId });
}

export function requireMethod(request: Request, allowed: readonly string[]): void {
  if (!allowed.includes(request.method)) {
    throw new AppError("method_not_allowed", `Use ${allowed.join(" or ")}.`);
  }
}

/**
 * The raw JSON body text, after the content type and size checks. Keep the raw
 * text when a signature covers it (verifyStandardWebhook); parse it with
 * parseJson afterwards.
 */
export async function readJsonText(
  request: Request,
  maxBytes: number = limits.http.maxJsonBodyBytes,
): Promise<string> {
  const contentType = request.headers.get("content-type") ?? "";
  if (!/^application\/json(\s*;|$)/i.test(contentType)) {
    throw new AppError("unsupported_media_type", "Send the body as application/json.");
  }
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > maxBytes) throw new AppError("payload_too_large", `The body is larger than ${maxBytes} bytes.`);
  const text = await request.text();
  if (new TextEncoder().encode(text).byteLength > maxBytes) {
    throw new AppError("payload_too_large", `The body is larger than ${maxBytes} bytes.`);
  }
  return text;
}

export function parseJson(text: string): unknown {
  try {
    return JSON.parse(text) as unknown;
  } catch {
    throw new AppError("bad_request", "The body is not valid JSON.");
  }
}

/**
 * Wraps one httpAction body: request id, one outcome log line, CORS headers
 * from the allow-list and the error envelope for anything thrown.
 */
export async function handleHttp(
  ctx: { meta: ActionMeta },
  request: Request,
  fn: string,
  work: (requestId: string | null) => Promise<Response>,
): Promise<Response> {
  const cors = corsHeaders(request);
  let requestId: string | null = null;
  try {
    const response = await observe(ctx, fn, async (id) => {
      requestId = id;
      return await work(id);
    });
    cors.forEach((value, name) => response.headers.set(name, value));
    if (requestId !== null) response.headers.set(REQUEST_ID_HEADER, requestId);
    return response;
  } catch (error) {
    return errorResponse(error, requestId ?? (await requestIdOf(ctx)), cors);
  }
}
