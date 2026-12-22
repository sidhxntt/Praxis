import type { RequestHandler } from "express";
import { AUDIT_EVENT_TYPE, AUDITED_METHODS, type AuditTrail } from "../../platform/audit.js";

/**
 * Writes an audit event (src/platform/audit.ts) for every POST, PUT, PATCH and
 * DELETE once its response has finished, whatever the outcome: refused and
 * failed attempts are recorded too. src/app.ts runs it right after the request
 * ID, before the rate limits, the body limit and Idempotency-Key, so a request
 * they refuse (429, 413, 409) is audited as well. The actor is the principal an auth
 * middleware put in `response.locals.principal`, or "anonymous". A failure to
 * store the event is logged as an error with the request ID; the response has
 * already been sent.
 */
export function auditTrail(trail: AuditTrail): RequestHandler {
  return (request, response, next) => {
    if (!AUDITED_METHODS.has(request.method)) {
      next();
      return;
    }
    const path = request.originalUrl.split("?")[0] ?? request.path;
    let recorded = false;
    const record = () => {
      if (recorded) return;
      recorded = true;
      const principal = response.locals.principal as { id?: unknown } | undefined;
      trail
        .record({
          event_type: AUDIT_EVENT_TYPE,
          timestamp: new Date().toISOString(),
          request_id: request.id,
          actor: typeof principal?.id === "string" && principal.id ? principal.id : "anonymous",
          method: request.method,
          path,
          status: response.statusCode,
        })
        .catch((error: unknown) => request.log.error({ err: error, path }, "audit event could not be stored"));
    };
    response.on("finish", record);
    response.on("close", record);
    next();
  };
}
