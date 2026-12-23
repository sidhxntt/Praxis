import { Queue, Worker } from "bullmq";
import type { Redis } from "ioredis";
import type { AppConfig } from "../config/index.js";
import { withTimeout } from "./lifecycle.js";
import type { Locks } from "./locks.js";
import type { Logger } from "./logger.js";
import {
  closeRedis,
  connectRedis,
  PermanentJobError,
  startHeartbeat,
  workerAlive,
  type JobHandler,
  type JobsConfig,
  type RedisConfig,
} from "./queue.js";

/**
 * Scheduled jobs (the scheduled-jobs capability): BullMQ repeatable jobs on
 * Redis, run under PostgreSQL advisory locks.
 *
 * The scheduler process (src/jobs/scheduler.ts) registers every schedule as a
 * BullMQ job scheduler on its own queue, "<JOBS_QUEUE>-schedules", and removes
 * the ones no longer listed. Redis then creates exactly one job per tick, however
 * many scheduler replicas run. The replica that takes the job runs it while
 * holding the advisory lock "schedule:<name>", so a run that outlasts its
 * interval is never overlapped by the next one: that tick is skipped and logged.
 * Times are UTC.
 */

export type SchedulerConfig = AppConfig["scheduler"];

/** One schedule: a name ("<module>.<job>"), when it runs, and the module's task. */
export type ScheduledJob<Context> = { name: string; run: JobHandler<Context> } &
  /** A five-field cron expression (minute hour day-of-month month day-of-week), in UTC. */
  (
    | { cron: string; everyMs?: undefined }
    /** A fixed interval in milliseconds (at least a second). */
    | { everyMs: number; cron?: undefined }
  );

export interface RegisteredSchedule {
  name: string;
  cron?: string;
  everyMs?: number;
  /** When it runs next (milliseconds since the epoch). */
  next?: number;
}

const NAME = /^[A-Za-z0-9._-]{1,200}$/;
const CRON = /^\S+(\s+\S+){4}$/;

/** The queue the schedules run on. */
export function schedulesQueue(jobs: JobsConfig): string {
  return `${jobs.queue}-schedules`;
}

/** Throws, naming the schedule, when the list cannot be registered as it is. */
export function checkSchedules(schedules: ReadonlyArray<ScheduledJob<never>>): void {
  const seen = new Set<string>();
  for (const schedule of schedules) {
    if (!NAME.test(schedule.name)) throw new Error(`schedule "${schedule.name}": a name uses letters, digits, ".", "_" and "-" only`);
    if (seen.has(schedule.name)) throw new Error(`schedule "${schedule.name}" is listed twice in src/jobs/scheduler.ts`);
    seen.add(schedule.name);
    if (schedule.cron !== undefined && !CRON.test(schedule.cron.trim())) {
      throw new Error(`schedule "${schedule.name}": "${schedule.cron}" is not a five-field cron expression such as "0 3 * * *"`);
    }
    if (schedule.everyMs !== undefined && (!Number.isInteger(schedule.everyMs) || schedule.everyMs < 1_000)) {
      throw new Error(`schedule "${schedule.name}": everyMs must be a whole number of milliseconds, at least 1000`);
    }
    if ((schedule.cron === undefined) === (schedule.everyMs === undefined)) {
      throw new Error(`schedule "${schedule.name}" needs exactly one of cron and everyMs`);
    }
  }
}

export interface JobSchedulerOptions<Context extends { logger: Logger }> {
  jobs: JobsConfig;
  redis: RedisConfig;
  scheduler: SchedulerConfig;
  schedules: ReadonlyArray<ScheduledJob<Context>>;
  locks: Locks;
  context: Context;
  logger: Logger;
  /** Touched while the scheduler runs, for the container health check (checkHeartbeat). */
  heartbeatFile?: string;
}

export interface JobScheduler {
  /** Registers the schedules (removing stale ones) and starts running them. */
  start(): Promise<void>;
  /** Stops taking runs and waits for the running ones (JOBS_SHUTDOWN_TIMEOUT_MS). */
  close(): Promise<void>;
}

/**
 * Runs one tick of a schedule under its advisory lock. Returns false when the
 * previous run still holds the lock and this tick was skipped.
 */
