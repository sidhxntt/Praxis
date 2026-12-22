import { mkdtemp, rm, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { JOBS } from "../../src/jobs/worker.js";
import { createLogger } from "../../src/platform/logger.js";
import { checkHeartbeat, createJobQueue, defaultJobOptions, jobProcessor, PermanentJobError, willRetry } from "../../src/platform/queue.js";
import { testConfig } from "../support/app.js";

const logger = createLogger({ level: "silent", service: "test" });
const directories: string[] = [];

afterAll(async () => {
  await Promise.all(directories.map((directory) => rm(directory, { recursive: true, force: true })));
});

describe("the worker's job registry", () => {
  it("names every job <module>.<job> and maps it to a handler", () => {
    expect(Object.keys(JOBS)).toContain("example.process");
    for (const [name, handler] of Object.entries(JOBS)) {
      expect(name).toMatch(/^[a-z][a-z0-9_]*\.[a-z][A-Za-z0-9]*$/);
      expect(typeof handler).toBe("function");
    }
  });
});

describe("jobProcessor", () => {
  it("runs the handler registered for the job's name with its payload and a child logger", async () => {
    const calls: Array<{ payload: unknown; hasLogger: boolean; extra: unknown }> = [];
    const process = jobProcessor(
      {
        "orders.sync": async (payload, context: { logger: typeof logger; extra: string }) => {
          calls.push({ payload, hasLogger: typeof context.logger.info === "function", extra: context.extra });
        },
      },
      { logger, extra: "shared" },
    );
    await process({ id: "1", name: "orders.sync", data: { orderId: 7 }, attemptsMade: 0 });
    expect(calls).toEqual([{ payload: { orderId: 7 }, hasLogger: true, extra: "shared" }]);
  });

  it("fails a job without a handler permanently, naming where to register it", async () => {
    const process = jobProcessor({}, { logger });
    const failure = process({ id: "1", name: "orders.unknown", data: {}, attemptsMade: 0 });
    await expect(failure).rejects.toBeInstanceOf(PermanentJobError);
    await expect(process({ id: "1", name: "toString", data: {}, attemptsMade: 0 })).rejects.toThrow("src/jobs/worker.ts");
  });
});

describe("retries", () => {
  const config = testConfig();

  it("retry JOBS_ATTEMPTS times with exponential backoff and keep finished jobs for inspection", () => {
    expect(config.jobs).toMatchObject({ queue: "jobs", attempts: 3, backoffMs: 1000, concurrency: 5 });
    expect(defaultJobOptions(config.jobs)).toMatchObject({
      attempts: 3,
      backoff: { type: "exponential", delay: 1000 },
      removeOnComplete: { age: 86_400 },
      removeOnFail: { age: 604_800 },
    });
  });

  it("stop after the last attempt or a permanent error", () => {
    const job = (attemptsMade: number) => ({ attemptsMade, opts: { attempts: 3 } });
    expect(willRetry(job(1), new Error("timeout"))).toBe(true);
    expect(willRetry(job(3), new Error("timeout"))).toBe(false);
    expect(willRetry(job(1), new PermanentJobError("invalid payload"))).toBe(false);
  });

  it("are configured from the environment, which is validated", () => {
    expect(testConfig({ JOBS_ATTEMPTS: "5", JOBS_QUEUE: "billing-jobs" }).jobs).toMatchObject({ attempts: 5, queue: "billing-jobs" });
    expect(() => testConfig({ JOBS_ATTEMPTS: "0" })).toThrow("JOBS_ATTEMPTS must be at least 1");
    expect(() => testConfig({ JOBS_QUEUE: "Jobs:1" })).toThrow("JOBS_QUEUE");
  });
});

describe("the job queue", () => {
  it("refuses a job ID BullMQ cannot store, before contacting Redis", async () => {
    const queue = createJobQueue(testConfig().jobs, testConfig().redis, logger);
    await expect(queue.enqueue("example.process", {}, { jobId: "order:1" })).rejects.toThrow('job ID "order:1"');
    await expect(queue.enqueue("example.process", {})).rejects.toThrow("not started");
    await expect(queue.check()).rejects.toThrow("not started");
  });
});

describe("the worker health check", () => {
  it("passes while the heartbeat file is fresh and fails when it is stale or missing", async () => {
    const directory = await mkdtemp(path.join(tmpdir(), "praxis-heartbeat-"));
    directories.push(directory);
    const file = path.join(directory, "worker.heartbeat");
    expect(await checkHeartbeat(file)).toBe(false);
    await writeFile(file, "now\n");
    expect(await checkHeartbeat(file)).toBe(true);
    const old = new Date(Date.now() - 120_000);
    await utimes(file, old, old);
    expect(await checkHeartbeat(file)).toBe(false);
  });
});
