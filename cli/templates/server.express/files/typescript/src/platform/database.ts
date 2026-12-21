import { PrismaPg } from "@prisma/adapter-pg";
import type { AppConfig } from "../config/index.js";
import { PrismaClient } from "../generated/prisma/client.js";
import type { LifecycleComponent } from "./lifecycle.js";
import type { Logger } from "./logger.js";

/** The Prisma client module repositories receive. Generated from prisma/schema.prisma. */
export type Database = PrismaClient;

export interface DatabaseAdapter extends LifecycleComponent {
  readonly client: Database;
  /** Resolves when the database answers a trivial query; the readiness probe calls it. */
  check(): Promise<void>;
}

/**
 * PostgreSQL through Prisma's `pg` driver adapter: a pooled connection
 * (DATABASE_POOL_MAX), a statement timeout on every query
 * (DATABASE_STATEMENT_TIMEOUT_MS) and a connect timeout. `start` fails fast
 * when the database cannot be reached; `stop` closes the pool. Migrations are
 * never applied here: they run as their own command (`migrate`).
 */
export function createDatabase(config: AppConfig["database"], logger: Logger): DatabaseAdapter {
  const adapter = new PrismaPg({
    connectionString: config.url,
    max: config.poolMax,
    connectionTimeoutMillis: config.connectTimeoutMs,
    idleTimeoutMillis: 30_000,
    statement_timeout: config.statementTimeoutMs,
  });
  const client = new PrismaClient({ adapter });

  async function check(): Promise<void> {
    await client.$queryRaw`SELECT 1`;
  }

  return {
    name: "database",
    client,
    check,
    async start() {
      await client.$connect();
      await check();
      logger.info({ host: describeHost(config.url), poolMax: config.poolMax }, "database connected");
    },
    async stop() {
      await client.$disconnect();
    },
  };
}

/** host:port/database from a connection string, without credentials, for logs. */
function describeHost(url: string): string {
  try {
    const parsed = new URL(url);
    return `${parsed.host}${parsed.pathname}`;
  } catch {
    return "unparseable DATABASE_URL";
  }
}
