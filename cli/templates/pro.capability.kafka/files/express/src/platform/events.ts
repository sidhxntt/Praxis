import {
  Consumer,
  Producer,
  ProduceAcks,
  stringDeserializers,
  stringSerializers,
  type BaseOptions,
  type Message,
} from "@platformatic/kafka";
import type { AppConfig } from "../config/index.js";
import type { LifecycleComponent } from "./lifecycle.js";
import type { Logger } from "./logger.js";

/**
 * Events on Kafka (the kafka capability), with @platformatic/kafka: a
 * maintained, pure TypeScript client (no native addon, so the distroless image
 * and the lockfile install stay as they are).
 *
 * One producer for the process, started and stopped by the lifecycle and
 * checked by /api/v1/health/ready. Startup fails when no broker answers or
 * when KAFKA_TOPIC does not exist and the cluster does not create topics on
 * first use (Compose's kafka-init creates it). Events are JSON, keyed so that
 * one key's events stay in order on one partition.
 *
 * A module that publishes receives `events` from the composition root. A
 * module that consumes runs `events.consume(handler, { signal })` from its
 * jobs.ts in a worker process (or from src/server.ts); each record is
 * committed only after its handler resolves, so a crash re-delivers it.
 */

export interface ConsumedEvent {
  key: string | undefined;
  /** The parsed JSON payload; a record that is not JSON arrives as its text. */
  value: unknown;
  topic: string;
  partition: number;
  offset: bigint;
}

export interface ConsumeOptions {
  /** Stops consuming and closes the consumer when aborted. */
  signal: AbortSignal;
  /** KAFKA_GROUP_ID when omitted. Every group receives every event; members of one group share them. */
  groupId?: string;
}

export interface EventsAdapter extends LifecycleComponent {
  readonly topic: string;
  /** Resolves when the cluster answers with KAFKA_TOPIC's metadata; the readiness probe calls it. */
  check(): Promise<void>;
  /** Publishes one JSON event and resolves once every in-sync replica has it. */
  publish(key: string, payload: unknown): Promise<void>;
  /**
   * Consumes KAFKA_TOPIC in a consumer group until the signal aborts. A group
   * with no committed offset starts from the oldest event. Rejects when the
   * handler throws: the record is not committed and is delivered again.
   */
  consume(handler: (event: ConsumedEvent) => Promise<void>, options: ConsumeOptions): Promise<void>;
}

function connectionOptions(config: AppConfig["kafka"]): Omit<BaseOptions, "clientId"> {
  return {
    bootstrapBrokers: config.brokers,
    connectTimeout: config.timeoutMs,
    requestTimeout: config.timeoutMs,
    retries: 2,
    retryDelay: 250,
    ...(config.tls ? { tls: {} } : {}),
    ...(config.sasl ? { sasl: { mechanism: "PLAIN" as const, username: config.sasl.username, password: config.sasl.password } } : {}),
  };
}

function parse(text: string | undefined): unknown {
  if (text === undefined) return undefined;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

export function createEvents(config: AppConfig["kafka"], logger: Logger): EventsAdapter {
  const { topic } = config;
  const producer = new Producer({
    clientId: config.clientId,
    ...connectionOptions(config),
    serializers: stringSerializers,
    acks: ProduceAcks.ALL,
    // Like the Go client: the first publish creates the topic where the cluster allows it.
    autocreateTopics: true,
  });
  const consumers = new Set<Consumer<string, string, string, string>>();

  async function topicMetadata(autocreateTopics: boolean): Promise<void> {
    const metadata = await producer.metadata({ topics: [topic], autocreateTopics, forceUpdate: true });
    if (!metadata.topics.has(topic)) {
      throw new Error(
        `Kafka topic "${topic}" does not exist and the cluster does not create topics on first use; create it (docker compose's kafka-init does)`,
      );
    }
  }

  return {
    name: "events",
    topic,
    check: () => topicMetadata(false),
    async start() {
      await topicMetadata(true);
      logger.info({ brokers: config.brokers.map(({ host, port }) => `${host}:${port}`), topic }, "kafka connected");
    },
    async stop() {
      // Consumers first: their streams stop and their last commits land before the producer goes.
      await Promise.allSettled([...consumers].map((consumer) => consumer.close(true)));
      await producer.close();
    },
    async publish(key, payload) {
      await producer.send({ messages: [{ topic, key, value: JSON.stringify(payload) }] });
    },
    async consume(handler, options) {
      const consumer = new Consumer({
        clientId: `${config.clientId}-consumer`,
        groupId: options.groupId ?? config.groupId,
        ...connectionOptions(config),
        deserializers: stringDeserializers,
      });
      consumers.add(consumer);
      const stream = await consumer.consume({ topics: [topic], mode: "committed", fallbackMode: "earliest", autocommit: false });
      const abort = () => void stream.close().catch(() => undefined);
      options.signal.addEventListener("abort", abort, { once: true });
      try {
        if (options.signal.aborted) return;
        for await (const message of stream as AsyncIterable<Message<string, string, string, string>>) {
          await handler({
            key: message.key,
            value: parse(message.value),
            topic: message.topic,
            partition: message.partition,
            offset: message.offset,
          });
          await message.commit();
          if (options.signal.aborted) break;
        }
      } finally {
        options.signal.removeEventListener("abort", abort);
        await stream.close().catch(() => undefined);
        await consumer.close(true).catch(() => undefined);
        consumers.delete(consumer);
      }
    },
  };
}
