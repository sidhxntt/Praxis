import { readFileSync } from "node:fs";
import type { RequestHandler } from "express";
import { describe, expect, it } from "vitest";
import { ConfigError } from "../../src/config/index.js";
import { auditTrail } from "../../src/http/middleware/audit.js";
import type { AuditEvent, AuditTrail } from "../../src/platform/audit.js";
import { buildApp, captureLogger, route, testConfig, withServer } from "../support/app.js";

/** An audit trail that keeps events in memory, or fails every write. */
function memoryTrail(fail = false): AuditTrail & { events: AuditEvent[] } {
  const events: AuditEvent[] = [];
  return {
    events,
    async record(event) {
      if (fail) throw new Error("database unavailable");
      events.push(event);
    },
    async purge() {
      return 0;
    },
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

describe("audit configuration", () => {
  it("keeps events for a year by default and reads AUDIT_RETENTION_DAYS", () => {
    expect(testConfig().audit).toEqual({ retentionDays: 365 });
    expect(testConfig({ AUDIT_RETENTION_DAYS: "730" }).audit).toEqual({ retentionDays: 730 });
    expect(() => testConfig({ AUDIT_RETENTION_DAYS: "0" })).toThrow(ConfigError);
    expect(() => testConfig({ AUDIT_RETENTION_DAYS: "a year" })).toThrow(/AUDIT_RETENTION_DAYS/);
  });

  it("refuses a retention shorter than 90 days in production", () => {
    const production = { NODE_ENV: "production", LOG_LEVEL: "info" };
    expect(() => testConfig({ ...production, AUDIT_RETENTION_DAYS: "30" })).toThrow(
      /AUDIT_RETENTION_DAYS must be at least 90 in production/,
    );
    expect(testConfig({ ...production, AUDIT_RETENTION_DAYS: "90" }).audit.retentionDays).toBe(90);
  });
});

describe("the audit middleware", () => {
  it("records every mutation with its outcome, request ID and actor, and no reads", async () => {
    const trail = memoryTrail();
    const signedIn: RequestHandler = (request, response, next) => {
      if (request.get("x-test-user")) response.locals.principal = { id: request.get("x-test-user") };
      next();
    };
    const created = route("POST", "/api/v1/_test/orders", (_request, response) => {
      response.status(201).json({ ok: true });
    });
    await withServer(buildApp({ audit: auditTrail(trail), middleware: [signedIn, created] }).app, async (url) => {
      const write = await fetch(`${url}/api/v1/_test/orders?token=abc`, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-Test-User": "user-1" },
        body: "{}",
      });
      expect(write.status).toBe(201);
      expect((await fetch(`${url}/api/v1/_test/missing`, { method: "DELETE" })).status).toBe(404);
      expect((await fetch(`${url}/api/v1/_test/orders`)).status).toBe(404);
      await settle();
      expect(trail.events).toEqual([
        expect.objectContaining({
          event_type: "audit.http_mutation",
          method: "POST",
          path: "/api/v1/_test/orders",
          status: 201,
          actor: "user-1",
          request_id: write.headers.get("x-request-id"),
        }),
        expect.objectContaining({ method: "DELETE", path: "/api/v1/_test/missing", status: 404, actor: "anonymous" }),
      ]);
    });
  });

  it("records mutations the rate limits refuse, brute-force logins included", async () => {
    const trail = memoryTrail();
    await withServer(buildApp({ audit: auditTrail(trail), env: { RATE_LIMIT_MAX: "1", AUTH_RATE_LIMIT_MAX: "1" } }).app, async (url) => {
      expect((await fetch(`${url}/api/v1/_test/orders`, { method: "POST" })).status).toBe(404);
      expect((await fetch(`${url}/api/v1/_test/orders`, { method: "POST" })).status).toBe(429);
    });
    await withServer(buildApp({ audit: auditTrail(trail), env: { AUTH_RATE_LIMIT_MAX: "1" } }).app, async (url) => {
      await fetch(`${url}/api/v1/auth/login`, { method: "POST" });
      expect((await fetch(`${url}/api/v1/auth/login`, { method: "POST" })).status).toBe(429);
    });
    await settle();
    expect(trail.events.map(({ path, status }) => ({ path, status }))).toEqual([
      { path: "/api/v1/_test/orders", status: 404 },
      { path: "/api/v1/_test/orders", status: 429 },
      { path: "/api/v1/auth/login", status: expect.any(Number) },
      { path: "/api/v1/auth/login", status: 429 },
    ]);
  });

  it("records a mutation the body limit refuses", async () => {
    const trail = memoryTrail();
    await withServer(buildApp({ audit: auditTrail(trail), env: { HTTP_BODY_LIMIT_BYTES: "16" } }).app, async (url) => {
      const response = await fetch(`${url}/api/v1/_test/orders`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ note: "x".repeat(64) }),
      });
      expect(response.status).toBe(413);
      await settle();
      expect(trail.events).toEqual([
        expect.objectContaining({
          method: "POST",
          path: "/api/v1/_test/orders",
          status: 413,
          request_id: response.headers.get("x-request-id"),
        }),
      ]);
    });
  });

  it("writes events that satisfy the shared audit event schema", async () => {
    const trail = memoryTrail();
    await withServer(buildApp({ audit: auditTrail(trail) }).app, async (url) => {
      await fetch(`${url}/api/v1/_test/anything`, { method: "PATCH" });
      await settle();
    });
    const schema = JSON.parse(readFileSync(new URL("../../ops/compliance/audit-event.schema.json", import.meta.url), "utf8")) as {
      required: string[];
      properties: Record<string, unknown>;
    };
    const [event] = trail.events;
    expect(Object.keys(event!).sort()).toEqual([...schema.required].sort());
    expect(Object.keys(schema.properties).sort()).toEqual(Object.keys(event!).sort());
    expect(Date.parse(event!.timestamp)).not.toBeNaN();
  });

  it("logs an error with the request ID when an event cannot be stored", async () => {
    const { logger, lines } = captureLogger();
    await withServer(buildApp({ logger, audit: auditTrail(memoryTrail(true)) }).app, async (url) => {
      const response = await fetch(`${url}/api/v1/_test/anything`, { method: "POST" });
      expect(response.status).toBe(404);
      await settle();
      expect(lines().find((line) => line.msg === "audit event could not be stored")).toMatchObject({
        level: "error",
        requestId: response.headers.get("x-request-id"),
      });
    });
  });
});
