import type { Database } from "./database.js";
import type { LifecycleComponent } from "./lifecycle.js";
import type { Logger } from "./logger.js";

/**
 * The audit trail (compliance-audit): one event per mutating request, stored
 * in the audit_events table (prisma/schema.prisma, model AuditEvent) and
 * written as a structured log line, so it reaches the log pipeline too. The
 * fields match ops/compliance/audit-event.schema.json, shared with the Django
 * and Go services. The table refuses UPDATE (a trigger in its migration);
 * rows older than AUDIT_RETENTION_DAYS are deleted by the purger below.
 */

export const AUDIT_EVENT_TYPE = "audit.http_mutation";

/** The methods that change state, and so are audited. */
export const AUDITED_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

export interface AuditEvent {
  event_type: typeof AUDIT_EVENT_TYPE;
  /** When the response finished, ISO 8601 in UTC. */
  timestamp: string;
  request_id: string;
  /** The authenticated principal's ID, or "anonymous". */
  actor: string;
  method: string;
  /** The path without the query string. */
  path: string;
  status: number;
}

export interface AuditTrail {
  /** Stores and logs one event. Resolves once the row is written; rejects when it could not be. */
  record(event: AuditEvent): Promise<void>;
  /** Deletes events older than the retention period; returns how many. */
  purge(): Promise<number>;
}

export function createAuditTrail(db: Database, logger: Logger, config: { retentionDays: number }): AuditTrail {
  return {
    async record(event) {
      logger.info(event, "audit event");
      await db.auditEvent.create({
        data: {
          occurredAt: new Date(event.timestamp),
          eventType: event.event_type,
          requestId: event.request_id,
          actor: event.actor,
          method: event.method,
          path: event.path,
          status: event.status,
        },
      });
    },
    async purge() {
      const before = new Date(Date.now() - config.retentionDays * 24 * 3_600_000);
      const { count } = await db.auditEvent.deleteMany({ where: { occurredAt: { lt: before } } });
      return count;
    },
  };
}

/** Applies the retention period once at startup and then every interval, while the API runs. */
export function createAuditPurger(trail: AuditTrail, logger: Logger, intervalMs = 60 * 60_000): LifecycleComponent {
  let timer: NodeJS.Timeout | undefined;
  const purge = () =>
    trail
      .purge()
      .then((count) => {
        if (count > 0) logger.info({ count }, "audit events past their retention deleted");
      })
      .catch((error: unknown) => logger.warn({ err: error }, "could not delete audit events past their retention"));
  return {
    name: "audit-purger",
    async start() {
      void purge();
      timer = setInterval(() => void purge(), intervalMs);
      timer.unref();
    },
    async stop() {
      clearInterval(timer);
    },
  };
}
