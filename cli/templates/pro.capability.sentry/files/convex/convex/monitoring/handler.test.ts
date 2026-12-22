// Vitest for Sentry reporting: the envelope it sends, what it leaves out, and
// that it stays off without a DSN.
import { afterEach, describe, expect, it, vi } from "vitest";
import { AppError } from "../_shared/errors";
import { captureErrors, captureException, parseDsn } from "../_shared/sentry";
import { sendSentryCheck, SENTRY_CHECK_MESSAGE } from "./handler";
import { sentryCheck } from "./internal";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("parseDsn", () => {
  it("turns a DSN into the envelope endpoint and the public key", () => {
    expect(parseDsn("https://abc123@o1.ingest.sentry.io/42")).toEqual({ endpoint: "https://o1.ingest.sentry.io/api/42/envelope/", publicKey: "abc123" });
    expect(parseDsn("not a dsn")).toBeNull();
    expect(parseDsn("https://o1.ingest.sentry.io/42")).toBeNull();
  });
});

describe("captureException", () => {
  it("sends the error's type, message and function name, and nothing else of the call", async () => {
    vi.stubEnv("SENTRY_DSN", "https://abc123@sentry.example.test/7");
    const fetchSpy = vi.fn(async () => new Response("{}", { status: 200 }));
    expect(await captureException(new TypeError("boom"), { fn: "orders.charge" }, { fetch: fetchSpy })).toBe(true);
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://sentry.example.test/api/7/envelope/");
    expect((init.headers as Record<string, string>)["X-Sentry-Auth"]).toContain("sentry_key=abc123");
    const [, item, event] = String(init.body).split("\n");
    expect(JSON.parse(item!)).toEqual({ type: "event" });
    expect(JSON.parse(event!)).toMatchObject({ level: "error", tags: { fn: "orders.charge" }, exception: { values: [{ type: "TypeError", value: "boom" }] } });
  });

  it("is off without SENTRY_DSN", async () => {
    const fetchSpy = vi.fn();
    expect(await captureException(new Error("x"), { fn: "f" }, { fetch: fetchSpy })).toBe(false);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("reports unexpected errors from captureErrors, not refusals", async () => {
    vi.stubEnv("SENTRY_DSN", "https://abc123@sentry.example.test/7");
    const fetchSpy = vi.fn(async () => new Response("{}", { status: 200 }));
    vi.stubGlobal("fetch", fetchSpy);
    await expect(captureErrors("f", async () => { throw new AppError("not_found", "Missing."); })).rejects.toThrow();
    expect(fetchSpy).not.toHaveBeenCalled();
    await expect(captureErrors("f", async () => { throw new Error("unexpected"); })).rejects.toThrow("unexpected");
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });
});

describe("monitoring.internal.sentryCheck", () => {
  it("sends the check error", async () => {
    vi.stubEnv("SENTRY_DSN", "https://abc123@sentry.example.test/7");
    const fetchSpy = vi.fn(async () => new Response("{}", { status: 200 }));
    expect(await sendSentryCheck({ fetch: fetchSpy })).toEqual({ sent: true });
    expect(String((fetchSpy.mock.calls[0] as unknown as [string, RequestInit])[1].body)).toContain(SENTRY_CHECK_MESSAGE);
  });

  it("is internal: no client can call it", () => {
    expect((sentryCheck as unknown as { isInternal?: boolean }).isInternal).toBe(true);
    expect((sentryCheck as unknown as { isPublic?: boolean }).isPublic).toBeUndefined();
  });
});
