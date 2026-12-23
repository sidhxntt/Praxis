/**
 * Kafka settings (the kafka capability), read once by loadConfig in
 * src/config/index.ts. The variable names are the ones every Praxis stack uses.
 */

export interface KafkaConfig {
  /** host:port of at least one broker; the client discovers the rest. */
  brokers: Array<{ host: string; port: number }>;
  /** The topic the API publishes to and its consumers read. */
  topic: string;
  /** The consumer group consumers join unless they name another. */
  groupId: string;
  clientId: string;
  /** SASL/PLAIN credentials, when the cluster needs them. */
  sasl: { username: string; password: string } | undefined;
  tls: boolean;
  /** Longest to wait for a broker connection or a request. */
  timeoutMs: number;
}

interface KafkaEnvironment {
  KAFKA_BROKERS: string;
  KAFKA_TOPIC: string;
  KAFKA_GROUP_ID: string;
  KAFKA_CLIENT_ID: string;
  KAFKA_USERNAME?: string | undefined;
  KAFKA_PASSWORD?: string | undefined;
  KAFKA_TLS: "true" | "false";
  KAFKA_TIMEOUT_MS: number;
}

/** Throws the ConfigError naming `key`; passed in by loadConfig. */
type Fail = (key: string, detail: string) => never;

export function readKafkaConfig(env: KafkaEnvironment, options: { isProduction: boolean; fail: Fail }): KafkaConfig {
  const { fail } = options;
  const brokers = env.KAFKA_BROKERS.split(",")
    .map((item) => item.trim())
    .filter(Boolean)
    .map((item) => {
      const match = /^([A-Za-z0-9.-]+|\[[0-9A-Fa-f:]+\]):(\d{1,5})$/.exec(item);
      const port = Number(match?.[2]);
      if (!match?.[1] || port < 1 || port > 65_535) return fail("KAFKA_BROKERS", `has "${item}", which is not host:port`);
      return { host: match[1].replace(/^\[|\]$/g, ""), port };
    });
  if (brokers.length === 0) fail("KAFKA_BROKERS", "must list at least one broker as host:port");
  if (Boolean(env.KAFKA_USERNAME) !== Boolean(env.KAFKA_PASSWORD)) {
    fail(env.KAFKA_USERNAME ? "KAFKA_PASSWORD" : "KAFKA_USERNAME", "must be set together with the other SASL credential");
  }
  const tls = env.KAFKA_TLS === "true";
  // SASL/PLAIN sends the password as is; only TLS keeps it off the wire.
  if (options.isProduction && env.KAFKA_USERNAME && !tls) {
    fail("KAFKA_TLS", "must be true in production when KAFKA_USERNAME is set: SASL/PLAIN would send the password in clear text");
  }
  return {
    brokers,
    topic: env.KAFKA_TOPIC,
    groupId: env.KAFKA_GROUP_ID,
    clientId: env.KAFKA_CLIENT_ID,
    sasl: env.KAFKA_USERNAME && env.KAFKA_PASSWORD ? { username: env.KAFKA_USERNAME, password: env.KAFKA_PASSWORD } : undefined,
    tls,
    timeoutMs: env.KAFKA_TIMEOUT_MS,
  };
}
