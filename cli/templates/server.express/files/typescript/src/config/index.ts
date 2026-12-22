import { z } from "zod";

/**
 * The only place the environment is interpreted. The composition root
 * (src/server.ts) calls `loadConfig` once with it; everything else receives the
 * typed result. A missing or invalid value stops the process with the
 * variable's name, and production refuses unsafe settings.
 */

export const NODE_ENVIRONMENTS = ["development", "test", "production"] as const;
export const LOG_LEVELS = ["fatal", "error", "warn", "info", "debug", "trace", "silent"] as const;

/** Signing keys and secrets shorter than this are refused in production. */
export const MIN_SECRET_LENGTH = 32;

/**
 * Placeholder fragments that .env.example files use. A production value that
 * still contains one was copied from an example and is refused.
 */
export const PLACEHOLDER_MARKERS = ["change-me", "changeme", "replace-me", "placeholder", "example-secret"] as const;

/** Variables whose names end like this are secrets: never logged, at least 32 characters in production. */
const SECRET_NAME = /(_SECRET|_SECRET_KEY|_SIGNING_KEY|_PRIVATE_KEY)$/;

export type NodeEnvironment = (typeof NODE_ENVIRONMENTS)[number];
export type LogLevel = (typeof LOG_LEVELS)[number];

export interface ListenAddress {
  /** Interface to bind; undefined binds every interface (what a container needs). */
  host: string | undefined;
  port: number;
}

export interface RateLimitConfig {
  windowMs: number;
  limit: number;
}

export interface AppConfig {
  env: NodeEnvironment;
  isProduction: boolean;
  http: ListenAddress & {
    bodyLimitBytes: number;
    headersTimeoutMs: number;
    requestTimeoutMs: number;
    keepAliveTimeoutMs: number;
    /** Express "trust proxy" value: false, a hop count, or addresses/subnets. */
    trustedProxies: false | number | string[];
  };
  cors: { origins: string[] };
  log: { level: LogLevel };
  database: {
    url: string;
    poolMax: number;
    statementTimeoutMs: number;
    connectTimeoutMs: number;
  };
  rateLimit: { global: RateLimitConfig; auth: RateLimitConfig };
  idempotency: { ttlSeconds: number; lockSeconds: number };
  health: { checkTimeoutMs: number };
  shutdown: { drainTimeoutMs: number; taskTimeoutMs: number };
  // Settings capabilities add (auth, redis, ...), each under its own key.
  // @praxis:config-shape
}

export class ConfigError extends Error {
  constructor(
    /** The environment variable at fault. */
    readonly key: string,
    detail: string,
  ) {
    super(`Invalid configuration: ${key} ${detail}`);
    this.name = "ConfigError";
  }
}

export const DEFAULT_PORT = 4000;

/** An empty value (as in a freshly copied .env.example) means "not set". */
const blankToUndefined = (value: unknown) => (typeof value === "string" && value.trim() === "" ? undefined : value);

const optional = <T extends z.ZodType>(schema: T) => z.preprocess(blankToUndefined, schema.optional());
const withDefault = <T extends z.ZodType>(schema: T, fallback: z.input<T>) =>
  z.preprocess(blankToUndefined, schema.default(fallback as never));

const integer = (min: number, max: number) =>
  z.coerce
    .number({ error: "must be a number" })
    .int("must be a whole number")
    .min(min, `must be at least ${min}`)
    .max(max, `must be at most ${max}`);

const duration = (fallback: number, min = 1, max = 3_600_000) => withDefault(integer(min, max), fallback);

const postgresUrl = z
  .string({ error: (issue) => (issue.input === undefined ? "is required" : "must be text") })
  .refine(
    (value) => /^postgres(ql)?:\/\/[^\s]+$/.test(value),
    "must be a PostgreSQL connection string such as postgresql://user:password@localhost:5432/app",
  );

/**
 * Every variable the API reads. Capabilities add theirs at the config anchor,
 * the matching field of AppConfig at config-shape and its value at
 * config-values; a variable named *_SECRET, *_SECRET_KEY, *_SIGNING_KEY or
 * *_PRIVATE_KEY gets the production secret checks automatically.
 */
