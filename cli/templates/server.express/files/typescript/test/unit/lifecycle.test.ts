import { describe, expect, it } from "vitest";
import { createLifecycle, createShutdown, TimeoutError, withTimeout } from "../../src/platform/lifecycle.js";
import { captureLogger } from "../support/app.js";

function recorder() {
  const events: string[] = [];
  const component = (name: string, options: { failStart?: boolean; hangStop?: boolean } = {}) => ({
    name,
    async start() {
      events.push(`start ${name}`);
      if (options.failStart) throw new Error(`${name} cannot start`);
    },
    async stop() {
      events.push(`stop ${name}`);
      if (options.hangStop) await new Promise(() => undefined);
    },
  });
  return { events, component };
}

describe("createLifecycle", () => {
  it("starts in registration order and stops in reverse, once each", async () => {
    const { logger } = captureLogger();
    const { events, component } = recorder();
    const lifecycle = createLifecycle({ logger, taskTimeoutMs: 1_000 });
    lifecycle.register(component("database"));
    lifecycle.register(component("cache"));
    await Promise.all([lifecycle.start(), lifecycle.start()]);
    await Promise.all([lifecycle.stop(), lifecycle.stop()]);
    expect(events).toEqual(["start database", "start cache", "stop cache", "stop database"]);
  });

  it("stops what started when a later component fails to start", async () => {
    const { logger } = captureLogger();
    const { events, component } = recorder();
    const lifecycle = createLifecycle({ logger, taskTimeoutMs: 1_000 });
    lifecycle.register(component("database"));
    lifecycle.register(component("queue", { failStart: true }));
    lifecycle.register(component("mailer"));
    await expect(lifecycle.start()).rejects.toThrow("queue cannot start");
    expect(events).toEqual(["start database", "start queue", "stop database"]);
  });

  it("gives each stop a timeout, keeps stopping the rest, and reports the failure", async () => {
    const { logger, lines } = captureLogger();
    const { events, component } = recorder();
    const lifecycle = createLifecycle({ logger, taskTimeoutMs: 50 });
    lifecycle.register(component("database"));
    lifecycle.register(component("stuck", { hangStop: true }));
    await lifecycle.start();
    await expect(lifecycle.stop()).rejects.toBeInstanceOf(TimeoutError);
    expect(events).toEqual(["start database", "start stuck", "stop stuck", "stop database"]);
    expect(lines().some((line) => line.msg === "component failed to stop" && line.component === "stuck")).toBe(true);
  });

  it("refuses registration after start and duplicate names", async () => {
    const { logger } = captureLogger();
    const lifecycle = createLifecycle({ logger, taskTimeoutMs: 1_000 });
    lifecycle.register({ name: "database" });
    expect(() => lifecycle.register({ name: "database" })).toThrow("already registered");
    await lifecycle.start();
    expect(() => lifecycle.register({ name: "late" })).toThrow("after the lifecycle has started");
  });
});

describe("createShutdown", () => {
  it("runs every step once, in order, even when a second signal arrives", async () => {
    const { logger, lines } = captureLogger();
    const order: string[] = [];
    const shutdown = createShutdown({
      logger,
      steps: [
        {
          name: "http",
          run: async () => {
            order.push("http");
          },
        },
        {
          name: "platform",
          run: async () => {
            order.push("platform");
          },
        },
      ],
    });
    const [first, second] = await Promise.all([shutdown("SIGTERM"), shutdown("SIGTERM")]);
    expect([first, second]).toEqual([0, 0]);
    expect(order).toEqual(["http", "platform"]);
    const messages = lines().map((line) => line.msg);
    expect(messages.filter((message) => message === "shutdown started")).toHaveLength(1);
    expect(messages).toContain("shutdown already in progress");
  });

  it("continues past a failing step and exits 1", async () => {
    const { logger } = captureLogger();
    const order: string[] = [];
    const shutdown = createShutdown({
      logger,
      steps: [
        {
          name: "http",
          run: async () => {
            throw new Error("close failed");
          },
        },
        {
          name: "platform",
          run: async () => {
            order.push("platform");
          },
        },
      ],
    });
    expect(await shutdown("SIGINT")).toBe(1);
    expect(order).toEqual(["platform"]);
  });
});

describe("withTimeout", () => {
  it("rejects a task that runs too long", async () => {
    await expect(withTimeout(new Promise(() => undefined), 20, "slow task")).rejects.toThrow("slow task did not finish within 20 ms");
    await expect(withTimeout(Promise.resolve(7), 20, "quick task")).resolves.toBe(7);
  });
});
