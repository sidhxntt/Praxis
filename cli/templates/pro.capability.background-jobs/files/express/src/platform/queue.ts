import { utimes, writeFile, stat } from "node:fs/promises";
import { Queue, UnrecoverableError, Worker, type Job, type JobsOptions } from "bullmq";
import { Redis } from "ioredis";
import type { AppConfig } from "../config/index.js";
import { withTimeout, type LifecycleComponent } from "./lifecycle.js";
import type { Logger } from "./logger.js";

/**
 * Background jobs on Redis with BullMQ (the background-jobs capability).
 *
 *   createJobQueue   the producer: the API and the jobs a module runs enqueue with it
 *   createJobWorker  the consumer: src/jobs/worker.ts runs the modules' jobs with it
 *
 * A job is a name ("<module>.<job>") and a JSON payload. It is retried
 * JOBS_ATTEMPTS times with exponential backoff from JOBS_BACKOFF_MS; a handler
 * that throws PermanentJobError (an invalid payload, say) fails at once,
 * without retries. Completed jobs are kept for a day and failed ones for a
 * week, so they can be inspected. Nothing connects at import time: the
 * lifecycle starts the queue, and the worker's composition root starts the worker.
 */

export type JobsConfig = AppConfig["jobs"];
export type RedisConfig = AppConfig["redis"];

/** What a module's job receives: its payload and the worker's context. It must be safe to run twice. */
export type JobHandler<Context> = (payload: unknown, context: Context) => Promise<void>;

/** A job that cannot succeed by being retried (an invalid payload): it fails at once. */
export class PermanentJobError extends UnrecoverableError {
  constructor(message: string) {
    super(message);
    this.name = "PermanentJobError";
  }
}

export interface EnqueueOptions {
  /**
   * A stable ID makes enqueueing idempotent: while a job with this ID is kept
   * (waiting, running, or completed in the last day), another is not added.
   * Letters, digits, ".", "_" and "-" only.
   */
  jobId?: string;
  /** Run no earlier than this many milliseconds from now. */
  delayMs?: number;
}

export type JobState = "waiting" | "delayed" | "active" | "completed" | "failed" | "prioritized" | "waiting-children" | "unknown";

export interface JobInfo {
  id: string;
  name: string;
  state: JobState;
  /** How many times the job has run so far. */
  attemptsMade: number;
  /** The last error, for a failed job. */
  failedReason?: string;
}

export interface JobQueue extends LifecycleComponent {
  /** Adds a job for the worker and returns its ID. Fails at once while Redis is unreachable. */
  enqueue(name: string, payload: unknown, options?: EnqueueOptions): Promise<string>;
  /** A job's state, or undefined when it is unknown or no longer kept. */
  inspect(jobId: string): Promise<JobInfo | undefined>;
  /** Resolves when Redis answers PING; the readiness probe calls it. */
  check(): Promise<void>;
}

const JOB_ID = /^[A-Za-z0-9._-]{1,200}$/;
const DAY_SECONDS = 24 * 3_600;

/** The options every job gets unless it says otherwise. */
export function defaultJobOptions(config: JobsConfig): JobsOptions {
  return {
    attempts: config.attempts,
    backoff: { type: "exponential", delay: config.backoffMs },
    removeOnComplete: { age: DAY_SECONDS, count: 10_000 },
    removeOnFail: { age: 7 * DAY_SECONDS },
  };
}

/**
 * A Redis connection for BullMQ. A worker blocks on Redis and must retry its
 * commands until Redis is back (BullMQ requires maxRetriesPerRequest: null); a
 * producer fails a command at once while Redis is down, so a request that
 * enqueues answers instead of hanging.
 */
export function connectRedis(config: RedisConfig, role: "producer" | "consumer", logger: Logger): Redis {
  const client = new Redis(config.url, {
    lazyConnect: true,
    connectTimeout: config.connectTimeoutMs,
    maxRetriesPerRequest: role === "consumer" ? null : 1,
    enableOfflineQueue: role === "consumer",
    retryStrategy: (times) => Math.min(times * 200, 3_000),
  });
  let reported = false;
  // Without a listener, a connection error would crash the process. Log the first of a run of errors.
  client.on("error", (error: unknown) => {
    if (reported || client.status === "wait") return;
    reported = true;
    logger.warn({ err: error, role }, "job queue redis connection error");
  });
  client.on("ready", () => {
    reported = false;
  });
  return client;
}

