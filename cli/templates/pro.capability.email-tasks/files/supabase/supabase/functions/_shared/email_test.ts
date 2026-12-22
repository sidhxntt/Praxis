import { assertEquals, assertRejects, assertThrows } from "@std/assert";
import { checkMessage, emailSender } from "./email.ts";
import { HttpError } from "./http.ts";
import { createLogger } from "./observability.ts";

const logger = createLogger({ fn: "email_test", requestId: "req-email-0001", sink: () => {} });
const message = { to: "person@example.com", subject: "Hello", text: "Hi there", idempotencyKey: "job-42" };

function recorder(statuses: number[]) {
  const calls: Array<{ url: string; body: Record<string, unknown>; headers: Headers }> = [];
  const fake = (input: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(input), body: JSON.parse(String(init?.body)), headers: new Headers(init?.headers) });
    return Promise.resolve(new Response("{}", { status: statuses.shift() ?? 200 }));
  };
  return { calls, fetch: fake as typeof fetch };
}

Deno.test("without EMAIL_ENABLED=true nothing is sent", async () => {
  const { calls, fetch } = recorder([]);
  const send = emailSender(new Map([["EMAIL_FROM", "app@example.com"], ["MAILPIT_URL", "http://mailpit:8025"]]), {
    logger,
    fetch,
  });
  assertEquals(await send(message), "skipped");
  assertEquals(calls.length, 0);
});

Deno.test("Mailpit gets the message through its HTTP API", async () => {
  const { calls, fetch } = recorder([200]);
  const env = new Map([["EMAIL_ENABLED", "true"], ["EMAIL_FROM", "app@example.com"], [
    "MAILPIT_URL",
    "http://mailpit:8025/",
  ]]);
  assertEquals(await emailSender(env, { logger, fetch })(message), "sent");
  assertEquals(calls[0].url, "http://mailpit:8025/api/v1/send");
  assertEquals(calls[0].body.To, [{ Email: "person@example.com" }]);
});

Deno.test("Resend is retried on 5xx and gets the idempotency key", async () => {
  const { calls, fetch } = recorder([503, 200]);
  const env = new Map([["EMAIL_ENABLED", "true"], ["EMAIL_PROVIDER", "resend"], ["EMAIL_FROM", "app@example.com"], [
    "RESEND_API_KEY",
    "re_test",
  ]]);
  assertEquals(await emailSender(env, { logger, fetch, sleep: () => Promise.resolve() })(message), "sent");
  assertEquals(calls.length, 2);
  assertEquals(calls[1].headers.get("idempotency-key"), "job-42");
});

Deno.test("a provider that keeps failing fails the job, so it is retried", async () => {
  const { fetch } = recorder([500, 500, 500]);
  const env = new Map([["EMAIL_ENABLED", "true"], ["EMAIL_FROM", "app@example.com"], [
    "MAILPIT_URL",
    "http://mailpit:8025",
  ]]);
  await assertRejects(() => emailSender(env, { logger, fetch, sleep: () => Promise.resolve() })(message));
});

Deno.test("a message is validated before it is sent", () => {
  assertThrows(() => checkMessage({ to: "not-an-address", subject: "", text: "x" }), HttpError);
});
