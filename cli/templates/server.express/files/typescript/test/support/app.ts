import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { Writable } from "node:stream";
import type { Express, RequestHandler } from "express";
import { createApp } from "../../src/app.js";
import { loadConfig, type AppConfig } from "../../src/config/index.js";
import type { ErrorEnvelope } from "../../src/http/errors.js";
import { createRuntimeState, type ReadinessCheck, type RuntimeState } from "../../src/http/health.js";
import type { RateLimitStoreFactory } from "../../src/http/middleware/rate-limit.js";
import type { Database } from "../../src/platform/database.js";
import type { IdempotencyStore } from "../../src/platform/idempotency.js";
import type { Locks } from "../../src/platform/locks.js";
import { createLogger, type Logger } from "../../src/platform/logger.js";
import { REQUIRED_TEST_ENV } from "./env.js";
import { createMemoryIdempotencyStore } from "./memory-idempotency-store.js";

/** A valid configuration for tests; nothing is contacted at this address. */
export function testConfig(overrides: Record<string, string> = {}): AppConfig {
  return loadConfig({
    ...REQUIRED_TEST_ENV,
    NODE_ENV: "test",
    DATABASE_URL: "postgresql://app:app@127.0.0.1:1/app",
    LOG_LEVEL: "silent",
    ...overrides,
  });
}

/** A logger whose JSON lines the test can read. */
export function captureLogger(level: AppConfig["log"]["level"] = "info"): { logger: Logger; lines: () => Array<Record<string, unknown>> } {
  const chunks: string[] = [];
  const destination = new Writable({
    write(chunk: Buffer, _encoding, callback) {
      chunks.push(chunk.toString("utf8"));
      callback();
    },
  });
  const logger = createLogger({ level, service: "test", destination });
  return {
    logger,
    lines: () =>
      chunks
        .join("")
        .split("\n")
        .filter(Boolean)
        .map((line) => JSON.parse(line) as Record<string, unknown>),
  };
}

export interface TestAppOptions {
  env?: Record<string, string>;
  checks?: ReadinessCheck[];
  state?: RuntimeState;
  idempotency?: IdempotencyStore;
  /** The identify step of the auth provider (src/http/middleware/auth.ts), as src/server.ts wires it. */
  authenticate?: RequestHandler;
  middleware?: RequestHandler[];
  logger?: Logger;
  rateLimitStore?: RateLimitStoreFactory;
  db?: Database;
}

/** createApp with test doubles: started, no readiness checks, in-memory idempotency store. */
export function buildApp(options: TestAppOptions = {}): { app: Express; config: AppConfig; state: RuntimeState } {
  const config = testConfig(options.env);
  const state = options.state ?? Object.assign(createRuntimeState(), { started: true });
  const logger = options.logger ?? createLogger({ level: "silent", service: "test" });
  const app = createApp({
    config,
    logger,
    health: { state, checks: options.checks ?? [] },
    idempotency: options.idempotency ?? createMemoryIdempotencyStore(),
    rateLimitStore: options.rateLimitStore,
    authenticate: options.authenticate,
    middleware: options.middleware,
    api: { config, logger, db: options.db ?? ({} as Database), locks: {} as Locks },
  });
  return { app, config, state };
}

/** Serves the app on a free loopback port for the duration of `run`. */
export async function withServer<T>(app: Express, run: (baseUrl: string) => Promise<T>): Promise<T> {
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  try {
    const { port } = server.address() as AddressInfo;
    return await run(`http://127.0.0.1:${port}`);
  } finally {
    server.closeAllConnections();
    await new Promise((resolve) => server.close(resolve));
  }
}

/** The `error` object of an error envelope response. */
export async function readError(response: Response): Promise<ErrorEnvelope["error"]> {
  return ((await response.json()) as ErrorEnvelope).error;
}

/**
 * A test-only route, added through the capability middleware slot. Tests put
 * these under /api/v1/_test/: no route praxiflow add writes has an underscore
 * in its path, so they never collide with a feature module.
 */
export function route(method: string, path: string, handler: RequestHandler): RequestHandler {
  return (request, response, next) => {
    if (request.method === method && request.path === path) return handler(request, response, next);
    next();
  };
}
