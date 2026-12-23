import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDatabase, type DatabaseAdapter } from "../../src/platform/database.js";
import { createAdvisoryLocks, LockTimeoutError } from "../../src/platform/locks.js";
import { createLogger } from "../../src/platform/logger.js";
import { buildApp, withServer } from "../support/app.js";
import { connect, integrationConfig } from "./support.js";

let database: DatabaseAdapter;

beforeAll(async () => {
  database = await connect();
});

afterAll(async () => {
  await database?.stop!();
});

describe("readiness against PostgreSQL", () => {
  it("is ready while the database answers", async () => {
    const { app } = buildApp({ checks: [{ name: "database", check: () => database.check() }] });
    await withServer(app, async (url) => {
      const response = await fetch(`${url}/api/v1/health/ready`);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ status: "ready" });
    });
  });

  it("answers 503 {status: unavailable} when the database cannot be reached, while live stays 200", async () => {
    // A real adapter pointed at a port where no database listens: the same failure as a stopped container.
    const unreachable = new URL(process.env.DATABASE_URL!);
    unreachable.hostname = "127.0.0.1";
    unreachable.port = "1";
    const config = integrationConfig({ DATABASE_URL: unreachable.toString(), DATABASE_CONNECT_TIMEOUT_MS: "1000" });
    const down = createDatabase(config.database, createLogger({ level: "silent", service: "test" }));
    const { app } = buildApp({ checks: [{ name: "database", check: () => down.check() }] });
    try {
      await withServer(app, async (url) => {
        const ready = await fetch(`${url}/api/v1/health/ready`);
        expect(ready.status).toBe(503);
        expect(await ready.json()).toEqual({ status: "unavailable" });
        expect((await fetch(`${url}/api/v1/health/live`)).status).toBe(200);
      });
      await expect(down.start!()).rejects.toThrow();
    } finally {
      await down.stop!();
    }
  });

  it("applies the statement timeout to every query", async () => {
    const slow = await connect({ DATABASE_STATEMENT_TIMEOUT_MS: "200" });
    try {
      await expect(slow.client.$queryRaw`SELECT pg_sleep(2)`).rejects.toThrow(/statement timeout|canceling statement/i);
    } finally {
      await slow.stop!();
    }
  });
});

describe("advisory locks", () => {
  it("lets only one holder run at a time", async () => {
    const locks = createAdvisoryLocks(database.client);
    let release: () => void = () => undefined;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    let entered: () => void = () => undefined;
    const holding = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const first = locks.tryWithLock("test:exclusive", async () => {
      entered();
      await held;
      return "first";
    });
    await holding;
    const second = await locks.tryWithLock("test:exclusive", async () => "second");
    expect(second).toEqual({ acquired: false });
    const other = await locks.tryWithLock("test:other-name", async () => "other");
    expect(other).toEqual({ acquired: true, value: "other" });
    await expect(locks.withLock("test:exclusive", async () => "waited", { waitMs: 200 })).rejects.toBeInstanceOf(LockTimeoutError);
    release();
    expect(await first).toEqual({ acquired: true, value: "first" });
    expect(await locks.tryWithLock("test:exclusive", async () => "after")).toEqual({ acquired: true, value: "after" });
    expect(await locks.withLock("test:exclusive", async () => "blocking")).toBe("blocking");
  });
});
