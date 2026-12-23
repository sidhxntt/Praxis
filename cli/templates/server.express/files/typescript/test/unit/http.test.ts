import { describe, expect, it } from "vitest";
import { buildApp, captureLogger, readError, route, withServer } from "../support/app.js";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

describe("request IDs", () => {
  it("generates one, echoes it and puts it in the error envelope", async () => {
    const { app } = buildApp();
    await withServer(app, async (url) => {
      const response = await fetch(`${url}/api/v1/_test/missing`);
      const id = response.headers.get("x-request-id");
      expect(id).toMatch(UUID);
      expect(response.status).toBe(404);
      expect(await response.json()).toEqual({
        error: { status: 404, code: "route_not_found", message: "No route matches GET /api/v1/_test/missing.", requestId: id },
      });
    });
  });

  it("ignores an incoming X-Request-ID unless the caller is a trusted proxy", async () => {
    await withServer(buildApp().app, async (url) => {
      const response = await fetch(`${url}/api/v1/_test/missing`, { headers: { "X-Request-ID": "from-client" } });
      expect(response.headers.get("x-request-id")).not.toBe("from-client");
    });
    await withServer(buildApp({ env: { TRUSTED_PROXIES: "loopback" } }).app, async (url) => {
      const kept = await fetch(`${url}/api/v1/_test/missing`, { headers: { "X-Request-ID": "trace-123" } });
      expect(kept.headers.get("x-request-id")).toBe("trace-123");
      const forged = await fetch(`${url}/api/v1/_test/missing`, { headers: { "X-Request-ID": "badéid" } });
      expect(forged.headers.get("x-request-id")).toMatch(UUID);
    });
  });

  it("logs one JSON line per request with the request ID, and redacts credentials", async () => {
    const { logger, lines } = captureLogger();
    const echo = route("GET", "/api/v1/_test/echo", (request, response) => {
      request.log.info({ headers: request.headers }, "echo");
      response.json({ ok: true });
    });
    await withServer(buildApp({ logger, middleware: [echo] }).app, async (url) => {
      const response = await fetch(`${url}/api/v1/_test/echo?token=abc`, { headers: { Authorization: "Bearer secret-token" } });
      const id = response.headers.get("x-request-id");
      await response.json();
      await new Promise((resolve) => setTimeout(resolve, 20));
      const logged = lines();
      const access = logged.find((line) => line.msg === "request completed");
      expect(access).toMatchObject({ requestId: id, method: "GET", path: "/api/v1/_test/echo", status: 200, level: "info" });
      expect(JSON.stringify(logged)).not.toContain("secret-token");
      expect(JSON.stringify(logged)).not.toContain("token=abc");
    });
  });
});

describe("security headers and CORS", () => {
  it("sends Helmet's headers with framing denied and no HSTS outside production", async () => {
    await withServer(buildApp().app, async (url) => {
      const response = await fetch(`${url}/api/v1/_test/missing`);
      expect(response.headers.get("x-content-type-options")).toBe("nosniff");
      expect(response.headers.get("x-frame-options")).toBe("DENY");
      expect(response.headers.get("referrer-policy")).toBe("no-referrer");
      expect(response.headers.get("strict-transport-security")).toBeNull();
      expect(response.headers.get("x-powered-by")).toBeNull();
    });
  });

  it("sends HSTS in production", async () => {
    const { app } = buildApp({ env: { NODE_ENV: "production", CORS_ORIGIN: "https://app.example.com" } });
    await withServer(app, async (url) => {
      const response = await fetch(`${url}/api/v1/_test/missing`);
      expect(response.headers.get("strict-transport-security")).toContain("max-age=31536000");
    });
  });

  it("allows only the configured origins", async () => {
    await withServer(buildApp({ env: { CORS_ORIGIN: "http://localhost:3000" } }).app, async (url) => {
      const allowed = await fetch(`${url}/api/v1/_test/missing`, { headers: { Origin: "http://localhost:3000" } });
      expect(allowed.headers.get("access-control-allow-origin")).toBe("http://localhost:3000");
      const other = await fetch(`${url}/api/v1/_test/missing`, { headers: { Origin: "http://evil.example" } });
      expect(other.headers.get("access-control-allow-origin")).toBeNull();
    });
    await withServer(buildApp().app, async (url) => {
      const sameOriginOnly = await fetch(`${url}/api/v1/_test/missing`, { headers: { Origin: "http://localhost:3000" } });
      expect(sameOriginOnly.headers.get("access-control-allow-origin")).toBeNull();
    });
  });
});

describe("limits", () => {
  const accept = route("POST", "/api/v1/_test/things", (request, response) => {
    response.status(201).json({ received: request.body });
  });

  it("refuses a body over HTTP_BODY_LIMIT_BYTES with 413 and invalid JSON with 400", async () => {
    await withServer(buildApp({ env: { HTTP_BODY_LIMIT_BYTES: "64" }, middleware: [accept] }).app, async (url) => {
      const large = await fetch(`${url}/api/v1/_test/things`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: "x".repeat(200) }),
      });
      expect(large.status).toBe(413);
      expect((await readError(large)).code).toBe("payload_too_large");
      const malformed = await fetch(`${url}/api/v1/_test/things`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{",
      });
      expect(malformed.status).toBe(400);
      expect((await readError(malformed)).code).toBe("invalid_json");
    });
  });

  it("rate limits globally and applies the stricter auth limit under /api/v1/auth", async () => {
    const env = { RATE_LIMIT_MAX: "5", AUTH_RATE_LIMIT_MAX: "2" };
    await withServer(buildApp({ env }).app, async (url) => {
      const auth = [];
      for (let i = 0; i < 3; i += 1) auth.push((await fetch(`${url}/api/v1/auth/login`)).status);
      expect(auth).toEqual([404, 404, 429]);
      const limited = await fetch(`${url}/api/v1/auth/login`);
      expect(limited.headers.get("retry-after")).toMatch(/^\d+$/);
      expect(await readError(limited)).toMatchObject({ status: 429, code: "rate_limited" });
      // Two more requests reach the global limit of 5 (the auth requests counted too).
      const statuses = [];
      for (let i = 0; i < 2; i += 1) statuses.push((await fetch(`${url}/api/v1/_test/other`)).status);
      expect(statuses).toEqual([404, 429]);
      expect((await fetch(`${url}/api/v1/health/live`)).status).toBe(200);
    });
  });
});

describe("errors", () => {
  const explode = route("GET", "/api/v1/_test/explode", () => {
    throw new Error("database password is hunter2");
  });

  it("answers an unexpected error with a generic 500 in production and logs it with the request ID", async () => {
    const { logger, lines } = captureLogger();
    const { app } = buildApp({ env: { NODE_ENV: "production", CORS_ORIGIN: "https://app.example.com" }, logger, middleware: [explode] });
    await withServer(app, async (url) => {
      const response = await fetch(`${url}/api/v1/_test/explode`);
      const body = await response.json();
      expect(response.status).toBe(500);
      expect(body).toEqual({
        error: {
          status: 500,
          code: "internal_error",
          message: "An unexpected error occurred.",
          requestId: response.headers.get("x-request-id"),
        },
      });
      expect(JSON.stringify(body)).not.toContain("hunter2");
      const failure = lines().find((line) => line.msg === "request failed");
      expect(failure).toMatchObject({ level: "error", requestId: response.headers.get("x-request-id") });
    });
  });
});
