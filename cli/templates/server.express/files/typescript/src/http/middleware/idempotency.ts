import { createHash } from "node:crypto";
import type { Request, RequestHandler, Response } from "express";
import type { IdempotencyStore, StoredResponse } from "../../platform/idempotency.js";
import { BadRequestError, ConflictError } from "../errors.js";

export const IDEMPOTENCY_KEY_HEADER = "Idempotency-Key";
export const REPLAYED_HEADER = "Idempotent-Replayed";

/** Visible ASCII, 1 to 255 characters (a UUID is the usual choice). */
const VALID_KEY = /^[\x21-\x7e]{1,255}$/;
const PROTECTED_METHODS = new Set(["POST", "PATCH"]);

export interface IdempotencyOptions {
  store: IdempotencyStore;
  ttlSeconds: number;
  lockSeconds: number;
  /**
   * Whose keys these are; principalScope when omitted. Undefined means the
   * request is not recorded at all.
   */
  scope?: (request: Request, response: Response) => string | undefined;
}

/**
 * Keys belong to the caller. The authenticate step (AppDependencies.authenticate,
 * run just before this middleware) records the principal of valid credentials
 * on response.locals.principal, so two signed-in callers who pick the same key
 * never see each other's responses. Where nothing records one, such as a
 * sign-in of your own that only the routes check, the keys belong to the
 * credentials themselves. A request without credentials shares the "anonymous"
 * scope, which only routes that need no sign-in can answer with anything but a
 * 401. A request whose credentials were refused
 * (response.locals.authenticationFailed) is not recorded: its route answers
 * 401, and that answer must not be replayed to anyone.
 */
export function principalScope(request: Request, response: Response): string | undefined {
  if (response.locals.authenticationFailed === true) return undefined;
  const id = (response.locals.principal as { id?: unknown } | undefined)?.id;
  if (typeof id === "string" && id.length > 0) return `principal:${id}`;
  const credentials = [request.get("Authorization") ?? "", request.get("Cookie") ?? ""];
  if (credentials.every((value) => value === "")) return "anonymous";
  return `credential:${createHash("sha256").update(credentials.join("\n")).digest("hex").slice(0, 32)}`;
}

/**
 * Makes POST and PATCH safe to retry. A request with an Idempotency-Key header
 * runs once; its response (status, content type, body) is stored in PostgreSQL
 * and replayed, with `Idempotent-Replayed: true`, for every retry with the same
 * key and the same request for IDEMPOTENCY_TTL_SECONDS.
 *
 * - The same key with a different method, path or body: 409 idempotency_key_reused.
 * - The same key while the first request still runs: 409 idempotency_request_in_progress.
 * - A 5xx response is not stored, so the retry runs again.
 * - Requests without the header are not affected.
 * - Keys are scoped to the caller (principalScope).
 */
export function idempotency(options: IdempotencyOptions): RequestHandler {
  const { store, ttlSeconds, lockSeconds } = options;
  return async (request, response, next) => {
    if (!PROTECTED_METHODS.has(request.method)) return next();
    const key = request.get(IDEMPOTENCY_KEY_HEADER);
    if (key === undefined) return next();
    if (!VALID_KEY.test(key)) {
      throw new BadRequestError("Idempotency-Key must be 1 to 255 visible ASCII characters, such as a UUID.", "invalid_idempotency_key");
    }
    const scope = (options.scope ?? principalScope)(request, response);
    if (scope === undefined) return next();
    const fingerprint = fingerprintRequest(request);
    const outcome = await store.begin({ scope, key, fingerprint, ttlSeconds, lockSeconds });
    switch (outcome.kind) {
      case "replay":
        replay(response, outcome.response);
        return;
      case "mismatch":
        throw new ConflictError("This Idempotency-Key was already used for a different request.", "idempotency_key_reused");
      case "in_progress":
        throw new ConflictError(
          "A request with this Idempotency-Key is still being processed. Retry shortly.",
          "idempotency_request_in_progress",
          {
            headers: { "Retry-After": "1" },
          },
        );
      case "started":
        recordResponse(request, response, { store, scope, key, fingerprint });
        next();
    }
  };
}

/** SHA-256 over the method, the path with its query, and the parsed body with sorted keys. */
export function fingerprintRequest(request: Request): string {
  return createHash("sha256")
    .update(`${request.method}\n${request.originalUrl}\n${canonicalJson(request.body ?? null)}`)
    .digest("hex");
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(",")}]`;
  if (value && typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, item]) => item !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([name, item]) => `${JSON.stringify(name)}:${canonicalJson(item)}`).join(",")}}`;
  }
  return JSON.stringify(value) ?? "null";
}

function replay(response: Response, stored: StoredResponse): void {
  response.status(stored.status);
  response.setHeader(REPLAYED_HEADER, "true");
  if (stored.contentType) response.setHeader("Content-Type", stored.contentType);
  response.send(stored.body);
}

interface Claim {
  store: IdempotencyStore;
  scope: string;
  key: string;
  fingerprint: string;
}

/**
 * Stores the response before it is sent, so a retry that arrives the moment
 * the client sees the answer is already a replay. Responses written with
 * res.end alone are stored when they finish; a request the client abandons
 * before any response releases its key.
 */
function recordResponse(request: Request, response: Response, claim: Claim): void {
  const { store, scope, key, fingerprint } = claim;
  const originalSend = response.send.bind(response);
  let settled = false;

  const persist = (body: string): Promise<void> => {
    const status = response.statusCode;
    if (status >= 500) return store.release({ scope, key, fingerprint });
    const contentType = response.getHeader("Content-Type");
    return store.complete({
      scope,
      key,
      fingerprint,
      response: { status, body, contentType: contentType === undefined ? null : String(contentType) },
    });
  };

  response.send = function send(body?: unknown) {
    // res.json and res.send(object) serialise and call send again with a string.
    if (!settled && body !== null && typeof body === "object" && !Buffer.isBuffer(body) && !(body instanceof Uint8Array)) {
      return response.json(body);
    }
    if (settled) return originalSend(body);
    settled = true;
    const text = body === undefined ? "" : Buffer.isBuffer(body) ? body.toString("utf8") : String(body);
    persist(text)
      .catch((error: unknown) => request.log.error({ err: error }, "could not store the idempotent response"))
      .finally(() => originalSend(body));
    return response;
  } as Response["send"];

  response.on("finish", () => {
    if (settled) return;
    settled = true;
    persist("").catch((error: unknown) => request.log.error({ err: error }, "could not store the idempotent response"));
  });
  response.on("close", () => {
    if (settled || response.writableFinished) return;
    settled = true;
    store
      .release({ scope, key, fingerprint })
      .catch((error: unknown) => request.log.error({ err: error }, "could not release the idempotency key"));
  });
}