/** Closes a connection from connectRedis, whatever state it is in. */
export async function closeRedis(client: Redis | undefined): Promise<void> {
  if (!client || client.status === "end") return;
  try {
    await client.quit();
  } catch {
    client.disconnect();
  }
}

export function createJobQueue(config: JobsConfig, redis: RedisConfig, logger: Logger): JobQueue {
  let client: Redis | undefined;
  let queue: Queue | undefined;

  const started = (): Queue => {
    if (!queue) throw new Error("the job queue is not started; the lifecycle starts it before the server listens");
    return queue;
  };

  return {
    name: "queue",
    async start() {
      client = connectRedis(redis, "producer", logger);
      await client.connect();
      await client.ping();
      queue = new Queue(config.queue, { connection: client, defaultJobOptions: defaultJobOptions(config) });
      await queue.waitUntilReady();
      logger.info({ queue: config.queue }, "job queue connected");
    },
    async stop() {
      await queue?.close();
      queue = undefined;
      await closeRedis(client);
      client = undefined;
    },
    async check() {
      if (!client) throw new Error("the job queue is not started");
      await client.ping();
    },
    async enqueue(name, payload, options = {}) {
      if (options.jobId !== undefined && !JOB_ID.test(options.jobId)) {
        throw new Error(`job ID "${options.jobId}" may use only letters, digits, ".", "_" and "-" (up to 200)`);
      }
      const job = await started().add(name, payload ?? {}, {
        ...(options.jobId === undefined ? {} : { jobId: options.jobId }),
        ...(options.delayMs === undefined ? {} : { delay: options.delayMs }),
      });
      return String(job.id);
    },
    async inspect(jobId) {
      // The state first: a job read before it is, may have finished in between.
      const state = (await started().getJobState(jobId)) as JobState;
      const job = await started().getJob(jobId);
      if (!job) return undefined;
      return {
        id: String(job.id),
        name: job.name,
        state,
        attemptsMade: job.attemptsMade,
        ...(job.failedReason ? { failedReason: job.failedReason } : {}),
      };
    },
  };
}

/** The part of a BullMQ job a processor reads. */
export type ProcessedJob = Pick<Job, "id" | "name" | "data" | "attemptsMade">;

/**
 * Turns the registry of handlers into the function the worker calls per job.
 * An unknown name fails at once: retrying cannot register the handler.
 */
export function jobProcessor<Context extends { logger: Logger }>(
  handlers: Readonly<Record<string, JobHandler<Context>>>,
  context: Context,
): (job: ProcessedJob) => Promise<void> {
  return async (job) => {
    const handler = Object.hasOwn(handlers, job.name) ? handlers[job.name] : undefined;
    if (!handler) {
      throw new PermanentJobError(`no handler is registered for job "${job.name}"; register it in src/jobs/worker.ts (JOBS)`);
    }
    const logger = context.logger.child({ job: job.name, jobId: job.id, attempt: job.attemptsMade + 1 });
    await handler(job.data, { ...context, logger });
  };
}

/** Whether a failed job will run again. */
export function willRetry(job: Pick<Job, "attemptsMade" | "opts">, error: unknown): boolean {
  if (error instanceof UnrecoverableError || (error instanceof Error && error.name === "PermanentJobError")) return false;
  return job.attemptsMade < (job.opts.attempts ?? 1);
}

export interface JobWorkerOptions<Context extends { logger: Logger }> {
  jobs: JobsConfig;
  redis: RedisConfig;
  /** The queue to consume; JOBS_QUEUE when omitted. */
  queue?: string;
  handlers: Readonly<Record<string, JobHandler<Context>>>;
  context: Context;
  logger: Logger;
  /** Touched while the worker runs, for the container health check (checkHeartbeat). */
  heartbeatFile?: string;
  concurrency?: number;
}

