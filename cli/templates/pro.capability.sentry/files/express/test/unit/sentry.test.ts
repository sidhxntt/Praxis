import { afterEach, describe, expect, it, vi } from "vitest";
import { ConfigError } from "../../src/config/index.js";
import { scrubEvent } from "../../src/platform/sentry.js";
import { buildApp, route, testConfig, withServer } from "../support/app.js";

const reported = vi.hoisted(() => [] as Array<{ error: unknown; request: { id: string; method: string; path: string } }>);
vi.mock("../../src/platform/sentry.js", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../src/platform/sentry.js")>()),
  reportRequestError: (error: unknown, request: { id: string; method: string; path: string }) => {
    reported.push({ error, request });
  },
}));

afterEach(() => {
  reported.length = 0;
});

describe("Sentry configuration", () => {
  it("is off without a DSN and reads the environment name", () => {
    expect(testConfig().sentry).toEqual({ dsn: undefined, environment: "test" });
    expect(testConfig({ SENTRY_DSN: "https://public@o0.ingest.sentry.io/1", SENTRY_ENVIRONMENT: "staging" }).sentry).toEqual({
      dsn: "https://public@o0.ingest.sentry.io/1",
      environment: "staging",
    });
  });

  it("refuses a value that is not a DSN the SDK accepts, naming the variable", () => {
    expect(() => testConfig({ SENTRY_DSN: "not-a-dsn" })).toThrow(ConfigError);
    expect(() => testConfig({ SENTRY_DSN: "not-a-dsn" })).toThrow(/SENTRY_DSN/);
    // @sentry/node rejects a public key with a dash and would then send nothing.
    expect(() => testConfig({ SENTRY_DSN: "https://public-key@o0.ingest.sentry.io/1" })).toThrow(/SENTRY_DSN/);
    expect(testConfig({ SENTRY_DSN: "http://key@127.0.0.1:9000/1" }).sentry.dsn).toBe("http://key@127.0.0.1:9000/1");
  });

  it("refuses a plain-HTTP DSN in production", () => {
    const production = { NODE_ENV: "production", LOG_LEVEL: "info" };
    expect(() => testConfig({ ...production, SENTRY_DSN: "http://public@sentry.internal/1" })).toThrow(
      /SENTRY_DSN must use https in production/,
    );
    expect(testConfig({ ...production, SENTRY_DSN: "https://public@sentry.internal/1" }).sentry.dsn).toBe(
      "https://public@sentry.internal/1",
    );
  });
});

describe("scrubEvent", () => {
  it("removes credentials, cookies, query strings, bodies and the client IP", () => {
    const event = scrubEvent({
      request: {
        url: "https://api.example.com/api/v1/orders?token=abc",
        query_string: "token=abc",
        cookies: { session: "secret" },
        data: { password: "secret" },
        headers: { Authorization: "Bearer secret", cookie: "session=secret", "x-api-key": "secret", "user-agent": "test" },
      },
      user: { id: "user-1", ip_address: "203.0.113.9", email: "someone@example.com" },
    });
    expect(event).toEqual({
      request: { url: "https://api.example.com/api/v1/orders", headers: { "user-agent": "test" } },
      user: { id: "user-1" },
    });
  });
});

describe("error reporting middleware", () => {
  it("reports a failing handler (500) and not a client error (4xx)", async () => {
    const failing = route("GET", "/api/v1/_test/boom", () => {
      throw new Error("handler failed");
    });
    await withServer(buildApp({ middleware: [failing] }).app, async (url) => {
      expect((await fetch(`${url}/api/v1/_test/boom?token=abc`)).status).toBe(500);
      expect((await fetch(`${url}/api/v1/_test/missing`)).status).toBe(404);
    });
    expect(reported).toHaveLength(1);
    expect(reported[0]!.request).toMatchObject({ method: "GET", path: "/api/v1/_test/boom" });
    expect((reported[0]!.error as Error).message).toBe("handler failed");
  });
});
