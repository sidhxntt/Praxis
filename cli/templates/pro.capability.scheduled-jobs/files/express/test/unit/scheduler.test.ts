import { describe, expect, it } from "vitest";
import { SCHEDULES } from "../../src/jobs/scheduler.js";
import type { Locks } from "../../src/platform/locks.js";
import { createLogger } from "../../src/platform/logger.js";
import { checkSchedules, runScheduled, schedulesQueue, type ScheduledJob } from "../../src/platform/scheduler.js";
import { testConfig } from "../support/app.js";

const logger = createLogger({ level: "silent", service: "test" });
const run = async () => undefined;

/** Advisory locks that are held (acquired: false) or free, recording the names asked for. */
function fakeLocks(held: boolean): Locks & { names: string[]; timeouts: Array<number | undefined> } {
  const names: string[] = [];
  const timeouts: Array<number | undefined> = [];
  return {
    names,
    timeouts,
    async tryWithLock(name, work, options) {
      names.push(name);
      timeouts.push(options?.timeoutMs);
      if (held) return { acquired: false };
      return { acquired: true, value: await work({} as never) };
    },
    async withLock(_name, work) {
      return work({} as never);
    },
  };
}

describe("the schedules", () => {
  it("list the example every five minutes, and pass their own checks", () => {
    expect(SCHEDULES.find((schedule) => schedule.name === "example.tick")).toMatchObject({ everyMs: 300_000 });
    expect(() => checkSchedules(SCHEDULES as ReadonlyArray<ScheduledJob<never>>)).not.toThrow();
  });

  it("refuse duplicates, bad cron expressions and intervals under a second, naming the schedule", () => {
    const check = (schedules: Array<ScheduledJob<never>>) => () => checkSchedules(schedules);
    expect(
      check([
        { name: "a.b", cron: "0 3 * * *", run },
        { name: "a.b", everyMs: 60_000, run },
      ]),
    ).toThrow('schedule "a.b" is listed twice');
    expect(check([{ name: "a.b", cron: "every day", run }])).toThrow('"every day" is not a five-field cron expression');
    expect(check([{ name: "a.b", everyMs: 10, run }])).toThrow("at least 1000");
    expect(check([{ name: "a b", everyMs: 60_000, run }])).toThrow("a name uses letters");
  });

  it("run on their own queue, beside the jobs queue", () => {
    expect(schedulesQueue(testConfig().jobs)).toBe("jobs-schedules");
    expect(testConfig().scheduler.lockTimeoutMs).toBe(300_000);
    expect(() => testConfig({ SCHEDULER_LOCK_TIMEOUT_MS: "0" })).toThrow("SCHEDULER_LOCK_TIMEOUT_MS");
  });
});

describe("a scheduled run", () => {
  it("runs the task while holding the schedule's advisory lock", async () => {
    const ran: string[] = [];
    const locks = fakeLocks(false);
    const schedule: ScheduledJob<{ logger: typeof logger }> = {
      name: "orders.closeStale",
      cron: "0 3 * * *",
      run: async () => {
        ran.push("ran");
      },
    };
    expect(await runScheduled(schedule, locks, { logger }, 60_000)).toBe(true);
    expect(ran).toEqual(["ran"]);
    expect(locks.names).toEqual(["schedule:orders.closeStale"]);
    expect(locks.timeouts).toEqual([60_000]);
  });

  it("is skipped while the previous run still holds the lock", async () => {
    const ran: string[] = [];
    const schedule: ScheduledJob<{ logger: typeof logger }> = {
      name: "orders.closeStale",
      everyMs: 60_000,
      run: async () => {
        ran.push("ran");
      },
    };
    expect(await runScheduled(schedule, fakeLocks(true), { logger }, 60_000)).toBe(false);
    expect(ran).toEqual([]);
  });
});
