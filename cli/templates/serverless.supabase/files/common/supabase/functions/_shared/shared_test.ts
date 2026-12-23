import { assert, assertEquals, assertMatch, assertNotEquals, assertRejects } from "@std/assert";
import { createHmac } from "node:crypto";
import {
  callerFromJwt,
  timingSafeEqualText,
  verifyServiceRoleBearer,
  verifyStandardWebhook,
  verifyWebhookSecret,
} from "./auth.ts";
import { errorResponse, HttpError, readJsonBody } from "./http.ts";
import {
  canonicalJson,
  databaseIdempotencyStore,
  idempotencyKeyFrom,
  requestFingerprint,
  withIdempotency,
} from "./idempotency.ts";
import { createLogger, redact, REDACTED, requestIdFrom } from "./observability.ts";
import { databaseRateLimiter, enforceRateLimit, type RpcCall, subjectHash } from "./rate_limit.ts";

// --- http -------------------------------------------------------------------

Deno.test("unknown errors become a generic 500 envelope", async () => {
  const response = errorResponse(new Error("secret internal detail"), "req-1");
  assertEquals(response.status, 500);
  assertEquals(await response.json(), {
    error: {
      status: 500,
      code: "internal_error",
      message: "The server could not complete the request.",
      details: {},
      requestId: "req-1",
    },
  });
});

Deno.test("readJsonBody refuses a declared length over the cap without reading", async () => {
  const request = new Request("http://localhost", {
    method: "POST",
    headers: { "content-type": "application/json", "content-length": "999999" },
    body: "{}",
  });
  const error = await assertRejects(() => readJsonBody(request, 10), HttpError);
  assertEquals(error.status, 413);
});

// --- observability ----------------------------------------------------------

Deno.test("redaction removes credentials and personal data at any depth", () => {
  const result = redact({
    userId: "u1",
    headers: { Authorization: "Bearer abc", cookie: "c" },
    nested: [{ phone: "+15550100", apiKey: "k", serviceRoleKey: "s" }],
  }) as Record<string, unknown>;
  assertEquals(result.userId, "u1");
  assertEquals((result.headers as Record<string, unknown>).Authorization, REDACTED);
  assertEquals((result.nested as Array<Record<string, unknown>>)[0].phone, REDACTED);
  assertEquals((result.nested as Array<Record<string, unknown>>)[0].apiKey, REDACTED);
  assertEquals((result.nested as Array<Record<string, unknown>>)[0].serviceRoleKey, REDACTED);
});

Deno.test("log fields cannot overwrite the envelope", () => {
  const lines: string[] = [];
  createLogger({ fn: "f", requestId: "req-123456", sink: (line) => lines.push(line) }).info("e", { fn: "spoof" });
  assertEquals(JSON.parse(lines[0]).fn, "f");
});

Deno.test("request ids come from a safe X-Request-ID or a new UUID", () => {
  assertEquals(requestIdFrom(new Request("http://x", { headers: { "x-request-id": "abc-12345678" } })), "abc-12345678");
  assertMatch(
    requestIdFrom(new Request("http://x", { headers: { "x-request-id": "<script>" } })),
    /^[0-9a-f-]{36}$/,
  );
});

// --- auth -------------------------------------------------------------------

Deno.test("secret comparison", async () => {
  assertEquals(await timingSafeEqualText("abc", "abc"), true);
  assertEquals(await timingSafeEqualText("abc", "abd"), false);
  assertEquals(await timingSafeEqualText("abc", "abcd"), false);
  const request = new Request("http://x", { headers: { "x-webhook-secret": "s3cret-value" } });
  await verifyWebhookSecret(request, "s3cret-value");
  await assertRejects(() => verifyWebhookSecret(request, "other-value"), HttpError);
  await assertRejects(() => verifyWebhookSecret(new Request("http://x"), "s3cret-value"), HttpError);
});

Deno.test("operator bearer must equal the service-role key", async () => {
  const ok = new Request("http://x", { headers: { authorization: "Bearer service-placeholder" } });
  await verifyServiceRoleBearer(ok, "service-placeholder");
  const wrong = new Request("http://x", { headers: { authorization: "Bearer anon-placeholder" } });
  await assertRejects(() => verifyServiceRoleBearer(wrong, "service-placeholder"), HttpError);
});

Deno.test("Standard Webhooks signatures are verified against an independent HMAC", async () => {
  const keyBytes = new TextEncoder().encode("placeholder-hook-key-0123456789ab");
  const secret = `v1,whsec_${btoa(String.fromCharCode(...keyBytes))}`;
  const payload = JSON.stringify({ user_id: "u1" });
  const now = 1_800_000_000_000;
  const timestamp = String(now / 1000);
  const signature = createHmac("sha256", keyBytes).update(`msg_1.${timestamp}.${payload}`).digest("base64");
  const request = (sig: string, ts = timestamp) =>
    new Request("http://x", {
      method: "POST",
      headers: { "webhook-id": "msg_1", "webhook-timestamp": ts, "webhook-signature": sig },
    });

  await verifyStandardWebhook(request(`v1,${signature}`), payload, secret, { now: () => now });
  await verifyStandardWebhook(request(`v1,bad v1,${signature}`), payload, secret, { now: () => now });
  await assertRejects(() => verifyStandardWebhook(request("v1,bad"), payload, secret, { now: () => now }), HttpError);
  await assertRejects(
    () => verifyStandardWebhook(request(`v1,${signature}`), `${payload} `, secret, { now: () => now }),
    HttpError,
  );
  await assertRejects(
    () => verifyStandardWebhook(request(`v1,${signature}`), payload, secret, { now: () => now + 600_000 }),
    HttpError,
  );
});

