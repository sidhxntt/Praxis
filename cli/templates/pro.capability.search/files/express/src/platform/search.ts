import { Client, errors, type estypes } from "@elastic/elasticsearch";
import type { AppConfig } from "../config/index.js";
import type { LifecycleComponent } from "./lifecycle.js";
import type { Logger } from "./logger.js";

/**
 * Search (the search capability): one Elasticsearch client for the process,
 * started and stopped by the lifecycle and checked by /api/v1/health/ready.
 * Startup fails when the cluster cannot be reached.
 *
 * Modules that index or query receive `search` from the composition root and
 * keep their index names and mappings next to their own code (a module's
 * repository or jobs); nothing else creates a client.
 */

export interface SearchHit<T> {
  id: string;
  score: number | null;
  source: T;
}

export interface SearchAdapter extends LifecycleComponent {
  readonly client: Client;
  /** Resolves when the cluster answers; the readiness probe calls it. */
  check(): Promise<void>;
  /**
   * Indexes (creates or replaces) a document. `refresh: true` makes it
   * searchable before this resolves, for tests and read-your-writes flows; it
   * costs a refresh per call, so leave it off for bulk work.
   */
  index<T extends object>(index: string, id: string, document: T, options?: { refresh?: boolean }): Promise<void>;
  /** Runs a query (Elasticsearch's Query DSL) and returns the hits in score order. */
  search<T>(index: string, query: estypes.QueryDslQueryContainer, options?: { size?: number }): Promise<Array<SearchHit<T>>>;
  /** Deleting a document that does not exist succeeds. */
  remove(index: string, id: string, options?: { refresh?: boolean }): Promise<void>;
}

export function createSearchClient(config: AppConfig["search"]): Client {
  return new Client({
    node: config.url,
    auth: config.apiKey ? { apiKey: config.apiKey } : config.basicAuth,
    requestTimeout: config.requestTimeoutMs,
    maxRetries: 2,
  });
}

export function createSearch(config: AppConfig["search"], logger: Logger): SearchAdapter {
  const client = createSearchClient(config);

  async function check(): Promise<void> {
    try {
      await client.ping();
    } catch (error) {
      throw new Error(`Elasticsearch at ${config.url} is not reachable: ${describe(error)}`, { cause: error });
    }
  }

  return {
    name: "search",
    client,
    check,
    async start() {
      await check();
      const info = await client.info();
      logger.info({ url: config.url, version: info.version.number }, "search connected");
    },
    async stop() {
      await client.close();
    },
    async index(index, id, document, options = {}) {
      await client.index({ index, id, document, refresh: options.refresh ? "wait_for" : false });
    },
    async search<T>(index: string, query: estypes.QueryDslQueryContainer, options: { size?: number } = {}) {
      const result = await client.search<T>({ index, query, size: options.size ?? 10 });
      return result.hits.hits.map((hit) => ({ id: hit._id!, score: hit._score ?? null, source: hit._source as T }));
    },
    async remove(index, id, options = {}) {
      try {
        await client.delete({ index, id, refresh: options.refresh ? "wait_for" : false });
      } catch (error) {
        if (error instanceof errors.ResponseError && error.statusCode === 404) return;
        throw error;
      }
    },
  };
}

/** The error's class and status, without the request body, for logs and startup failures. */
function describe(error: unknown): string {
  if (error instanceof errors.ResponseError) return `${error.name} (HTTP ${error.statusCode ?? "?"})`;
  return error instanceof Error ? `${error.name}: ${error.message}` : String(error);
}
