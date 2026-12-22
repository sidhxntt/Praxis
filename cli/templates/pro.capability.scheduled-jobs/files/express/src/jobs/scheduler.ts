import { existsSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ConfigError, loadConfig, type AppConfig } from "../config/index.js";
import { createDatabase, type Database } from "../platform/database.js";
import { createLifecycle, createShutdown } from "../platform/lifecycle.js";
import { createAdvisoryLocks, type Locks } from "../platform/locks.js";
import { createLogger, type Logger } from "../platform/logger.js";
import { checkHeartbeat } from "../platform/queue.js";
import { createJobScheduler, type ScheduledJob } from "../platform/scheduler.js";
import { exampleJobs } from "../modules/example/index.js";
// @praxis:imports

/**
 * The scheduler's composition root (`npm run scheduler`, `node
 * dist/jobs/scheduler.js` in the image): it registers SCHEDULES as BullMQ
 * repeatable jobs and runs each tick under a PostgreSQL advisory lock
 * (src/platform/scheduler.ts). Run one or more replicas: Redis creates one job
 * per tick, and the lock keeps a slow run from overlapping the next.
 *
 *   config → logger → platform adapters (lifecycle) → register schedules → run ticks
 *   → on SIGTERM/SIGINT: stop taking ticks, wait for running ones, stop adapters, exit 0
 */

export const SERVICE_NAME = "{{projectName}}-scheduler";

/** Touched while the scheduler runs; `scheduler.js healthcheck` (the container health check) reads it. */
export const HEARTBEAT_FILE = path.join(tmpdir(), "praxis-scheduler.heartbeat");

/** What every scheduled job receives. A module's JobContext names the part it uses. */
export interface SchedulerContext {
  config: AppConfig;
  db: Database;
  locks: Locks;
  logger: Logger;
}

/**
 * Every schedule, by name ("<module>.<job>"). `praxiflow add job <module>
 * <name> --schedule "<cron>"` adds one at the anchor. Cron expressions are UTC.
 */
export const SCHEDULES: Array<ScheduledJob<SchedulerContext>> = [
  { name: "example.tick", everyMs: 5 * 60_000, run: exampleJobs.tick },
  // @praxis:schedules
];

export async function main(): Promise<void> {
  // A local .env is read when present; deployed environments set real variables.
  if (existsSync(".env")) process.loadEnvFile(".env");

  const config = loadConfig(process.env);
  const logger = createLogger({ level: config.log.level, service: SERVICE_NAME });
  const lifecycle = createLifecycle({ logger, taskTimeoutMs: config.shutdown.taskTimeoutMs });

  const database = lifecycle.register(createDatabase(config.database, logger));
  const locks = createAdvisoryLocks(database.client);
  // @praxis:platform

  const context: SchedulerContext = { config, db: database.client, locks, logger };
  const scheduler = createJobScheduler({
    jobs: config.jobs,
    redis: config.redis,
    scheduler: config.scheduler,
    schedules: SCHEDULES,
    locks,
    context,
    logger,
    heartbeatFile: HEARTBEAT_FILE,
  });

  let stopping = false;
  const shutdown = createShutdown({
    logger,
    steps: [
      { name: "scheduler", run: () => scheduler.close() },
      { name: "platform", run: () => lifecycle.stop() },
    ],
  });
  const exitAfterShutdown = (reason: string) => {
    stopping = true;
    void shutdown(reason).then((code) => process.exit(code));
  };
  process.on("SIGTERM", () => exitAfterShutdown("SIGTERM"));
  process.on("SIGINT", () => exitAfterShutdown("SIGINT"));

  try {
    await lifecycle.start();
    if (stopping) return;
    await scheduler.start();
    logger.info({ schedules: SCHEDULES.map((schedule) => schedule.name) }, "started");
  } catch (error) {
    logger.fatal({ err: error }, "startup failed");
    await shutdown("startup failed");
    process.exit(1);
  }
}

function isEntryPoint(): boolean {
  try {
    return process.argv[1] !== undefined && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

// `node dist/jobs/scheduler.js healthcheck` is the container health check: it exits 0
// while the scheduler's heartbeat is fresh. Tests import this file without starting it.
if (isEntryPoint()) {
  if (process.argv[2] === "healthcheck") {
    void checkHeartbeat(HEARTBEAT_FILE).then((fresh) => process.exit(fresh ? 0 : 1));
  } else {
    main().catch((error: unknown) => {
      console.error(error instanceof ConfigError ? error.message : error);
      process.exit(1);
    });
  }
}
