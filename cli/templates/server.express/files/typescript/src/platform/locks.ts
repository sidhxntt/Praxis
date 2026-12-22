import type { Database } from "./database.js";

/** The transaction client Prisma hands to an interactive transaction. */
export type LockTransaction = Parameters<Parameters<Database["$transaction"]>[0]>[0];

export interface LockOptions {
  /** Longest the work may hold the lock (and its transaction) before Prisma rolls it back. */
  timeoutMs?: number;
}

export interface BlockingLockOptions extends LockOptions {
  /** Longest to wait for another holder to release the lock. */
  waitMs?: number;
}

export type TryLockResult<T> = { acquired: true; value: T } | { acquired: false };

export interface Locks {
  /**
   * Runs `work` while holding the named lock, or returns `{ acquired: false }`
   * at once when another process holds it. Use it for jobs that only one
   * instance should run.
   */
  tryWithLock<T>(name: string, work: (tx: LockTransaction) => Promise<T>, options?: LockOptions): Promise<TryLockResult<T>>;
  /** Waits up to `waitMs` for the named lock, then runs `work` holding it; throws LockTimeoutError otherwise. */
  withLock<T>(name: string, work: (tx: LockTransaction) => Promise<T>, options?: BlockingLockOptions): Promise<T>;
}

export class LockTimeoutError extends Error {
  constructor(
    readonly lockName: string,
    waitMs: number,
  ) {
    super(`could not acquire lock "${lockName}" within ${waitMs} ms`);
    this.name = "LockTimeoutError";
  }
}

const DEFAULT_TIMEOUT_MS = 60_000;
const DEFAULT_WAIT_MS = 5_000;

/**
 * PostgreSQL advisory locks, scoped to a transaction: the lock is taken with
 * pg_(try_)advisory_xact_lock inside an interactive transaction and released
 * when that transaction ends, so a crashed holder never leaves it behind.
 * `work` receives the transaction client; queries made through it run inside
 * the locked section. Names are hashed to the 64-bit lock key with
 * hashtextextended, so pick distinctive names (`jobs:send-digest`).
 */
export function createAdvisoryLocks(db: Database): Locks {
  return {
    async tryWithLock(name, work, options = {}) {
      return db.$transaction(
        async (tx) => {
          const [row] = await tx.$queryRaw<Array<{ locked: boolean }>>`
          SELECT pg_try_advisory_xact_lock(hashtextextended(${name}, 0)) AS locked`;
          if (!row?.locked) return { acquired: false } as const;
          return { acquired: true, value: await work(tx) } as const;
        },
        { timeout: options.timeoutMs ?? DEFAULT_TIMEOUT_MS },
      );
    },

    async withLock(name, work, options = {}) {
      const waitMs = options.waitMs ?? DEFAULT_WAIT_MS;
      try {
        return await db.$transaction(
          async (tx) => {
            // lock_timeout bounds the wait; set_config(..., true) scopes it to this transaction.
            await tx.$executeRaw`SELECT set_config('lock_timeout', ${`${waitMs}ms`}, true)`;
            // $executeRaw: the function returns void, which $queryRaw cannot deserialise.
            await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${name}, 0))`;
            return work(tx);
          },
          { timeout: (options.timeoutMs ?? DEFAULT_TIMEOUT_MS) + waitMs, maxWait: waitMs },
        );
      } catch (error) {
        if (isLockTimeout(error)) throw new LockTimeoutError(name, waitMs);
        throw error;
      }
    },
  };
}

/** PostgreSQL's lock_not_available (55P03), however the driver adapter wraps it. */
function isLockTimeout(error: unknown): boolean {
  const text = error instanceof Error ? `${error.message} ${JSON.stringify(error)}` : String(error);
  return text.includes("55P03") || /lock timeout/i.test(text);
}
