import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DatabaseAdapter } from "../../src/platform/database.js";
import { createAdvisoryLocks } from "../../src/platform/locks.js";
import { createLogger } from "../../src/platform/logger.js";
import { createJobScheduler, listSchedules, type JobScheduler, type ScheduledJob } from "../../src/platform/scheduler.js";
import { connect, integrationConfig } from "./support.js";

if (!process.env.REDIS_URL) {
  throw new Error("The scheduled-jobs integration tests need REDIS_URL, for example: docker run -d -p 6379:6379 redis:8.8.6-alpine");
}

const logger = createLogger({ level: "silent", service: "test" });
const config = integrationConfig({ REDIS_URL: process.env.REDIS_URL!, JOBS_QUEUE: `test-${randomUUID()}` });
type Context = { logger: typeof logger };

let database: DatabaseAdapter;
const running: JobScheduler[] = [];

function start(schedules: Array<ScheduledJob<Context>>): Promise<JobScheduler> {
  const scheduler = createJobScheduler({
    jobs: config.jobs,
    redis: config.redis,
    scheduler: config.scheduler,
    schedules,
    locks: createAdvisoryLocks(database.client),
    context: { logger },
    logger,
  });
  running.push(scheduler);
  return scheduler.start().then(() => scheduler);
}

async function until(condition: () => boolean, ms = 15_000): Promise<void> {
  const deadline = Date.now() + ms;
  while (!condition()) {
    if (Date.now() > deadline) throw new Error("timed out");
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

beforeAll(async () => {
  database = await connect();
});

afterAll(async () => {
  for (const scheduler of running) await scheduler.close();
  await database?.stop!();
});

describe("scheduled jobs (BullMQ repeatable jobs under advisory locks)", () => {
  it("registers its schedules in Redis and runs each on time", async () => {
    let ticks = 0;
    const scheduler = await start([
      {
        name: "test.tick",
        everyMs: 1_000,
        run: async () => {
          ticks += 1;
        },
      },
      { name: "test.nightly", cron: "0 3 * * *", run: async () => undefined },
    ]);
    await until(() => ticks >= 2);
    const registered = await listSchedules(config.jobs, config.redis, logger);
    expect(registered).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ name: "test.tick", everyMs: 1_000 }),
        expect.objectContaining({ name: "test.nightly", cron: "0 3 * * *" }),
      ]),
    );
    await scheduler.close();
  });

  it("removes a schedule that is no longer listed", async () => {
    const scheduler = await start([{ name: "test.tick", everyMs: 60_000, run: async () => undefined }]);
    const names = (await listSchedules(config.jobs, config.redis, logger)).map((schedule) => schedule.name);
    expect(names).toEqual(["test.tick"]);
    await scheduler.close();
  });

  it("never overlaps two runs of a schedule, across replicas", async () => {
    let active = 0;
    let most = 0;
    let finished = 0;
    const slow: ScheduledJob<Context> = {
      name: "test.slow",
      everyMs: 1_000,
      run: async () => {
        active += 1;
        most = Math.max(most, active);
        await new Promise((resolve) => setTimeout(resolve, 2_500));
        active -= 1;
        finished += 1;
      },
    };
    const first = await start([slow]);
    const second = await start([slow]);
    await until(() => finished >= 2, 20_000);
    expect(most).toBe(1);
    await first.close();
    await second.close();
  });
});
