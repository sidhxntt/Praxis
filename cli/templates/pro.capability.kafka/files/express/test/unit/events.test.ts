import { describe, expect, it } from "vitest";
import { createEvents } from "../../src/platform/events.js";
import { createLogger } from "../../src/platform/logger.js";
import { testConfig } from "../support/app.js";

describe("Kafka configuration", () => {
  it("reads the brokers, topic, group and the defaults every stack shares", () => {
    expect(testConfig({ KAFKA_BROKERS: "localhost:19092, kafka-2.internal:9092,[::1]:9093" }).kafka).toEqual({
      brokers: [
        { host: "localhost", port: 19092 },
        { host: "kafka-2.internal", port: 9092 },
        { host: "::1", port: 9093 },
      ],
      topic: "application-events",
      groupId: "{{projectName}}",
      clientId: "{{projectName}}",
      sasl: undefined,
      tls: false,
      timeoutMs: 10000,
    });
  });

  it("refuses brokers that are not host:port, half a SASL pair and an invalid topic", () => {
    expect(() => testConfig({ KAFKA_BROKERS: "" })).toThrow(/KAFKA_BROKERS is required/);
    expect(() => testConfig({ KAFKA_BROKERS: "localhost" })).toThrow(
      'Invalid configuration: KAFKA_BROKERS has "localhost", which is not host:port',
    );
    expect(() => testConfig({ KAFKA_BROKERS: "localhost:99999" })).toThrow(/not host:port/);
    expect(() => testConfig({ KAFKA_USERNAME: "app" })).toThrow(/KAFKA_PASSWORD must be set together with the other SASL credential/);
    expect(() => testConfig({ KAFKA_TOPIC: "has spaces" })).toThrow(/KAFKA_TOPIC/);
    expect(() => testConfig({ KAFKA_TLS: "yes" })).toThrow(/KAFKA_TLS/);
  });

  it("refuses SASL credentials without TLS in production", () => {
    const sasl = { KAFKA_USERNAME: "app", KAFKA_PASSWORD: "a-long-production-kafka-password" };
    expect(() => testConfig({ NODE_ENV: "production", ...sasl })).toThrow(
      /KAFKA_TLS must be true in production when KAFKA_USERNAME is set/,
    );
    expect(testConfig({ NODE_ENV: "production", ...sasl, KAFKA_TLS: "true" }).kafka).toMatchObject({
      tls: true,
      sasl: { username: "app" },
    });
  });
});

describe("Kafka events adapter", () => {
  it("fails startup when no broker answers", async () => {
    const events = createEvents(
      testConfig({ KAFKA_BROKERS: "127.0.0.1:1", KAFKA_TIMEOUT_MS: "500" }).kafka,
      createLogger({ level: "silent", service: "test" }),
    );
    await expect(events.start!()).rejects.toThrow();
    await events.stop!();
  }, 30_000); // The client retries twice before it gives up.
});
