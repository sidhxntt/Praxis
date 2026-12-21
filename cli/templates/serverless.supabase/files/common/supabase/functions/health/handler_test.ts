import { assert, assertEquals, assertMatch } from "@std/assert";
import { createLogger } from "../_shared/observability.ts";
import type { RateLimiter } from "../_shared/rate_limit.ts";
import { handleHealth, type HealthDeps } from "./handler.ts";
import { createServer } from "./index.ts";

const SECRET = "test-rate-limit-secret-0123456789abcdef";
const URL_ = "http://localhost/functions/v1/health";

function setup(overrides: Partial<HealthDeps> = {}) {
  const lines: string[] = [];
  const calls: Array<{ policyKey: string; subjectHash: string; windowSeconds: number; limit: number }> = [];
  const rateLimiter: RateLimiter = (policyKey, subjectHash, windowSeconds, limit) => {
    calls.push({ policyKey, subjectHash, windowSeconds, limit });
    return Promise.resolve({ allowed: true, remaining: limit - 1, retryAfter: 0 });
  };
  const deps: HealthDeps = {
    allowedOrigins: ["https://app.example.com"],
    rateLimiter,
    rateLimitSecret: SECRET,
    rateLimitPolicy: { windowSeconds: 60, limit: 120 },
    logger: createLogger({ fn: "health", requestId: "req-test-0001", sink: (line) => lines.push(line) }),
    ...overrides,
  };
  return { deps, lines, calls };
}

Deno.test("GET answers 200 with the request id", async () => {
  const { deps } = setup();
  const response = await handleHealth(new Request(URL_), deps);
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { status: "ok" });
  assertEquals(response.headers.get("x-request-id"), "req-test-0001");
});

Deno.test("other methods get 405 in the error envelope", async () => {
  const { deps } = setup();
  const response = await handleHealth(new Request(URL_, { method: "POST" }), deps);
  assertEquals(response.status, 405);
  assertEquals(response.headers.get("allow"), "GET, HEAD");
  const body = await response.json();
  assertEquals(body.error.status, 405);
  assertEquals(body.error.code, "method_not_allowed");
  assertEquals(body.error.requestId, "req-test-0001");
  assert("details" in body.error);
});

Deno.test("the rate-limit subject is a hash, never the raw IP", async () => {
  const { deps, calls, lines } = setup();
  await handleHealth(new Request(URL_, { headers: { "x-forwarded-for": "203.0.113.7, 10.0.0.1" } }), deps);
  assertEquals(calls.length, 1);
  assertEquals(calls[0].policyKey, "health");
  assertMatch(calls[0].subjectHash, /^[0-9a-f]{64}$/);
  assertEquals(calls[0].limit, 120);
  assert(!lines.join("\n").includes("203.0.113.7"), "the IP must not be logged");
});

Deno.test("a full window answers 429 with Retry-After", async () => {
  const { deps } = setup({
    rateLimiter: () => Promise.resolve({ allowed: false, remaining: 0, retryAfter: 17 }),
  });
  const response = await handleHealth(new Request(URL_), deps);
  assertEquals(response.status, 429);
  assertEquals(response.headers.get("retry-after"), "17");
  const body = await response.json();
  assertEquals(body.error.code, "rate_limited");
});

Deno.test("an unreachable limiter does not fail the liveness check", async () => {
  const { deps, lines } = setup({ rateLimiter: () => Promise.reject(new Error("connection refused")) });
  const response = await handleHealth(new Request(URL_), deps);
  assertEquals(response.status, 200);
  assert(lines.some((line) => JSON.parse(line).event === "rate_limit_unavailable"));
});

Deno.test("CORS headers only for allow-listed origins", async () => {
  const { deps } = setup();
  const allowed = await handleHealth(new Request(URL_, { headers: { origin: "https://app.example.com" } }), deps);
  assertEquals(allowed.headers.get("access-control-allow-origin"), "https://app.example.com");
  const other = await handleHealth(new Request(URL_, { headers: { origin: "https://evil.example" } }), deps);
  assertEquals(other.headers.get("access-control-allow-origin"), null);
  const preflight = await handleHealth(
    new Request(URL_, { method: "OPTIONS", headers: { origin: "https://app.example.com" } }),
    deps,
  );
  assertEquals(preflight.status, 204);
});

Deno.test("every log line uses the shared envelope", async () => {
  const { deps, lines } = setup();
  await handleHealth(new Request(URL_), deps);
  const line = JSON.parse(lines[0]);
  assertEquals(line.schema, "praxis.edge-log.v1");
  assertEquals(line.fn, "health");
  assertEquals(line.event, "health_ok");
  assertEquals(line.requestId, "req-test-0001");
  assertEquals(typeof line.elapsedMs, "number");
});

Deno.test("missing configuration answers 500 and names the key in the log only", async () => {
  const lines: string[] = [];
  const serve = createServer(new Map<string, string>(), { sink: (line) => lines.push(line) });
  const response = await serve(new Request(URL_));
  assertEquals(response.status, 500);
  const body = await response.json();
  assertEquals(body.error.code, "misconfigured");
  assertEquals(JSON.parse(lines[0]).key, "SUPABASE_URL");
});

Deno.test("a short rate-limit secret is refused", async () => {
  const lines: string[] = [];
  const env = new Map([
    ["SUPABASE_URL", "http://127.0.0.1:54321"],
    ["SUPABASE_ANON_KEY", "anon-placeholder"],
    ["SUPABASE_SERVICE_ROLE_KEY", "service-placeholder"],
    ["RATE_LIMIT_HASH_SECRET", "too-short"],
  ]);
  const serve = createServer(env, { sink: (line) => lines.push(line) });
  const response = await serve(new Request(URL_));
  assertEquals(response.status, 500);
  assertEquals(JSON.parse(lines[0]).key, "RATE_LIMIT_HASH_SECRET");
  assert(!lines.join("\n").includes("too-short"));
});

Deno.test("a configured server answers through the injected limiter", async () => {
  const env = new Map([
    ["SUPABASE_URL", "http://127.0.0.1:54321"],
    ["SUPABASE_ANON_KEY", "anon-placeholder"],
    ["SUPABASE_SERVICE_ROLE_KEY", "service-placeholder"],
    ["RATE_LIMIT_HASH_SECRET", SECRET],
  ]);
  const serve = createServer(env, {
    sink: () => {},
    rateLimiter: () => Promise.resolve({ allowed: true, remaining: 1, retryAfter: 0 }),
  });
  const response = await serve(new Request(URL_));
  assertEquals(response.status, 200);
  await response.body?.cancel();
});