export const environmentSchema = z.object({
  NODE_ENV: withDefault(z.enum(NODE_ENVIRONMENTS), "development"),
  PORT: optional(integer(0, 65_535)),
  // Accepted as an alias of PORT (the name the Go service uses): ":8080", "0.0.0.0:8080" or "8080".
  HTTP_ADDRESS: optional(z.string()),
  CORS_ORIGIN: optional(z.string()),
  LOG_LEVEL: withDefault(z.enum(LOG_LEVELS), "info"),
  TRUSTED_PROXIES: optional(z.string()),
  DATABASE_URL: z.preprocess(blankToUndefined, postgresUrl),
  DATABASE_POOL_MAX: withDefault(integer(1, 1_000), 10),
  DATABASE_STATEMENT_TIMEOUT_MS: duration(5_000, 0),
  DATABASE_CONNECT_TIMEOUT_MS: duration(5_000),
  HTTP_BODY_LIMIT_BYTES: withDefault(integer(1, 100 * 1024 * 1024), 1_048_576),
  HTTP_HEADERS_TIMEOUT_MS: duration(10_000),
  HTTP_REQUEST_TIMEOUT_MS: duration(30_000),
  HTTP_KEEP_ALIVE_TIMEOUT_MS: duration(5_000),
  RATE_LIMIT_WINDOW_MS: duration(60_000),
  RATE_LIMIT_MAX: withDefault(integer(1, 1_000_000), 300),
  AUTH_RATE_LIMIT_WINDOW_MS: duration(900_000),
  AUTH_RATE_LIMIT_MAX: withDefault(integer(1, 1_000_000), 20),
  IDEMPOTENCY_TTL_SECONDS: withDefault(integer(60, 30 * 24 * 3_600), 86_400),
  HEALTH_CHECK_TIMEOUT_MS: duration(2_000),
  SHUTDOWN_DRAIN_TIMEOUT_MS: duration(10_000),
  SHUTDOWN_TASK_TIMEOUT_MS: duration(5_000),
  // @praxis:config
});

export type Environment = z.output<typeof environmentSchema>;

type EnvironmentSource = Readonly<Record<string, string | undefined>>;

/**
 * Reads, validates and types the environment. Throws ConfigError naming the
 * first variable at fault.
 */
export function loadConfig(source: EnvironmentSource): AppConfig {
  const result = environmentSchema.safeParse(source);
  if (!result.success) {
    const issue = result.error.issues[0]!;
    const key = String(issue.path[0] ?? "environment");
    throw new ConfigError(key, issue.message);
  }
  const env = result.data;
  const isProduction = env.NODE_ENV === "production";
  const address = resolveListenAddress(env);
  const origins = readList(env.CORS_ORIGIN).map((origin) => {
    if (origin === "*") return origin;
    const normalised = toOrigin(origin);
    if (!normalised) {
      throw new ConfigError(
        "CORS_ORIGIN",
        `has "${origin}", which is not an origin such as https://app.example.com (scheme, host and optional port, no path)`,
      );
    }
    return normalised;
  });
  const config: AppConfig = {
    env: env.NODE_ENV,
    isProduction,
    http: {
      ...address,
      bodyLimitBytes: env.HTTP_BODY_LIMIT_BYTES,
      headersTimeoutMs: env.HTTP_HEADERS_TIMEOUT_MS,
      requestTimeoutMs: env.HTTP_REQUEST_TIMEOUT_MS,
      keepAliveTimeoutMs: env.HTTP_KEEP_ALIVE_TIMEOUT_MS,
      trustedProxies: readTrustedProxies(env.TRUSTED_PROXIES),
    },
    cors: { origins },
    log: { level: env.LOG_LEVEL },
    database: {
      url: env.DATABASE_URL,
      poolMax: env.DATABASE_POOL_MAX,
      statementTimeoutMs: env.DATABASE_STATEMENT_TIMEOUT_MS,
      connectTimeoutMs: env.DATABASE_CONNECT_TIMEOUT_MS,
    },
    rateLimit: {
      global: { windowMs: env.RATE_LIMIT_WINDOW_MS, limit: env.RATE_LIMIT_MAX },
      auth: { windowMs: env.AUTH_RATE_LIMIT_WINDOW_MS, limit: env.AUTH_RATE_LIMIT_MAX },
    },
    idempotency: {
      ttlSeconds: env.IDEMPOTENCY_TTL_SECONDS,
      // A request that crashed mid-flight releases its key once it can no longer be running.
      lockSeconds: Math.ceil(env.HTTP_REQUEST_TIMEOUT_MS / 1000) + 5,
    },
    health: { checkTimeoutMs: env.HEALTH_CHECK_TIMEOUT_MS },
    shutdown: { drainTimeoutMs: env.SHUTDOWN_DRAIN_TIMEOUT_MS, taskTimeoutMs: env.SHUTDOWN_TASK_TIMEOUT_MS },
    // @praxis:config-values
  };
  if (config.http.headersTimeoutMs > config.http.requestTimeoutMs) {
    throw new ConfigError(
      "HTTP_HEADERS_TIMEOUT_MS",
      `(${config.http.headersTimeoutMs}) must not exceed HTTP_REQUEST_TIMEOUT_MS (${config.http.requestTimeoutMs})`,
    );
  }
  if (isProduction) assertProductionSafe(source);
  return config;
}

