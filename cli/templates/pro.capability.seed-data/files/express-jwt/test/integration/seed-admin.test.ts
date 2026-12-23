import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seed } from "../../prisma/seed.js";
import { loadSeedConfig } from "../../src/config/index.js";
import type { DatabaseAdapter } from "../../src/platform/database.js";
import { createLogger } from "../../src/platform/logger.js";
import { connect } from "./support.js";

const logger = createLogger({ level: "silent", service: "test" });
let database: DatabaseAdapter;
const email = `Seed.Admin.${randomUUID()}@Example.com`;

beforeAll(async () => {
  database = await connect();
});

afterAll(async () => {
  await database?.client.user.deleteMany({ where: { email: email.toLowerCase() } });
  await database?.stop!();
});

describe("the seed's admin account (JWT auth)", () => {
  it("creates the account once, with a bcrypt hash, and never resets it", async () => {
    const config = (password: string) =>
      loadSeedConfig({
        NODE_ENV: "test",
        DATABASE_URL: process.env.DATABASE_URL,
        SEED_ADMIN_EMAIL: email,
        SEED_ADMIN_PASSWORD: password,
      }).seed;
    await seed(database.client, config("first-admin-password"), logger);
    await seed(database.client, config("second-admin-password"), logger);
    const users = await database.client.user.findMany({ where: { email: email.toLowerCase() } });
    expect(users).toHaveLength(1);
    expect(await bcrypt.compare("first-admin-password", users[0]!.passwordHash)).toBe(true);
  });

  it("creates no account when SEED_ADMIN_EMAIL is not set", async () => {
    const before = await database.client.user.count();
    await seed(database.client, loadSeedConfig({ NODE_ENV: "test", DATABASE_URL: process.env.DATABASE_URL }).seed, logger);
    expect(await database.client.user.count()).toBe(before);
  });
});