export async function runScheduled<Context extends { logger: Logger }>(
  schedule: ScheduledJob<Context>,
  locks: Locks,
  context: Context,
  lockTimeoutMs: number,
): Promise<boolean> {
  const logger = context.logger.child({ schedule: schedule.name });
  const result = await locks.tryWithLock(`schedule:${schedule.name}`, () => schedule.run({}, { ...context, logger }), {
    timeoutMs: lockTimeoutMs,
  });
  if (!result.acquired) logger.warn("scheduled run skipped: the previous run still holds the lock");
  return result.acquired;
}

export function createJobScheduler<Context extends { logger: Logger }>(options: JobSchedulerOptions<Context>): JobScheduler {
  const { jobs, redis, logger, schedules } = options;
  const queueName = schedulesQueue(jobs);
  const byName = new Map(schedules.map((schedule) => [schedule.name, schedule]));
  let producer: Redis | undefined;
  let consumer: Redis | undefined;
  let queue: Queue | undefined;
  let worker: Worker | undefined;
  let stopHeartbeat: () => void = () => undefined;

  return {
    async start() {
      checkSchedules(schedules as ReadonlyArray<ScheduledJob<never>>);
      producer = connectRedis(redis, "producer", logger);
      await producer.connect();
      queue = new Queue(queueName, { connection: producer });
      await queue.waitUntilReady();
      for (const schedule of schedules) {
        const repeat = schedule.cron !== undefined ? { pattern: schedule.cron.trim(), tz: "UTC" } : { every: schedule.everyMs };
        await queue.upsertJobScheduler(schedule.name, repeat, {
          name: schedule.name,
          data: {},
          // A failed tick is not retried: the next tick runs on time instead.
          opts: { attempts: 1, removeOnComplete: { count: 100 }, removeOnFail: { count: 100 } },
        });
      }
      for (const registered of await queue.getJobSchedulers()) {
        const id = registered.id ?? registered.key;
        if (!byName.has(id)) {
          await queue.removeJobScheduler(id);
          logger.info({ schedule: id }, "removed a schedule no longer listed in src/jobs/scheduler.ts");
        }
      }

      consumer = connectRedis(redis, "consumer", logger);
      await consumer.connect();
      worker = new Worker(
        queueName,
        async (job) => {
          const schedule = byName.get(job.name);
          if (!schedule) throw new PermanentJobError(`no schedule named "${job.name}" is listed in src/jobs/scheduler.ts`);
          await runScheduled(schedule, options.locks, options.context, options.scheduler.lockTimeoutMs);
        },
        { connection: consumer, concurrency: Math.max(1, schedules.length), autorun: true },
      );
      worker.on("failed", (job, error) => logger.error({ schedule: job?.name, err: error }, "scheduled run failed"));
      worker.on("completed", (job) => logger.info({ schedule: job.name }, "scheduled run finished"));
      worker.on("error", (error) => logger.error({ err: error }, "scheduler error"));
      await worker.waitUntilReady();
      stopHeartbeat = startHeartbeat(
        options.heartbeatFile,
        workerAlive(
          () => worker,
          () => consumer,
        ),
        logger,
      );
      logger.info({ queue: queueName, schedules: schedules.map((schedule) => schedule.name) }, "schedules registered");
    },
    async close() {
      stopHeartbeat();
      if (worker) {
        try {
          await withTimeout(worker.close(), jobs.shutdownTimeoutMs, "waiting for running schedules");
        } catch (error) {
          logger.warn({ err: error }, "scheduled runs still running at shutdown");
          await worker.close(true);
        }
      }
      await queue?.close();
      worker = undefined;
      queue = undefined;
      await closeRedis(consumer);
      await closeRedis(producer);
      consumer = producer = undefined;
    },
  };
}

/** The schedules registered in Redis, for operators and checks: what the running scheduler holds. */
export async function listSchedules(jobs: JobsConfig, redis: RedisConfig, logger: Logger): Promise<RegisteredSchedule[]> {
  const client = connectRedis(redis, "producer", logger);
  await client.connect();
  const queue = new Queue(schedulesQueue(jobs), { connection: client });
  try {
    return (await queue.getJobSchedulers()).map((registered) => ({
      name: registered.id ?? registered.key,
      ...(registered.pattern ? { cron: registered.pattern } : {}),
      ...(registered.every ? { everyMs: Number(registered.every) } : {}),
      ...(registered.next ? { next: Number(registered.next) } : {}),
    }));
  } finally {
    await queue.close();
    await closeRedis(client);
  }
}
