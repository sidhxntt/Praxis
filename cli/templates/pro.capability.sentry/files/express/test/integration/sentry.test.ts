import { once } from "node:events";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { gunzipSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createLogger } from "../../src/platform/logger.js";
import { createSentry, type SentryAdapter } from "../../src/platform/sentry.js";
import { buildApp, route, withServer } from "../support/app.js";

/**
 * The real SDK and transport against a DSN receiver on loopback: what reaches
 * Sentry's ingestion endpoint when a handler fails, byte for byte.
 */
let receiver: Server;
let sentry: SentryAdapter;
const envelopes: string[] = [];

beforeAll(async () => {
  receiver = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      const body = Buffer.concat(chunks);
      envelopes.push((request.headers["content-encoding"] === "gzip" ? gunzipSync(body) : body).toString("utf8"));
      response.setHeader("content-type", "application/json");
      response.end("{}");
    });
  });
  receiver.listen(0, "127.0.0.1");
  await once(receiver, "listening");
  const { port } = receiver.address() as AddressInfo;
  sentry = createSentry(
    { dsn: `http://public@127.0.0.1:${port}/1`, environment: "test" },
    createLogger({ level: "silent", service: "test" }),
  );
  await sentry.start!();
});

afterAll(async () => {
  await sentry.stop!();
  await new Promise((resolve) => receiver.close(resolve));
});

describe("Sentry error reporting", () => {
  it("sends a failing request's error to the DSN without its credentials", async () => {
    const secret = `secret-${Date.now()}`;
    const failing = route("POST", "/api/v1/_test/boom", () => {
      throw new Error("sentry integration probe");
    });
    await withServer(buildApp({ middleware: [failing] }).app, async (url) => {
      const response = await fetch(`${url}/api/v1/_test/boom?token=${secret}`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${secret}`,
          Cookie: `session=${secret}`,
          "X-Api-Key": secret,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ password: secret }),
      });
      expect(response.status).toBe(500);
    });
    expect(await sentry.flush(5_000)).toBe(true);
    const event = envelopes.find((envelope) => envelope.includes("sentry integration probe"));
    expect(event, `no envelope carried the error; received ${envelopes.length}`).toBeDefined();
    expect(event).toContain("/api/v1/_test/boom");
    expect(event).toContain("request_id");
    expect(event).not.toContain(secret);
  });
});
