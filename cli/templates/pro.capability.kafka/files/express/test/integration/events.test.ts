import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createEvents, type ConsumedEvent, type EventsAdapter } from "../../src/platform/events.js";
import { createLogger } from "../../src/platform/logger.js";
import { integrationConfig } from "./support.js";

// Like DATABASE_URL, a missing broker fails the run instead of skipping it.
if (!process.env.KAFKA_BROKERS) {
  throw new Error(
    "The Kafka integration tests need KAFKA_BROKERS, for example: docker compose up -d --wait redpanda, then KAFKA_BROKERS=localhost:19092",
  );
}

let events: EventsAdapter;
const env = { KAFKA_BROKERS: process.env.KAFKA_BROKERS, KAFKA_TOPIC: process.env.KAFKA_TOPIC ?? "application-events" };

beforeAll(async () => {
  events = createEvents(integrationConfig(env).kafka, createLogger({ level: "silent", service: "test" }));
  await events.start!();
});

afterAll(async () => {
  await events?.stop!();
});

/** Consumes in a fresh group until `found` returns true for an event, or 60 s pass. */
async function consumeUntil(found: (event: ConsumedEvent) => boolean, groupId = `test-${randomUUID()}`): Promise<ConsumedEvent> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 60_000);
  let match: ConsumedEvent | undefined;
  try {
    await events.consume(
      async (event) => {
        if (found(event)) {
          match = event;
          controller.abort();
        }
      },
      { signal: controller.signal, groupId },
    );
  } finally {
    clearTimeout(timer);
  }
  if (!match) throw new Error("the event was not consumed within 60 s");
  return match;
}

describe("Kafka events", () => {
  it("answers the readiness check for its topic", async () => {
    await expect(events.check()).resolves.toBeUndefined();
  });

  it("publishes a JSON event that a consumer group receives back, with its key", async () => {
    const key = randomUUID();
    await events.publish(key, { kind: "order.placed", key });
    const event = await consumeUntil((candidate) => candidate.key === key);
    expect(event.value).toEqual({ kind: "order.placed", key });
    expect(event.topic).toBe(env.KAFKA_TOPIC);
  }, 90_000);

  it("commits what a group consumed, so the group does not receive it again", async () => {
    const groupId = `test-${randomUUID()}`;
    const first = randomUUID();
    await events.publish(first, { n: 1 });
    await consumeUntil((event) => event.key === first, groupId);
    const second = randomUUID();
    await events.publish(second, { n: 2 });
    const seen: string[] = [];
    await consumeUntil((event) => {
      seen.push(String(event.key));
      return event.key === second;
    }, groupId);
    expect(seen).not.toContain(first);
  }, 120_000);
});