Deno.test("callerFromJwt resolves the user through Auth and refuses without a token", async () => {
  const client = {
    auth: {
      getUser: (jwt?: string) =>
        Promise.resolve(
          jwt === "good-token"
            ? { data: { user: { id: "user-1", email: "a@example.com" } }, error: null }
            : { data: { user: null }, error: new Error("invalid") },
        ),
    },
  };
  const caller = await callerFromJwt(
    new Request("http://x", { headers: { authorization: "Bearer good-token" } }),
    client,
  );
  assertEquals(caller.id, "user-1");
  await assertRejects(() => callerFromJwt(new Request("http://x"), client), HttpError);
  await assertRejects(
    () => callerFromJwt(new Request("http://x", { headers: { authorization: "Bearer bad" } }), client),
    HttpError,
  );
});

// --- rate limit -------------------------------------------------------------

Deno.test("subject hashes are stable, keyed by the secret and the policy", async () => {
  const a = await subjectHash("secret-1", "health", ["203.0.113.7"]);
  assertMatch(a, /^[0-9a-f]{64}$/);
  assertEquals(a, await subjectHash("secret-1", "health", ["203.0.113.7"]));
  assertNotEquals(a, await subjectHash("secret-2", "health", ["203.0.113.7"]));
  assertNotEquals(a, await subjectHash("secret-1", "login", ["203.0.113.7"]));
});

Deno.test("the database limiter calls take_rate_limit and maps its result", async () => {
  const calls: Array<[string, Record<string, unknown>]> = [];
  const rpc: RpcCall = (fn, args) => {
    calls.push([fn, args]);
    return Promise.resolve({ data: { allowed: false, remaining: 0, retry_after: 9 }, error: null });
  };
  const error = await assertRejects(
    () =>
      enforceRateLimit({
        limiter: databaseRateLimiter(rpc),
        secret: "s",
        policyKey: "health",
        policy: { windowSeconds: 60, limit: 5 },
        parts: ["ip"],
      }),
    HttpError,
  );
  assertEquals(error.status, 429);
  assertEquals(new Headers(error.headers).get("retry-after"), "9");
  assertEquals(calls[0][0], "take_rate_limit");
  assertEquals(calls[0][1].p_limit, 5);
  assertEquals(calls[0][1].p_window_seconds, 60);
});

Deno.test("a limiter error is not mistaken for a decision", async () => {
  const rpc: RpcCall = () => Promise.resolve({ data: null, error: { message: "permission denied" } });
  await assertRejects(() => databaseRateLimiter(rpc)("health", "a".repeat(64), 60, 5), Error);
});

// --- idempotency ------------------------------------------------------------

Deno.test("canonical JSON sorts keys at every level", () => {
  assertEquals(
    canonicalJson({ b: 1, a: { d: [1, { z: 1, y: 2 }], c: null } }),
    '{"a":{"c":null,"d":[1,{"y":2,"z":1}]},"b":1}',
  );
});

Deno.test("fingerprints ignore key order and change with content", async () => {
  const one = await requestFingerprint({ method: "POST", path: "/p", body: { a: 1, b: 2 } });
  assertEquals(one, await requestFingerprint({ method: "POST", path: "/p", body: { b: 2, a: 1 } }));
  assertNotEquals(one, await requestFingerprint({ method: "POST", path: "/p", body: { a: 1, b: 3 } }));
});

Deno.test("idempotency keys must match the documented pattern", () => {
  const request = (key: string) => new Request("http://x", { headers: { "idempotency-key": key } });
  assertEquals(idempotencyKeyFrom(new Request("http://x")), undefined);
  assertEquals(idempotencyKeyFrom(request("abcdefghijklmnop")), "abcdefghijklmnop");
  try {
    idempotencyKeyFrom(request("has space 0123456789"));
    throw new Error("expected a refusal");
  } catch (error) {
    assert(error instanceof HttpError && error.status === 400);
  }
});

Deno.test("the database store maps claim and record onto the RPCs", async () => {
  const calls: string[] = [];
  const responses: Record<string, unknown> = {
    idempotency_replay: { outcome: "replay", status: 201, body: { id: "first" } },
    idempotency_record: true,
  };
  const rpc: RpcCall = (fn) => {
    calls.push(fn);
    return Promise.resolve({ data: responses[fn], error: null });
  };
  const store = databaseIdempotencyStore(rpc);
  const result = await withIdempotency(
    { store, scope: "s", key: "abcdefghijklmnop", fingerprint: "f".repeat(64), ttlSeconds: 60 },
    () => Promise.reject(new Error("must not run on a replay")),
  );
  assertEquals(result, { status: 201, body: { id: "first" }, replayed: true });
  assertEquals(calls, ["idempotency_replay"]);
});
