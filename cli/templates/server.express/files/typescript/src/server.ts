import { existsSync } from "node:fs";
import type { RequestHandler } from "express";
import { createApp } from "./app.js";
import { ConfigError, loadConfig, readListenAddress } from "./config/index.js";
import { createRuntimeState, probeLiveness, type ReadinessCheck } from "./http/health.js";
import { createListener } from "./http/listener.js";
import { memoryRateLimitStore, type RateLimitStoreFactory } from "./http/middleware/rate-limit.js";
import { createDatabase } from "./platform/database.js";
import { createIdempotencyPurger, createIdempotencyStore } from "./platform/idempotency.js";
import { createLifecycle, createShutdown, type ShutdownStep } from "./platform/lifecycle.js";
import { createAdvisoryLocks } from "./platform/locks.js";
import { createLogger } from "./platform/logger.js";
// @praxis:imports

/**
 * The composition root: the only file that reads the environment and the only
 * place adapters, middleware and modules are wired together. The order is the
 * contract:
 *
 *   config → logger → platform adapters (lifecycle) → app → start adapters
 *   → listen → on SIGTERM/SIGINT: stop accepting, drain, stop workers,
 *   stop adapters in reverse, exit 0
 *
 * Capabilities and generators insert code at the @praxis: anchors.
 */

export const SERVICE_NAME = "{{projectName}}-api";

export async function main(): Promise<void> {
  // A local .env is read when present; deployed environments set real variables.
  if (existsSync(".env")) process.loadEnvFile(".env");

  const config = loadConfig(process.env);
  // @praxis:config

  const logger = createLogger({ level: config.log.level, service: SERVICE_NAME });
  const lifecycle = createLifecycle({ logger, taskTimeoutMs: config.shutdown.taskTimeoutMs });

  const database = lifecycle.register(createDatabase(config.database, logger));
  const idempotencyStore = createIdempotencyStore(database.client);
  lifecycle.register(createIdempotencyPurger(idempotencyStore, logger));
  const locks = createAdvisoryLocks(database.client);
  const readinessChecks: ReadinessCheck[] = [{ name: "database", check: () => database.check() }];
  // Rate-limit counters stay in this process's memory unless a capability assigns a shared store here.
  // eslint-disable-next-line prefer-const -- the redis-cache capability reassigns it at the platform anchor below
  let rateLimitStore: RateLimitStoreFactory = memoryRateLimitStore;
  // @praxis:platform

  const middleware: RequestHandler[] = [];
  // @praxis:middleware

  const state = createRuntimeState();
  const app = createApp({
    config,
    logger,
    health: { state, checks: readinessChecks },
    idempotency: idempotencyStore,
    rateLimitStore,
    middleware,
    api: { config, db: database.client, locks, logger },
  });
  const listener = createListener(app, config.http, logger);

  const shutdownSteps: ShutdownStep[] = [
    {
      name: "http",
      run: () => {
        state.shuttingDown = true;
        return listener.close(config.shutdown.drainTimeoutMs);
      },
    },
    // Workers and schedulers stop here, after the last request has drained.
    // @praxis:shutdown
    { name: "platform", run: () => lifecycle.stop() },
  ];
  const shutdown = createShutdown({ logger, steps: shutdownSteps });
  const exitAfterShutdown = (reason: string) => {
    void shutdown(reason).then((code) => process.exit(code));
  };
  // process.on, not once: a second signal must reach the memoised shutdown (which logs it)
  // instead of Node's default handler, which would kill the process mid-drain.
  process.on("SIGTERM", () => exitAfterShutdown("SIGTERM"));
  process.on("SIGINT", () => exitAfterShutdown("SIGINT"));

  try {
    await lifecycle.start();
    // @praxis:startup
    // A signal during startup has already begun shutdown; do not open the port behind it.
    if (state.shuttingDown) return;
    await listener.listen();
    state.started = true;
    logger.info({ env: config.env }, "started");
  } catch (error) {
    logger.fatal({ err: error }, "startup failed");
    await shutdown("startup failed");
    process.exit(1);
  }
}

// `node dist/server.js healthcheck` is the container HEALTHCHECK: it probes the
// running server's live endpoint and exits 0 or 1.
// START_SERVER=false lets tests import this file without starting anything.
if (process.argv[2] === "healthcheck") {
  void probeLiveness(readListenAddress(process.env)).then((code) => process.exit(code));
} else if (process.env.START_SERVER !== "false") {
  main().catch((error: unknown) => {
    // Reached before the logger exists, so it goes to stderr. A ConfigError's message names the variable.
    console.error(error instanceof ConfigError ? error.message : error);
    process.exit(1);
  });
}
