import { existsSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { ConfigError, loadSeedConfig, type SeedConfig } from "../src/config/index.js";
import { createDatabase, type Database } from "../src/platform/database.js";
import { createLogger, type Logger } from "../src/platform/logger.js";
// @praxis:imports

/**
 * The seed data (the seed-data capability): `npm run seed` on a machine with
 * the source, `node dist/seed/prisma/seed.js` in the image (the Compose `seed`
 * service and the Kubernetes `seed` Job). Run it after the migrations.
 *
 * It is idempotent: every write inserts what is missing and changes only what
 * differs, so running it again changes nothing. It reads DATABASE_URL and the
 * SEED_* variables only (loadSeedConfig), never the API's other settings.
 */

export const SERVICE_NAME = "{{projectName}}-seed";

/** Writes the seed rows. Each write must be safe to repeat. */
export async function seed(db: Database, config: SeedConfig["seed"], logger: Logger): Promise<void> {
  // service_metadata ("seed" = SEED_METADATA_VALUE): inserted once, updated only when the value changes.
  const created = await db.serviceMetadata.createMany({ data: [{ key: "seed", value: config.metadataValue }], skipDuplicates: true });
  const updated =
    created.count > 0
      ? { count: 0 }
      : await db.serviceMetadata.updateMany({
          where: { key: "seed", value: { not: config.metadataValue } },
          data: { value: config.metadataValue },
        });
  logger.info({ key: "seed", created: created.count > 0, updated: updated.count > 0 }, "service metadata seeded");
  // @praxis:seed
}

export async function main(): Promise<void> {
  // A local .env is read when present; variables already set (CI, Compose) win.
  if (existsSync(".env")) process.loadEnvFile(".env");
  const config = loadSeedConfig(process.env);
  const logger = createLogger({ level: config.log.level, service: SERVICE_NAME });
  const database = createDatabase(config.database, logger);
  await database.start!();
  try {
    await seed(database.client, config.seed, logger);
    logger.info("seed finished");
  } finally {
    await database.stop!();
  }
}

function isEntryPoint(): boolean {
  try {
    return process.argv[1] !== undefined && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (isEntryPoint()) {
  main().catch((error: unknown) => {
    console.error(error instanceof ConfigError ? error.message : error);
    process.exit(1);
  });
}
