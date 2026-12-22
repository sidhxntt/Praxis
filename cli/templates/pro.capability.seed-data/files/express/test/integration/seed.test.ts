import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seed } from "../../prisma/seed.js";
import { loadSeedConfig } from "../../src/config/index.js";
import type { DatabaseAdapter } from "../../src/platform/database.js";
import { createLogger } from "../../src/platform/logger.js";
import { connect } from "./support.js";

const logger = createLogger({ level: "silent", service: "test" });
let database: DatabaseAdapter;

const seedConfig = (env: Record<string, string> = {}) =>
  loadSeedConfig({ NODE_ENV: "test", DATABASE_URL: process.env.DATABASE_URL, ...env }).seed;

async function seedRows(): Promise<Array<{ value: string; updatedAt: Date }>> {
  return database.client.serviceMetadata.findMany({ where: { key: "seed" }, select: { value: true, updatedAt: true } });
}

beforeAll(async () => {
  database = await connect();
});

afterAll(async () => {
  await database?.stop!();
});

describe("the seed (prisma/seed.ts)", () => {
  it("writes its rows, and a second run changes nothing", async () => {
    const value = `test-${randomUUID()}`;
    await seed(database.client, seedConfig({ SEED_METADATA_VALUE: value }), logger);
    const first = await seedRows();
    expect(first.map((row) => row.value)).toEqual([value]);
    await seed(database.client, seedConfig({ SEED_METADATA_VALUE: value }), logger);
    const second = await seedRows();
    expect(second).toEqual(first);
  });

  it("updates a row whose seeded value changed, without adding one", async () => {
    await seed(database.client, seedConfig({ SEED_METADATA_VALUE: "before" }), logger);
    await seed(database.client, seedConfig({ SEED_METADATA_VALUE: "after" }), logger);
    expect((await seedRows()).map((row) => row.value)).toEqual(["after"]);
  });
});
