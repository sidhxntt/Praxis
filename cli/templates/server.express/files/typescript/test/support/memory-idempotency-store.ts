import type { BeginResult, IdempotencyStore, StoredResponse } from "../../src/platform/idempotency.js";

interface Entry {
  fingerprint: string;
  response?: StoredResponse;
}

/** The PostgreSQL store's behaviour in memory, for tests that run without a database. */
export function createMemoryIdempotencyStore(): IdempotencyStore & { size(): number } {
  const entries = new Map<string, Entry>();
  const id = (scope: string, key: string) => `${scope}\0${key}`;
  return {
    async begin({ scope, key, fingerprint }): Promise<BeginResult> {
      const existing = entries.get(id(scope, key));
      if (!existing) {
        entries.set(id(scope, key), { fingerprint });
        return { kind: "started" };
      }
      if (existing.fingerprint !== fingerprint) return { kind: "mismatch" };
      if (!existing.response) return { kind: "in_progress" };
      return { kind: "replay", response: existing.response };
    },
    async complete({ scope, key, fingerprint, response }) {
      const existing = entries.get(id(scope, key));
      if (existing?.fingerprint === fingerprint) existing.response = response;
    },
    async release({ scope, key, fingerprint }) {
      const existing = entries.get(id(scope, key));
      if (existing?.fingerprint === fingerprint && !existing.response) entries.delete(id(scope, key));
    },
    async purgeExpired() {
      return 0;
    },
    size() {
      return entries.size;
    },
  };
}
