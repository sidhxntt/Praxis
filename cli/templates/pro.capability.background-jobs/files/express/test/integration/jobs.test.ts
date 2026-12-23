import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createLogger } from "../../src/platform/logger.js";
import { createJobQueue, createJobWorker, PermanentJobError, type JobQueue, type JobWorker } from "../../src/platform/queue.js";
import { integrationConfig } from "./support.js";

// Like DATABASE_URL, a missing Redis fails the run instead of skipping it.
if (!process.env.REDIS_URL) {
  throw new Error("The background-jobs integration tests need REDIS_URL, for example: docker run -d -p 6379:6379 redis:8.8.6-alpine");
}

const logger = createLogger({ level: "silent", service: "test" });
// A queue of its own per run, so a worker elsewhere never takes these jobs.
const config = integrationConfig({ REDIS_URL: process.env.REDIS_URL!, JOBS_QUEUE: `test-${randomUUID()}`, JOBS_BACKOFF_MS: "50" });
const ran: Array<{ name: string; payload: unknown }> = [];
let flakyAttempts = 0;
let release: () => void = () => undefined;

const handlers = {
  async "test.ok"(payload: unknown) {
    ran.push({ name: "test.ok", payload });
  },
  async "test.flaky"(payload: unknown) {
    flakyAttempts += 1;
    if (flakyAttempts === 1) throw new Error("a transient failure");
    ran.push({ name: "test.flaky", payload });
  },
  async "test.invalid"() {
    throw new PermanentJobError("the payload is invalid");
  },
  async "test.slow"() {
    await new Promise<void>((resolve) => {
      release = resolve;
    });
    ran.push({ name: "test.slow", payload: {} });
  },
};

let queue: JobQueue;
let worker: JobWorker;

async function settled(id: string): Promise<NonNullable<Awaited<ReturnType<JobQueue["inspect"]>>>> {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const info = await queue.inspect(id);
    if (info && (info.state === "completed" || info.state === "failed")) return info;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error(`job ${id} did not finish`);
}

beforeAll(async () => {
  queue = createJobQueue(config.jobs, config.redis, logger);
  await queue.start!();
  worker = createJobWorker({ jobs: config.jobs, redis: config.redis, handlers, context: { logger }, logger });
  await worker.start();
});

afterAll(async () => {
  release();
  await worker?.close();
  await queue?.stop!();
});

describe("background jobs on Redis (BullMQ)", () => {
  it("answers the readiness check", async () => {
    await expect(queue.check()).resolves.toBeUndefined();
  });

  it("runs an enqueued job through its handler with its payload", async () => {
    const id = await queue.enqueue("test.ok", { orderId: 1 });
    expect(await settled(id)).toMatchObject({ state: "completed", attemptsMade: 1, name: "test.ok" });
    expect(ran).toContainEqual({ name: "test.ok", payload: { orderId: 1 } });
  });

  it("retries a job that fails, then completes it", async () => {
    const id = await queue.enqueue("test.flaky", { orderId: 2 });
    expect(await settled(id)).toMatchObject({ state: "completed", attemptsMade: 2 });
    expect(flakyAttempts).toBe(2);
  });

  it("fails a permanent error and an unknown job at once, without retries", async () => {
    const invalid = await settled(await queue.enqueue("test.invalid", {}));
    expect(invalid).toMatchObject({ state: "failed", attemptsMade: 1, failedReason: "the payload is invalid" });
    const unknown = await settled(await queue.enqueue("test.unknown", {}));
    expect(unknown.state).toBe("failed");
    expect(unknown.attemptsMade).toBe(1);
    expect(unknown.failedReason).toContain('no handler is registered for job "test.unknown"');
  });

  it("adds a job with a given ID once, however often it is enqueued", async () => {
    const jobId = `order-${randomUUID()}`;
    const first = await queue.enqueue("test.ok", { once: jobId }, { jobId });
    const second = await queue.enqueue("test.ok", { once: jobId }, { jobId });
    expect(second).toBe(first);
    await settled(first);
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(ran.filter((item) => (item.payload as { once?: string }).once === jobId)).toHaveLength(1);
  });

  it("waits for a running job when the worker closes", async () => {
    const id = await queue.enqueue("test.slow", {});
    for (let attempt = 0; attempt < 50 && (await queue.inspect(id))?.state !== "active"; attempt += 1) {
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    const closing = worker.close();
    setTimeout(() => release(), 300);
    await closing;
    expect(ran.some((item) => item.name === "test.slow")).toBe(true);
    expect((await queue.inspect(id))?.state).toBe("completed");
  });
});
