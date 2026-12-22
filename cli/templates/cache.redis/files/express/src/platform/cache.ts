import type { ClientRateLimitInfo, Options, Store } from "express-rate-limit";
import { createClient } from "redis";
import type { AppConfig } from "../config/index.js";
import type { LifecycleComponent } from "./lifecycle.js";
import type { Logger } from "./logger.js";

/**
 * Redis (the redis-cache capability): one client for the process, started and
 * stopped by the lifecycle, checked by /api/v1/health/ready, and the shared
 * store behind the rate limits so every instance counts against one limit.
 *
 * Modules that cache receive the adapter from the composition root (pass
 * `cache` into their dependencies); they never create a client of their own.
 */

function connectClient(config: AppConfig["redis"]) {
  return createClient({
    url: config.url,
    socket: {
      connectTimeout: config.connectTimeoutMs,
      // Reconnect with backoff while running; startup fails fast instead (see start).
      reconnectStrategy: (retries) => Math.min(retries * 100, 3_000),
    },
  });
}

export type CacheClient = ReturnType<typeof connectClient>;

export interface CacheAdapter extends LifecycleComponent {
  readonly client: CacheClient;
  /** Resolves when Redis answers PING; the readiness probe calls it. */
  check(): Promise<void>;
  get(key: string): Promise<string | null>;
  /** Stores a value that expires after ttlSeconds. */
  set(key: string, value: string, ttlSeconds: number): Promise<void>;
  delete(key: string): Promise<void>;
}

export function createCache(config: AppConfig["redis"], logger: Logger): CacheAdapter {
  const client = connectClient(config);
  let started = false;
  // Without a listener, a connection error would crash the process.
  client.on("error", (error: unknown) => {
    if (started) logger.warn({ err: error }, "redis connection error");
  });

  async function check(): Promise<void> {
    await client.ping();
  }

  return {
    name: "cache",
    client,
    check,
    async start() {
      await client.connect();
      await check();
      started = true;
      logger.info({ host: describeHost(config.url) }, "cache connected");
    },
    async stop() {
      started = false;
      if (client.isOpen) await client.close();
    },
    get: (key) => client.get(key),
    async set(key, value, ttlSeconds) {
      await client.set(key, value, { expiration: { type: "EX", value: ttlSeconds } });
    },
    async delete(key) {
      await client.del(key);
    },
  };
}

/** host:port/database from a Redis URL, without credentials, for logs. */
function describeHost(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname}`;
  } catch {
    return "unparseable REDIS_URL";
  }
}

// INCR the window's counter, set its expiry on the first hit, return [hits, ms left].
const INCREMENT_SCRIPT = `
local hits = redis.call("INCR", KEYS[1])
local ttl = redis.call("PTTL", KEYS[1])
if ttl < 0 then
  redis.call("PEXPIRE", KEYS[1], ARGV[1])
  ttl = tonumber(ARGV[1])
end
return { hits, ttl }
`;

/**
 * Rate-limit counters in Redis, one fixed window per client and limiter. The
 * composition root passes this factory to createApp, so the global and the
 * auth limit hold across every instance. Commands run per request, after
 * startup has connected the client.
 */
export function redisRateLimitStore(cache: Pick<CacheAdapter, "client">, prefix = "rate-limit:"): (name: string) => Store {
  return (name) => new RedisRateLimitStore(cache.client, `${prefix}${name}:`);
}

class RedisRateLimitStore implements Store {
  /** The counters are shared, not local to this process. */
  readonly localKeys = false;
  private windowMs = 60_000;

  constructor(
    private readonly client: CacheClient,
    readonly prefix: string,
  ) {}

  init(options: Options): void {
    this.windowMs = options.windowMs;
  }

  async increment(key: string): Promise<ClientRateLimitInfo> {
    const reply = (await this.client.eval(INCREMENT_SCRIPT, {
      keys: [this.prefix + key],
      arguments: [String(this.windowMs)],
    })) as [number, number];
    const [hits, ttl] = reply;
    return { totalHits: Number(hits), resetTime: new Date(Date.now() + Number(ttl)) };
  }

  async decrement(key: string): Promise<void> {
    await this.client.decr(this.prefix + key);
  }

  async resetKey(key: string): Promise<void> {
    await this.client.del(this.prefix + key);
  }
}
