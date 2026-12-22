import { existsSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ConfigError, loadConfig, type AppConfig } from "../config/index.js";
import { createDatabase, type Database } from "../platform/database.js";
import { createLifecycle, createShutdown } from "../platform/lifecycle.js";
import { createAdvisoryLocks, type Locks } from "../platform/locks.js";
import { createLogger, type Logger } from "../platform/logger.js";
import { checkHeartbeat, createJobWorker, type JobHandler } from "../platform/queue.js";
import { exampleJobs } from "../modules/example/index.js";
// @praxis:imports

/**
 * The worker's composition root (`npm run worker`, `node dist/jobs/worker.js`
 * in the image): it reads the configuration, starts the platform adapters the
 * jobs use, and runs the jobs the modules define. It holds no job logic: each
 * job lives in its module's jobs.ts and is registered in JOBS below.
 *
 *   config → logger → platform adapters (lifecycle) → worker
 *   → on SIGTERM/SIGINT: stop taking jobs, wait for the running ones,
 *   stop adapters in reverse, exit 0
 */

export const SERVICE_NAME = "{{projectName}}-worker";

/** Touched while the worker takes jobs; `worker.js healthcheck` (the container health check) reads it. */
export const HEARTBEAT_FILE = path.join(tmpdir(), "praxis-worker.heartbeat");

/** What every job receives besides its payload. A module's JobContext names the part it uses. */
export interface WorkerContext {
  config: AppConfig;
  db: Database;
  locks: Locks;
  logger: Logger;
}

/**
 * Every job the worker runs, by name ("<module>.<job>"). `praxiflow add job`
 * registers new ones at the anchor; a module's jobs come from its index.ts.
 */
export const JOBS = {
  "example.process": exampleJobs.process,
  // @praxis:jobs
} satisfies Record<string, JobHandler<WorkerContext>>;

export async function main(): Promise<void> {
  // A local .env is read when present; deployed environments set real variables.
  if (existsSync(".env")) process.loadEnvFile(".env");

  const config = loadConfig(process.env);
  const logger = createLogger({ level: config.log.level, service: SERVICE_NAME });
  const lifecycle = createLifecycle({ logger, taskTimeoutMs: config.shutdown.taskTimeoutMs });

  const database = lifecycle.register(createDatabase(config.database, logger));
  const locks = createAdvisoryLocks(database.client);
  // @praxis:platform

  const context: WorkerContext = { config, db: database.client, locks, logger };
  const worker = createJobWorker({
    jobs: config.jobs,
    redis: config.redis,
    handlers: JOBS,
    context,
    logger,
    heartbeatFile: HEARTBEAT_FILE,
  });

  let stopping = false;
  const shutdown = createShutdown({
    logger,
    steps: [
      { name: "worker", run: () => worker.close() },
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
    await worker.start();
    logger.info({ queue: config.jobs.queue, jobs: Object.keys(JOBS) }, "started");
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

// `node dist/jobs/worker.js healthcheck` is the container health check: it exits 0
// while the worker's heartbeat is fresh. Tests import this file without starting it.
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
