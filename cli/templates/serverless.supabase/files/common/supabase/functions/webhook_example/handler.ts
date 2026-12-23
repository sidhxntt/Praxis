// webhook_example: receives a database webhook (or any provider that can send
// a header) and hands the event to `process`. The caller is authenticated
// with a shared secret before the body is read; an optional Idempotency-Key
// makes provider retries safe.

import { assertMethod, errorResponse, HttpError, json, readJsonBody } from "../_shared/http.ts";
import {
  idempotencyKeyFrom,
  type IdempotencyStore,
  requestFingerprint,
  withIdempotency,
} from "../_shared/idempotency.ts";
import type { Logger } from "../_shared/observability.ts";

export const IDEMPOTENCY_SCOPE = "webhook_example";

/** The shape Supabase database webhooks send. */
export interface DatabaseEvent {
  type: "INSERT" | "UPDATE" | "DELETE";
  table: string;
  schema: string;
  record: Record<string, unknown> | null;
  old_record: Record<string, unknown> | null;
}

export interface WebhookDeps {
  /**
   * Authenticates the caller; index.ts wires the verifier from _shared/auth.ts
   * (verifyWebhookSecret), so the auth mode is visible where doctor --architecture looks.
   */
  verifyCaller: (request: Request) => Promise<void>;
  maxBodyBytes: number;
  idempotency: { store: IdempotencyStore; ttlSeconds: number };
  /** The work this webhook does. Change state through one narrow RPC, never a second write path. */
  process: (event: DatabaseEvent) => Promise<void>;
  logger: Logger;
}

const IDENTIFIER = /^[a-z_][a-z0-9_]{0,62}$/;
const TYPES = new Set(["INSERT", "UPDATE", "DELETE"]);

function isRecordOrNull(value: unknown): value is Record<string, unknown> | null {
  return value === null || (typeof value === "object" && !Array.isArray(value));
}

/** Checks the body's shape and returns it typed, or throws 422 with field details. */
export function parseDatabaseEvent(input: unknown): DatabaseEvent {
  const details: Record<string, string[]> = {};
  const body = (input ?? {}) as Record<string, unknown>;
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw new HttpError(422, "validation_failed", "The body must be a JSON object.", { body: ["Expected an object."] });
  }
  if (typeof body.type !== "string" || !TYPES.has(body.type)) details.type = ["Expected INSERT, UPDATE or DELETE."];
  if (typeof body.table !== "string" || !IDENTIFIER.test(body.table)) details.table = ["Expected a table name."];
  if (typeof body.schema !== "string" || !IDENTIFIER.test(body.schema)) details.schema = ["Expected a schema name."];
  if (!isRecordOrNull(body.record ?? null)) details.record = ["Expected an object or null."];
  if (!isRecordOrNull(body.old_record ?? null)) details.old_record = ["Expected an object or null."];
  if (Object.keys(details).length > 0) {
    throw new HttpError(422, "validation_failed", "The webhook body is invalid.", details);
  }
  return {
    type: body.type as DatabaseEvent["type"],
    table: body.table as string,
    schema: body.schema as string,
    record: (body.record ?? null) as Record<string, unknown> | null,
    old_record: (body.old_record ?? null) as Record<string, unknown> | null,
  };
}

export async function handleWebhook(request: Request, deps: WebhookDeps): Promise<Response> {
  const { logger } = deps;
  const headers = new Headers({ "x-request-id": logger.requestId });
  try {
    assertMethod(request, ["POST"]);
    await deps.verifyCaller(request);
    const key = idempotencyKeyFrom(request);
    const event = parseDatabaseEvent(await readJsonBody(request, deps.maxBodyBytes));

    const work = async () => {
      await deps.process(event);
      return { status: 200, body: { received: true, type: event.type, table: event.table } };
    };

    if (!key) {
      const result = await work();
      logger.info("webhook_processed", { status: result.status, type: event.type, table: event.table });
      return json(result.body, result.status, headers);
    }

    const result = await withIdempotency({
      store: deps.idempotency.store,
      scope: IDEMPOTENCY_SCOPE,
      key,
      fingerprint: await requestFingerprint({ method: "POST", path: "/webhook_example", body: event }),
      ttlSeconds: deps.idempotency.ttlSeconds,
    }, work);
    if (result.replayed) headers.set("idempotent-replayed", "true");
    logger.info("webhook_processed", {
      status: result.status,
      type: event.type,
      table: event.table,
      replayed: result.replayed,
    });
    return json(result.body, result.status, headers);
  } catch (error) {
    const status = error instanceof HttpError ? error.status : 500;
    logger.log(status >= 500 ? "error" : "warn", "request_failed", {
      status,
      code: error instanceof HttpError ? error.code : "internal_error",
      ...(status >= 500 ? { error } : {}),
    });
    return errorResponse(error, logger.requestId, headers);
  }
}
