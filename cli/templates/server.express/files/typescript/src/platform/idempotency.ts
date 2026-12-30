import type { Database } from "./database.js";
import type { LifecycleComponent } from "./lifecycle.js";
import type { Logger } from "./logger.js";

/** A response kept so a retried request gets the same answer. */
export interface StoredResponse {
  status: number;
  body: string;
  contentType: string | null;
}

export interface IdempotencyRecordKey {
  /** Whose key it is: the authenticated principal, the credentials, or "anonymous". Keys never collide across scopes. */
  scope: string;
  /** The client's Idempotency-Key header. */
  key: string;
}

export interface BeginInput extends IdempotencyRecordKey {
  /** SHA-256 of the method, path and body: a key reused for a different request is refused. */
  fingerprint: string;
  /** How long a finished response is kept for replay. */
  ttlSeconds: number;
  /** How long an unfinished request holds the key before a retry may take it over. */
  lockSeconds: number;
}

export type BeginResult =
  { kind: "started" } | { kind: "replay"; response: StoredResponse } | { kind: "mismatch" } | { kind: "in_progress" };

export interface IdempotencyStore {
  /** Claims the key for this request, or reports what an earlier request with the same key did. */
  begin(input: BeginInput): Promise<BeginResult>;
  /** Stores the response of a request that `begin` started. */
  complete(input: IdempotencyRecordKey & { fingerprint: string; response: StoredResponse }): Promise<void>;
  /** Frees a started key without a response (the request failed with a 5xx), so a retry runs again. */
  release(input: IdempotencyRecordKey & { fingerprint: string }): Promise<void>;
  /** Deletes expired records; returns how many. */
  purgeExpired(): Promise<number>;
}

interface StoredRow {
  fingerprint: string;
  status: string;
  response_status: number | null;
  response_body: string | null;
  response_content_type: string | null;
}

/**
 * The idempotency store, backed by the idempotency_keys table
 * (prisma/migrations). Claiming a key is a single INSERT … ON CONFLICT, so two
 * concurrent requests with the same key cannot both run: the second sees
 * "in_progress" until the first completes, then replays its response.
 */
export function createIdempotencyStore(db: Database): IdempotencyStore {
  return {
    async begin(input) {
      // Retried when a conflicting row disappears between the two statements (it expired and was purged).
      for (let attempt = 0; attempt < 3; attempt += 1) {
        const claimed = await db.$queryRaw<Array<{ claimed: number }>>`
          INSERT INTO idempotency_keys (scope, key, fingerprint, status, created_at, locked_until, expires_at)
          VALUES (
            ${input.scope}, ${input.key}, ${input.fingerprint}, 'in_progress', now(),
            now() + ${input.lockSeconds}::integer * interval '1 second',
            now() + ${input.ttlSeconds}::integer * interval '1 second'
          )
          ON CONFLICT (scope, key) DO UPDATE SET
            fingerprint = EXCLUDED.fingerprint,
            status = 'in_progress',
            response_status = NULL,
            response_body = NULL,
            response_content_type = NULL,
            created_at = EXCLUDED.created_at,
            locked_until = EXCLUDED.locked_until,
            expires_at = EXCLUDED.expires_at
          WHERE idempotency_keys.expires_at <= now()
             OR (idempotency_keys.status = 'in_progress'
                 AND idempotency_keys.locked_until <= now()
                 AND idempotency_keys.fingerprint = EXCLUDED.fingerprint)
          RETURNING 1 AS claimed`;
        if (claimed.length > 0) return { kind: "started" };

        const [row] = await db.$queryRaw<StoredRow[]>`
          SELECT fingerprint, status, response_status, response_body, response_content_type
          FROM idempotency_keys
          WHERE scope = ${input.scope} AND key = ${input.key} AND expires_at > now()`;
        if (!row) continue;
        if (row.fingerprint !== input.fingerprint) return { kind: "mismatch" };
        if (row.status !== "completed" || row.response_status === null) return { kind: "in_progress" };
        return {
          kind: "replay",
          response: { status: row.response_status, body: row.response_body ?? "", contentType: row.response_content_type },
        };
      }
      return { kind: "in_progress" };
    },

    async complete({ scope, key, fingerprint, response }) {
      await db.$executeRaw`
        UPDATE idempotency_keys
        SET status = 'completed', response_status = ${response.status}, response_body = ${response.body},
            response_content_type = ${response.contentType}, locked_until = NULL
        WHERE scope = ${scope} AND key = ${key} AND fingerprint = ${fingerprint} AND status = 'in_progress'`;
    },

    async release({ scope, key, fingerprint }) {
      await db.$executeRaw`
        DELETE FROM idempotency_keys
        WHERE scope = ${scope} AND key = ${key} AND fingerprint = ${fingerprint} AND status = 'in_progress'`;
    },

    async purgeExpired() {
      return db.$executeRaw`DELETE FROM idempotency_keys WHERE expires_at <= now()`;
    },
  };
}

/**
 * Deletes expired idempotency records every `intervalMs` while the API runs.
 * Purging is idempotent, so every instance may run it.
 */
export function createIdempotencyPurger(store: IdempotencyStore, logger: Logger, intervalMs = 15 * 60_000): LifecycleComponent {
  let timer: NodeJS.Timeout | undefined;
  return {
    name: "idempotency-purger",
    async start() {
      timer = setInterval(() => {
        store
          .purgeExpired()
          .then((count) => {
            if (count > 0) logger.info({ count }, "expired idempotency keys deleted");
          })
          .catch((error: unknown) => logger.warn({ err: error }, "could not delete expired idempotency keys"));
      }, intervalMs);
      timer.unref();
    },
    async stop() {
      clearInterval(timer);
    },
  };
}
