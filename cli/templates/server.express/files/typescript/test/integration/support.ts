import { loadConfig, type AppConfig } from "../../src/config/index.js";
import { createDatabase, type DatabaseAdapter } from "../../src/platform/database.js";
import { createLogger } from "../../src/platform/logger.js";
import { REQUIRED_TEST_ENV } from "../support/env.js";

/** The configuration integration tests share: the real DATABASE_URL, quiet logs. */
export function integrationConfig(overrides: Record<string, string> = {}): AppConfig {
  return loadConfig({ ...REQUIRED_TEST_ENV, NODE_ENV: "test", LOG_LEVEL: "silent", DATABASE_URL: process.env.DATABASE_URL, ...overrides });
}

/** A started database adapter; stop it in afterAll. */
export async function connect(overrides: Record<string, string> = {}): Promise<DatabaseAdapter> {
  const config = integrationConfig(overrides);
  const database = createDatabase(config.database, createLogger({ level: "silent", service: "test" }));
  await database.start!();
  const [table] = await database.client.$queryRaw<
    Array<{ name: string | null }>
  >`SELECT to_regclass('public.idempotency_keys')::text AS name`;
  if (!table?.name) {
    await database.stop!();
    throw new Error("The idempotency_keys table is missing: run the migrate script against DATABASE_URL first.");
  }
  return database;
}
