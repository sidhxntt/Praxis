// Unit tests for convex/_shared/: verifiers, the error envelope, CORS, body
// checks and log redaction.
import { ConvexError } from "convex/values";
import { describe, expect, it, vi } from "vitest";
import {
  requireOperator,
  timingSafeEqual,
  verifyStandardWebhook,
  verifyWebhookSecret,
} from "../convex/_shared/auth";
import { AppError, asAppError, ERROR_STATUS, toEnvelope } from "../convex/_shared/errors";
import { corsHeaders, errorResponse, readJsonText } from "../convex/_shared/http";
import { logEvent, REDACTED, redact } from "../convex/_shared/observability";

const refused = (code: string) => expect.objectContaining({ data: expect.objectContaining({ code }) });

async function standardSignature(secretBase64: string, id: string, timestamp: string, body: string) {
  const key = await crypto.subtle.importKey(
    "raw",
    Uint8Array.from(atob(secretBase64), (character) => character.charCodeAt(0)),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(`${id}.${timestamp}.${body}`)));
  return btoa(String.fromCharCode(...signature));
}

describe("auth verifiers", () => {
  it("timingSafeEqual compares contents", async () => {
    expect(await timingSafeEqual("same-value", "same-value")).toBe(true);
    expect(await timingSafeEqual("same-value", "same-valuf")).toBe(false);
    expect(await timingSafeEqual("short", "a-much-longer-value")).toBe(false);
  });

  it("verifyWebhookSecret accepts the shared secret and refuses anything else", async () => {
    const withHeader = (value?: string) =>
      new Request("https://example.test/hook", { method: "POST", headers: value ? { "X-Webhook-Secret": value } : {} });
    await expect(verifyWebhookSecret(withHeader("right-secret"), "right-secret")).resolves.toBeUndefined();
    await expect(verifyWebhookSecret(withHeader("wrong-secret"), "right-secret")).rejects.toEqual(refused("unauthenticated"));
    await expect(verifyWebhookSecret(withHeader(), "right-secret")).rejects.toEqual(refused("unauthenticated"));
  });

  it("verifyStandardWebhook checks the HMAC signature and the timestamp window", async () => {
    const secret = btoa("test-only-standard-webhook-key");
    const now = Date.UTC(2026, 0, 1);
    const timestamp = String(now / 1000);
    const body = '{"type":"user.created"}';
    const signature = await standardSignature(secret, "msg_1", timestamp, body);
    const request = (sig: string, ts = timestamp) =>
      new Request("https://example.test/hook", {
        method: "POST",
        headers: { "webhook-id": "msg_1", "webhook-timestamp": ts, "webhook-signature": `v1,bad v1,${sig}` },
      });
    await expect(verifyStandardWebhook(request(signature), body, `whsec_${secret}`, now)).resolves.toBeUndefined();
    await expect(verifyStandardWebhook(request(signature), `${body} `, `whsec_${secret}`, now)).rejects.toEqual(refused("unauthenticated"));
    await expect(verifyStandardWebhook(request(signature), body, `whsec_${secret}`, now + 301_000)).rejects.toEqual(refused("unauthenticated"));
    await expect(verifyStandardWebhook(request("AAAA"), body, `whsec_${secret}`, now)).rejects.toEqual(refused("unauthenticated"));
  });

  it("requireOperator wants the operator secret as a bearer token", async () => {
    const withAuth = (value: string) => new Request("https://example.test/op", { headers: { Authorization: value } });
    await expect(requireOperator(withAuth("Bearer operator-secret"), "operator-secret")).resolves.toBeUndefined();
    await expect(requireOperator(withAuth("Bearer nope"), "operator-secret")).rejects.toEqual(refused("unauthenticated"));
    await expect(requireOperator(withAuth("operator-secret"), "operator-secret")).rejects.toEqual(refused("unauthenticated"));
  });
});

