// A small HTTP layer for the reference applications: routing, JSON bodies with
// a limit, one error envelope, request IDs, JSON access logs and graceful
// shutdown. It uses node:http only, so a reference solution needs no install.

import { createServer as createHttpServer } from "node:http";
import { randomUUID } from "node:crypto";

export const BODY_LIMIT_BYTES = 1024 * 1024;

export class HttpError extends Error {
  constructor(status, code, message, details, headers = {}) {
    super(message ?? code);
    this.status = status;
    this.code = code;
    this.details = details;
    /** Headers that belong with this error (Retry-After, WWW-Authenticate). */
    this.headers = headers;
  }
}

export const badRequest = (message, details) => new HttpError(400, "invalid_request", message, details);
export const unauthorized = (message = "authentication required") => new HttpError(401, "unauthenticated", message);
export const forbidden = (message = "not allowed") => new HttpError(403, "forbidden", message);
export const notFound = (message = "not found") => new HttpError(404, "not_found", message);
export const conflict = (message, details) => new HttpError(409, "conflict", message, details);
export const unprocessable = (message, details) => new HttpError(422, "unprocessable", message, details);

function log(fields) {
  process.stdout.write(`${JSON.stringify({ time: new Date().toISOString(), level: "info", ...fields })}\n`);
}

/** Compiles "/orders/:id" into a matcher. */
function compile(path) {
  const parts = path.split("/").filter((part) => part !== "");
  return (candidate) => {
    const given = candidate.split("/").filter((part) => part !== "");
    if (given.length !== parts.length) return null;
    const params = {};
    for (const [index, part] of parts.entries()) {
      if (part.startsWith(":")) params[part.slice(1)] = decodeURIComponent(given[index]);
      else if (part !== given[index]) return null;
    }
    return params;
  };
}

async function readJson(request) {
  const chunks = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size > BODY_LIMIT_BYTES) throw new HttpError(413, "payload_too_large", "request body is too large");
    chunks.push(chunk);
  }
  if (size === 0) return undefined;
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw badRequest("body must be JSON");
  }
}

function send(response, status, body, requestId, extraHeaders = {}) {
  const payload = body === undefined ? "" : `${JSON.stringify(body)}\n`;
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "content-length": Buffer.byteLength(payload),
    "x-request-id": requestId,
    "x-content-type-options": "nosniff",
    "x-frame-options": "DENY",
    "referrer-policy": "no-referrer",
    ...extraHeaders,
  });
  response.end(payload);
}

/**
 * Builds the server from a route table.
 * @param {{ method: string, path: string, handler: (ctx: object) => Promise<object|undefined>|object|undefined, status?: number }[]} routes
 */
export function createApp(routes, { state = {} } = {}) {
  const compiled = routes.map((route) => ({ ...route, match: compile(route.path) }));
  const ready = { shuttingDown: false, ...state };

  const server = createHttpServer(async (request, response) => {
    const requestId = request.headers["x-request-id"] ?? randomUUID();
    const started = Date.now();
    const url = new URL(request.url, "http://localhost");
    try {
      if (url.pathname === "/api/v1/health/live" && request.method === "GET") {
        return send(response, 200, { status: "ok" }, requestId);
      }
      if (url.pathname === "/api/v1/health/ready" && request.method === "GET") {
        return send(response, ready.shuttingDown ? 503 : 200, { status: ready.shuttingDown ? "shutting_down" : "ok" }, requestId);
      }
      let allowed = false;
      for (const route of compiled) {
        const params = route.match(url.pathname);
        if (!params) continue;
        allowed = true;
        if (route.method !== request.method) continue;
        const body = ["POST", "PUT", "PATCH"].includes(request.method) ? await readJson(request) : undefined;
        const result = await route.handler({
          params,
          query: Object.fromEntries(url.searchParams),
          body,
          headers: request.headers,
          requestId,
        });
        // A handler may add headers of its own (Location, Retry-After).
        return send(response, result?.status ?? route.status ?? 200, result?.body, requestId, result?.headers ?? {});
      }
      throw allowed ? new HttpError(405, "method_not_allowed", "method not allowed") : notFound();
    } catch (error) {
      const status = error instanceof HttpError ? error.status : 500;
      const code = error instanceof HttpError ? error.code : "internal_error";
      if (status >= 500) process.stderr.write(`${JSON.stringify({ time: new Date().toISOString(), level: "error", requestId, message: error?.message })}\n`);
      return send(response, status, { error: { status, code, message: error?.message ?? "error", details: error?.details, requestId } }, requestId, error?.headers ?? {});
    } finally {
      log({ requestId, method: request.method, path: url.pathname, status: response.statusCode, durationMs: Date.now() - started });
    }
  });

  return { server, ready };
}

/** Starts the server and drains in-flight requests on SIGTERM and SIGINT. */
export function listen({ server, ready }, port = Number(process.env.PORT ?? 4000)) {
  server.listen(port, () => log({ message: "listening", port }));
  const stop = (signal) => {
    ready.shuttingDown = true;
    log({ message: "shutting down", signal });
    // A startup hook that owns timers or workers sets ready.onShutdown to stop them.
    ready.onShutdown?.();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 20_000).unref();
  };
  process.on("SIGTERM", () => stop("SIGTERM"));
  process.on("SIGINT", () => stop("SIGINT"));
  return server;
}
