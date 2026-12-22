import { assert, assertEquals, assertThrows } from "@std/assert";
import { HttpError } from "./http.ts";
import { createLogger, registerErrorReporter } from "./observability.ts";
import { parseDsn, sentryReporter } from "./sentry.ts";

Deno.test("the DSN gives the envelope endpoint and the key", () => {
  assertEquals(parseDsn("https://publickey@o1.ingest.sentry.io/42"), {
    key: "publickey",
    envelopeUrl: "https://o1.ingest.sentry.io/api/42/envelope/",
  });
  assertThrows(() => parseDsn("http://key@sentry.example.com/1"), HttpError);
  assertThrows(() => parseDsn("https://sentry.example.com/1"), HttpError);
});

Deno.test("an error log line becomes one event, without credentials or bodies", async () => {
  const sent: Array<{ url: string; headers: Headers; body: string }> = [];
  const fake = (input: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(input), headers: new Headers(init?.headers), body: String(init?.body) });
    return Promise.resolve(new Response(null, { status: 200 }));
  };
  const done: Promise<unknown>[] = [];
  const reporter = sentryReporter({ dsn: "https://publickey@sentry.example.com/7", fetch: fake as typeof fetch });
  registerErrorReporter((report) => {
    const result = reporter(report);
    done.push(Promise.resolve(result));
    return result;
  });
  try {
    const logger = createLogger({ fn: "orders", requestId: "req-sentry-01", sink: () => {} });
    logger.info("not_reported", { error: new Error("ignored") });
    logger.error("request_failed", {
      error: new Error("database exploded"),
      authorization: "Bearer secret-token",
      cookie: "session=abc",
      body: "the user's message",
    });
    await Promise.all(done);
  } finally {
    registerErrorReporter(undefined);
  }
  assertEquals(sent.length, 1);
  assertEquals(sent[0].url, "https://sentry.example.com/api/7/envelope/");
  assert(sent[0].headers.get("x-sentry-auth")!.includes("sentry_key=publickey"));
  assert(sent[0].body.includes("database exploded"));
  assert(sent[0].body.includes("req-sentry-01"));
  for (const secret of ["secret-token", "session=abc", "the user's message"]) {
    assert(!sent[0].body.includes(secret), secret);
  }
});
