import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { auditTrail } from "../../src/http/middleware/audit.js";
import { createAuditTrail, type AuditTrail } from "../../src/platform/audit.js";
import type { DatabaseAdapter } from "../../src/platform/database.js";
import { createLogger } from "../../src/platform/logger.js";
import { buildApp, withServer } from "../support/app.js";
import { connect } from "./support.js";

/** The audit trail against the real PostgreSQL at DATABASE_URL, with the migrations applied. */
let database: DatabaseAdapter;
let trail: AuditTrail;

beforeAll(async () => {
  database = await connect();
  trail = createAuditTrail(database.client, createLogger({ level: "silent", service: "test" }), { retentionDays: 365 });
});

afterAll(async () => {
  await database.stop!();
});

describe("the audit_events table", () => {
  it("receives one row per mutating request through the middleware", async () => {
    const path = `/api/v1/_test/audit-${randomUUID()}`;
    let requestId: string | null = null;
    await withServer(buildApp({ audit: auditTrail(trail) }).app, async (url) => {
      const response = await fetch(`${url}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      requestId = response.headers.get("x-request-id");
      expect(response.status).toBe(404);
    });
    let rows: Array<{ requestId: string; actor: string; method: string; status: number; eventType: string }> = [];
    for (let attempt = 0; attempt < 50 && rows.length === 0; attempt += 1) {
      rows = await database.client.auditEvent.findMany({ where: { path } });
      if (rows.length === 0) await new Promise((resolve) => setTimeout(resolve, 100));
    }
    expect(rows).toEqual([
      expect.objectContaining({ requestId, actor: "anonymous", method: "POST", status: 404, eventType: "audit.http_mutation" }),
    ]);
  });

  it("refuses to change a stored event", async () => {
    const path = `/api/v1/_test/audit-${randomUUID()}`;
    await trail.record({
      event_type: "audit.http_mutation",
      timestamp: new Date().toISOString(),
      request_id: randomUUID(),
      actor: "anonymous",
      method: "DELETE",
      path,
      status: 204,
    });
    await expect(database.client.auditEvent.updateMany({ where: { path }, data: { status: 200 } })).rejects.toThrow(
      /audit_events rows cannot be changed/,
    );
  });

  it("deletes only the events past the retention period", async () => {
    const old = `/api/v1/_test/audit-old-${randomUUID()}`;
    const recent = `/api/v1/_test/audit-recent-${randomUUID()}`;
    const longAgo = new Date(Date.now() - 400 * 24 * 3_600_000).toISOString();
    await trail.record({
      event_type: "audit.http_mutation",
      timestamp: longAgo,
      request_id: randomUUID(),
      actor: "anonymous",
      method: "POST",
      path: old,
      status: 201,
    });
    await trail.record({
      event_type: "audit.http_mutation",
      timestamp: new Date().toISOString(),
      request_id: randomUUID(),
      actor: "anonymous",
      method: "POST",
      path: recent,
      status: 201,
    });
    expect(await trail.purge()).toBeGreaterThanOrEqual(1);
    expect(await database.client.auditEvent.count({ where: { path: old } })).toBe(0);
    expect(await database.client.auditEvent.count({ where: { path: recent } })).toBe(1);
  });
});
