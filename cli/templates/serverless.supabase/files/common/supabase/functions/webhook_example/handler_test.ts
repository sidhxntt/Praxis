import { assert, assertEquals } from "@std/assert";
import { verifyWebhookSecret } from "../_shared/auth.ts";
import type { ClaimOutcome, IdempotencyStore } from "../_shared/idempotency.ts";
import { createLogger } from "../_shared/observability.ts";
import { type DatabaseEvent, handleWebhook, type WebhookDeps } from "./handler.ts";
import { createServer } from "./index.ts";

const SECRET = "test-webhook-secret-0123456789abcdef";
const URL_ = "http://localhost/functions/v1/webhook_example";
const EVENT = { type: "INSERT", table: "orders", schema: "public", record: { id: 1 }, old_record: null };

/** The database store's semantics, in memory. */
function memoryStore(): IdempotencyStore & {
  rows: Map<string, { fingerprint: string; status?: number; body?: unknown }>;
} {
  const rows = new Map<string, { fingerprint: string; status?: number; body?: unknown }>();
  return {
    rows,
    claim(scope, key, fingerprint): Promise<ClaimOutcome> {
      const id = `${scope}/${key}`;
      const row = rows.get(id);
      if (!row) {
        rows.set(id, { fingerprint });
        return Promise.resolve({ outcome: "claimed" });
      }
      if (row.fingerprint !== fingerprint) return Promise.resolve({ outcome: "conflict" });
      if (row.status === undefined) return Promise.resolve({ outcome: "in_progress" });
      return Promise.resolve({ outcome: "replay", status: row.status, body: row.body });
    },
    record(scope, key, fingerprint, status, body) {
      const id = `${scope}/${key}`;
      if (status >= 500) rows.delete(id);
      else rows.set(id, { fingerprint, status, body });
      return Promise.resolve();
    },
  };
}

function setup(overrides: Partial<WebhookDeps> = {}) {
  const lines: string[] = [];
  const processed: DatabaseEvent[] = [];
  const store = memoryStore();
  const deps: WebhookDeps = {
    verifyCaller: (request) => verifyWebhookSecret(request, SECRET),
    maxBodyBytes: 1024,
    idempotency: { store, ttlSeconds: 3600 },
    process: (event) => {
      processed.push(event);
      return Promise.resolve();
    },
    logger: createLogger({ fn: "webhook_example", requestId: "req-test-0002", sink: (line) => lines.push(line) }),
    ...overrides,
  };
  return { deps, lines, processed, store };
}