export interface JobWorker {
  /** Connects and starts taking jobs. */
  start(): Promise<void>;
  /** Stops taking jobs and waits for the running ones (JOBS_SHUTDOWN_TIMEOUT_MS), then disconnects. */
  close(): Promise<void>;
}

/** How often a running worker touches its heartbeat file, and how old the file may be for the health check. */
export const HEARTBEAT_INTERVAL_MS = 10_000;
export const HEARTBEAT_MAX_AGE_MS = 3 * HEARTBEAT_INTERVAL_MS;

/**
 * Touches `file` every HEARTBEAT_INTERVAL_MS while `alive` says the process
 * is doing its work; returns the function that stops it.
 */
export function startHeartbeat(file: string | undefined, alive: () => Promise<boolean>, logger: Logger): () => void {
  if (!file) return () => undefined;
  const beat = async () => {
    try {
      if (await alive()) await touch(file);
    } catch (error) {
      logger.warn({ err: error }, "heartbeat failed");
    }
  };
  void beat();
  const timer = setInterval(() => void beat(), HEARTBEAT_INTERVAL_MS);
  timer.unref();
  return () => clearInterval(timer);
}

/** Alive while the BullMQ worker runs and its Redis connection answers. */
export function workerAlive(worker: () => Worker | undefined, client: () => Redis | undefined): () => Promise<boolean> {
  return async () => {
    const connection = client();
    if (!worker()?.isRunning() || connection?.status !== "ready") return false;
    await connection.ping();
    return true;
  };
}

export function createJobWorker<Context extends { logger: Logger }>(options: JobWorkerOptions<Context>): JobWorker {
  const { jobs, redis, logger } = options;
  const name = options.queue ?? jobs.queue;
  let client: Redis | undefined;
  let worker: Worker | undefined;
  let stopHeartbeat: () => void = () => undefined;

  return {
    async start() {
      client = connectRedis(redis, "consumer", logger);
      await client.connect();
      await client.ping();
      worker = new Worker(name, jobProcessor(options.handlers, options.context), {
        connection: client,
        concurrency: options.concurrency ?? jobs.concurrency,
        autorun: true,
      });
      worker.on("completed", (job) => {
        logger.info({ job: job.name, jobId: job.id, attempt: job.attemptsMade }, "job completed");
      });
      worker.on("failed", (job, error) => {
        if (!job) return logger.error({ err: error }, "job failed");
        const retry = willRetry(job, error);
        logger[retry ? "warn" : "error"](
          { job: job.name, jobId: job.id, attempt: job.attemptsMade, err: error },
          retry ? "job failed; it will be retried" : "job failed permanently",
        );
      });
      worker.on("error", (error) => logger.error({ err: error }, "worker error"));
      await worker.waitUntilReady();
      stopHeartbeat = startHeartbeat(
        options.heartbeatFile,
        workerAlive(
          () => worker,
          () => client,
        ),
        logger,
      );
      logger.info({ queue: name, concurrency: options.concurrency ?? jobs.concurrency }, "worker taking jobs");
    },
    async close() {
      stopHeartbeat();
      if (worker) {
        try {
          // close() waits for the jobs in progress; past the timeout, they are left to be retried.
          await withTimeout(worker.close(), jobs.shutdownTimeoutMs, "waiting for running jobs");
        } catch (error) {
          logger.warn({ err: error }, "jobs still running at shutdown; they will be retried");
          await worker.close(true);
        }
      }
      worker = undefined;
      await closeRedis(client);
      client = undefined;
    },
  };
}

async function touch(file: string): Promise<void> {
  const now = new Date();
  try {
    await utimes(file, now, now);
  } catch {
    await writeFile(file, `${now.toISOString()}\n`);
  }
}

/** For `worker.js healthcheck`: true when the heartbeat file was touched recently. */
export async function checkHeartbeat(file: string, maxAgeMs = HEARTBEAT_MAX_AGE_MS): Promise<boolean> {
  try {
    return Date.now() - (await stat(file)).mtimeMs <= maxAgeMs;
  } catch {
    return false;
  }
}