/**
 * Production refuses: `*` CORS, debug logging, secrets under 32 characters and
 * any value still carrying an example placeholder. `keys` are the variables
 * checked for placeholders and secret length: every variable the schema
 * declares.
 */
export function assertProductionSafe(source: EnvironmentSource, keys: readonly string[] = Object.keys(environmentSchema.shape)): void {
  if (readList(source.CORS_ORIGIN).includes("*")) {
    throw new ConfigError("CORS_ORIGIN", 'must list explicit origins in production; "*" is refused');
  }
  const level = source.LOG_LEVEL?.trim();
  if (level === "debug" || level === "trace") {
    throw new ConfigError("LOG_LEVEL", `"${level}" is refused in production because debug logs can carry request data; use info or warn`);
  }
  for (const key of keys) {
    const value = source[key]?.trim();
    if (!value) continue;
    const lower = value.toLowerCase();
    const marker = PLACEHOLDER_MARKERS.find((item) => lower.includes(item));
    if (marker) {
      throw new ConfigError(key, `still contains the example placeholder "${marker}"; set a real value before running in production`);
    }
    if (SECRET_NAME.test(key) && value.length < MIN_SECRET_LENGTH) {
      throw new ConfigError(key, `must be at least ${MIN_SECRET_LENGTH} characters in production (it has ${value.length})`);
    }
  }
}

/**
 * The address to listen on. PORT wins; HTTP_ADDRESS is accepted as an alias
 * (the name the Go and Django services use) and may also name the interface.
 */
export function resolveListenAddress(env: { PORT?: number | undefined; HTTP_ADDRESS?: string | undefined }): ListenAddress {
  const alias = env.HTTP_ADDRESS ? parseHttpAddress(env.HTTP_ADDRESS) : undefined;
  if (alias && env.PORT !== undefined && alias.port !== env.PORT) {
    throw new ConfigError("HTTP_ADDRESS", `names port ${alias.port} but PORT is ${env.PORT}; set one of them`);
  }
  return { host: alias?.host, port: env.PORT ?? alias?.port ?? DEFAULT_PORT };
}

/** For `server.js healthcheck`: the listen address without the rest of the configuration. */
export function readListenAddress(source: EnvironmentSource): ListenAddress {
  const schema = environmentSchema.pick({ PORT: true, HTTP_ADDRESS: true });
  const result = schema.safeParse(source);
  if (!result.success)
    throw new ConfigError(String(result.error.issues[0]?.path[0] ?? "PORT"), result.error.issues[0]?.message ?? "is invalid");
  return resolveListenAddress(result.data);
}

function parseHttpAddress(value: string): ListenAddress {
  const match = /^(?:(\[[^\]]+\]|[^:]*):)?(\d{1,5})$/.exec(value.trim());
  const port = match ? Number(match[2]) : Number.NaN;
  if (!match || port > 65_535) {
    throw new ConfigError("HTTP_ADDRESS", `must look like ":4000", "0.0.0.0:4000" or "4000" (received "${value}")`);
  }
  const host = match[1]?.replace(/^\[|\]$/g, "");
  return { host: host ? host : undefined, port };
}

/** Splits a comma-separated value, ignoring blanks. */
export function readList(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function readTrustedProxies(value: string | undefined): false | number | string[] {
  const entries = readList(value);
  if (entries.length === 0) return false;
  if (entries.length === 1 && /^\d+$/.test(entries[0]!)) return Number(entries[0]);
  return entries;
}

/** The origin a browser sends in its Origin header, or undefined when the value is not one. */
function toOrigin(value: string): string | undefined {
  try {
    const url = new URL(value);
    const isOrigin = (url.protocol === "http:" || url.protocol === "https:") && url.origin === value.replace(/\/$/, "");
    return isOrigin ? url.origin : undefined;
  } catch {
    return undefined;
  }
}
