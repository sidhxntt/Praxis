// HTTP helpers shared by every function: JSON responses, the error envelope
// (the same shape every Praxis backend returns), method and content-type
// guards, bounded body parsing and CORS from an allow-list.
//
// Error envelope:
//   { "error": { "status": 422, "code": "validation_failed", "message": "…",
//                "details": { … }, "requestId": "…" } }

export type ErrorDetails = Record<string, unknown>;

/** An error that maps to one HTTP response. Thrown by guards and handlers. */
export class HttpError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly details: ErrorDetails = {},
    readonly headers: HeadersInit = {},
  ) {
    super(message);
    this.name = "HttpError";
  }
}

export interface ErrorEnvelope {
  error: {
    status: number;
    code: string;
    message: string;
    details: ErrorDetails;
    requestId: string;
  };
}

export function json(body: unknown, status = 200, headers: HeadersInit = {}): Response {
  const result = new Headers(headers);
  result.set("content-type", "application/json; charset=utf-8");
  result.set("cache-control", "no-store");
  result.set("x-content-type-options", "nosniff");
  return new Response(JSON.stringify(body), { status, headers: result });
}

export function errorEnvelope(error: HttpError, requestId: string): ErrorEnvelope {
  return {
    error: {
      status: error.status,
      code: error.code,
      message: error.message,
      details: error.details,
      requestId,
    },
  };
}

/**
 * Turns anything thrown into an error response. Unknown errors become a 500
 * with a fixed message: no stack trace or internal message leaves the function.
 */
export function errorResponse(error: unknown, requestId: string, headers: HeadersInit = {}): Response {
  const known = error instanceof HttpError
    ? error
    : new HttpError(500, "internal_error", "The server could not complete the request.");
  const merged = new Headers(headers);
  new Headers(known.headers).forEach((value, key) => merged.set(key, value));
  merged.set("x-request-id", requestId);
  return json(errorEnvelope(known, requestId), known.status, merged);
}

export function assertMethod(request: Request, allowed: readonly string[]): void {
  if (!allowed.includes(request.method)) {
    throw new HttpError(
      405,
      "method_not_allowed",
      `Use ${allowed.join(" or ")}.`,
      { allowed: [...allowed] },
      { allow: allowed.join(", ") },
    );
  }
}

/**
 * Reads a JSON body as text after checking its content type and size, before
 * any database or provider call: for a signature that covers the raw body
 * (Standard Webhooks), verify the text, then parse it with parseJsonText.
 * `maxBytes` comes from operational_policy.json.
 */
export async function readTextBody(request: Request, maxBytes: number): Promise<string> {
  const type = request.headers.get("content-type") ?? "";
  if (!/^application\/json\s*(;|$)/i.test(type)) {
    throw new HttpError(415, "unsupported_media_type", "Send the body as application/json.");
  }
  const declared = Number(request.headers.get("content-length") ?? "0");
  if (Number.isFinite(declared) && declared > maxBytes) {
    throw new HttpError(413, "payload_too_large", `The body must be at most ${maxBytes} bytes.`);
  }
  const bytes = new Uint8Array(await request.arrayBuffer());
  if (bytes.byteLength > maxBytes) {
    throw new HttpError(413, "payload_too_large", `The body must be at most ${maxBytes} bytes.`);
  }
  return new TextDecoder().decode(bytes);
}

/** Parses a body read with readTextBody; invalid JSON answers 400. */
export function parseJsonText(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "invalid_json", "The body is not valid JSON.");
  }
}

/**
 * Reads a JSON body after checking its content type and size, before any
 * database or provider call. `maxBytes` comes from operational_policy.json.
 */
export async function readJsonBody(request: Request, maxBytes: number): Promise<unknown> {
  return parseJsonText(await readTextBody(request, maxBytes));
}

/**
 * CORS headers for an allowed origin. An origin outside the allow-list (or an
 * empty allow-list) gets no CORS headers, so browsers block the response.
 */
export function corsHeaders(request: Request, allowedOrigins: readonly string[]): Headers {
  const headers = new Headers();
  const origin = request.headers.get("origin");
  if (origin && allowedOrigins.includes(origin)) {
    headers.set("access-control-allow-origin", origin);
    headers.set(
      "access-control-allow-headers",
      "authorization, x-client-info, apikey, content-type, idempotency-key, x-request-id",
    );
    headers.set("access-control-allow-methods", "GET, POST, PATCH, DELETE, OPTIONS");
    headers.set("access-control-max-age", "600");
  }
  headers.set("vary", "Origin");
  return headers;
}

/** Answers a CORS preflight, or returns undefined when the request is not one. */
export function preflight(request: Request, allowedOrigins: readonly string[]): Response | undefined {
  if (request.method !== "OPTIONS") return undefined;
  return new Response(null, { status: 204, headers: corsHeaders(request, allowedOrigins) });
}

/** Adds headers to a response without dropping the ones it already has. */
export function withHeaders(response: Response, extra: Headers): Response {
  const headers = new Headers(response.headers);
  extra.forEach((value, key) => headers.set(key, value));
  return new Response(response.body, { status: response.status, headers });
}