describe("error envelope", () => {
  it("carries status, code, message, details and requestId", () => {
    const error = new AppError("validation_failed", "Bad input.", { details: { title: ["Enter a title."] } });
    expect(toEnvelope(error.withRequestId("req-1"), null)).toEqual({
      status: 422,
      code: "validation_failed",
      message: "Bad input.",
      details: { title: ["Enter a title."] },
      requestId: "req-1",
    });
  });

  it("keeps the code of an AppError that crossed ctx.runMutation as a plain ConvexError", () => {
    // A real backend rethrows a called mutation's error as a ConvexError with the same data.
    const crossed = new ConvexError({ ...new AppError("idempotency_conflict", "Key reused.").data });
    expect(asAppError(crossed)?.status).toBe(409);
    expect(toEnvelope(crossed, "req-4")).toMatchObject({ status: 409, code: "idempotency_conflict", requestId: "req-4" });
    expect(asAppError(new ConvexError("just a message"))).toBeUndefined();
  });

  it("hides unknown errors behind internal_error", () => {
    expect(toEnvelope(new Error("database password is hunter2"), "req-2")).toEqual({
      status: 500,
      code: "internal_error",
      message: "Something went wrong.",
      details: null,
      requestId: "req-2",
    });
  });

  it("maps every code to the status the server stacks use", () => {
    expect(ERROR_STATUS).toMatchObject({
      validation_failed: 422,
      unauthenticated: 401,
      forbidden: 403,
      not_found: 404,
      idempotency_conflict: 409,
      rate_limited: 429,
      internal_error: 500,
    });
  });

  it("errorResponse sets Retry-After for rate_limited", async () => {
    const response = errorResponse(
      new AppError("rate_limited", "Slow down.", { details: { retryAfter: ["30"] } }),
      "req-3",
    );
    expect(response.status).toBe(429);
    expect(response.headers.get("Retry-After")).toBe("30");
    expect(response.headers.get("X-Request-ID")).toBe("req-3");
    expect(await response.json()).toMatchObject({ error: { code: "rate_limited", requestId: "req-3" } });
  });
});

describe("http helpers", () => {
  it("sends CORS headers only for listed origins", () => {
    const from = (origin: string) => new Request("https://example.test/", { headers: { Origin: origin } });
    expect(corsHeaders(from("https://app.example.test"), ["https://app.example.test"]).get("Access-Control-Allow-Origin")).toBe(
      "https://app.example.test",
    );
    expect(corsHeaders(from("https://evil.example.test"), ["https://app.example.test"]).has("Access-Control-Allow-Origin")).toBe(false);
    expect(corsHeaders(from("https://app.example.test"), []).has("Access-Control-Allow-Origin")).toBe(false);
  });

  it("checks content type and size before parsing", async () => {
    const request = (body: string, type = "application/json") =>
      new Request("https://example.test/", { method: "POST", headers: { "Content-Type": type }, body });
    await expect(readJsonText(request("{}"))).resolves.toBe("{}");
    await expect(readJsonText(request("{}", "text/plain"))).rejects.toEqual(refused("unsupported_media_type"));
    await expect(readJsonText(request("x".repeat(20)), 10)).rejects.toEqual(refused("payload_too_large"));
  });
});

describe("observability", () => {
  it("redacts sensitive fields at any depth", () => {
    expect(redact({ fn: "f", token: "t", nested: { apiKey: "k", email: "e", noteId: "n" } })).toEqual({
      fn: "f",
      token: REDACTED,
      nested: { apiKey: REDACTED, email: REDACTED, noteId: "n" },
    });
  });

  it("writes one JSON line with the schema key", () => {
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    logEvent({ fn: "test.fn", event: "ok", requestId: "req-4", elapsedMs: 3, authorization: "Bearer x" });
    expect(log).toHaveBeenCalledTimes(1);
    expect(JSON.parse(String(log.mock.calls[0]![0]))).toEqual({
      schema: "praxis.log.v1",
      fn: "test.fn",
      event: "ok",
      requestId: "req-4",
      elapsedMs: 3,
      authorization: REDACTED,
    });
    log.mockRestore();
  });
});