function post(body: unknown, headers: Record<string, string> = {}): Request {
  return new Request(URL_, {
    method: "POST",
    headers: { "content-type": "application/json", "x-webhook-secret": SECRET, ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

Deno.test("only POST is accepted", async () => {
  const { deps } = setup();
  const response = await handleWebhook(new Request(URL_), deps);
  assertEquals(response.status, 405);
  assertEquals((await response.json()).error.code, "method_not_allowed");
});

Deno.test("a missing secret is refused before the body is read", async () => {
  const { deps, processed } = setup();
  const request = new Request(URL_, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(EVENT),
  });
  const response = await handleWebhook(request, deps);
  assertEquals(response.status, 401);
  const body = await response.json();
  assertEquals(body.error.code, "unauthorized");
  assertEquals(body.error.requestId, "req-test-0002");
  assertEquals(processed.length, 0);
});

Deno.test("a wrong secret is refused", async () => {
  const { deps } = setup();
  const response = await handleWebhook(
    post(EVENT, { "x-webhook-secret": "w".repeat(36) }),
    deps,
  );
  assertEquals(response.status, 401);
  await response.body?.cancel();
});

Deno.test("the body is validated before any work", async () => {
  const { deps, processed } = setup();
  const invalid = await handleWebhook(post({ type: "TRUNCATE", table: "Orders!", schema: "public" }), deps);
  assertEquals(invalid.status, 422);
  const body = await invalid.json();
  assertEquals(body.error.code, "validation_failed");
  assertEquals(Object.keys(body.error.details).sort(), ["table", "type"]);

  const notJson = await handleWebhook(post("{not json"), deps);
  assertEquals(notJson.status, 400);
  await notJson.body?.cancel();

  const wrongType = await handleWebhook(post(EVENT, { "content-type": "text/plain" }), deps);
  assertEquals(wrongType.status, 415);
  await wrongType.body?.cancel();

  const tooLarge = await handleWebhook(post({ ...EVENT, record: { blob: "x".repeat(2048) } }), deps);
  assertEquals(tooLarge.status, 413);
  await tooLarge.body?.cancel();

  assertEquals(processed.length, 0);
});

Deno.test("a valid event is processed once and logged without its record", async () => {
  const { deps, processed, lines } = setup();
  const response = await handleWebhook(post(EVENT), deps);
  assertEquals(response.status, 200);
  assertEquals(await response.json(), { received: true, type: "INSERT", table: "orders" });
  assertEquals(processed.length, 1);
  assert(!lines.join("\n").includes(SECRET), "the secret must not be logged");
  assert(!lines.join("\n").includes('"record"'), "the record must not be logged");
});

Deno.test("an idempotent retry returns the first response without processing again", async () => {
  const { deps, processed } = setup();
  const key = { "idempotency-key": "test".repeat(5) };
  const first = await handleWebhook(post(EVENT, key), deps);
  const second = await handleWebhook(post(EVENT, key), deps);
  assertEquals(first.status, 200);
  assertEquals(second.status, 200);
  assertEquals(await second.json(), await first.json());
  assertEquals(second.headers.get("idempotent-replayed"), "true");
  assertEquals(processed.length, 1);
});

Deno.test("the same key with a different body is a conflict", async () => {
  const { deps } = setup();
  const key = { "idempotency-key": "test".repeat(5) };
  await (await handleWebhook(post(EVENT, key), deps)).body?.cancel();
  const response = await handleWebhook(post({ ...EVENT, type: "DELETE" }, key), deps);
  assertEquals(response.status, 409);
  assertEquals((await response.json()).error.code, "idempotency_conflict");
});

Deno.test("a malformed idempotency key is refused", async () => {
  const { deps } = setup();
  const response = await handleWebhook(post(EVENT, { "idempotency-key": "short" }), deps);
  assertEquals(response.status, 400);
  assertEquals((await response.json()).error.code, "invalid_idempotency_key");
});

Deno.test("a provider failure answers 500 without internals and releases the key", async () => {
  const { deps, store, lines } = setup({
    process: () => Promise.reject(new Error("provider exploded at /internal/path")),
  });
  const key = { "idempotency-key": "evt_failure_000000001" };
  const response = await handleWebhook(post(EVENT, key), deps);
  assertEquals(response.status, 500);
  const text = await response.text();
  assert(!text.includes("/internal/path"), "no internal detail in the response");
  assertEquals(JSON.parse(text).error.code, "internal_error");
  assertEquals(store.rows.size, 0, "the claim is released so a retry runs again");
  assert(lines.some((line) => JSON.parse(line).level === "error"));
});

Deno.test("missing configuration answers 500 and names the key in the log", async () => {
  const lines: string[] = [];
  const serve = createServer(new Map<string, string>(), { sink: (line) => lines.push(line) });
  const response = await serve(post(EVENT));
  assertEquals(response.status, 500);
  assertEquals((await response.json()).error.code, "misconfigured");
  assertEquals(JSON.parse(lines[0]).key, "WEBHOOK_EXAMPLE_SECRET");
});

Deno.test("a configured server verifies the secret", async () => {
  const serve = createServer(new Map([["WEBHOOK_EXAMPLE_SECRET", SECRET]]), {
    sink: () => {},
    idempotencyStore: memoryStore(),
  });
  const refused = await serve(post(EVENT, { "x-webhook-secret": "" }));
  assertEquals(refused.status, 401);
  await refused.body?.cancel();
  const accepted = await serve(post(EVENT));
  assertEquals(accepted.status, 200);
  await accepted.body?.cancel();
});
