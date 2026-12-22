import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSearch, type SearchAdapter } from "../../src/platform/search.js";
import { createLogger } from "../../src/platform/logger.js";
import { integrationConfig } from "./support.js";

// Like DATABASE_URL, a missing Elasticsearch fails the run instead of skipping it.
if (!process.env.ELASTICSEARCH_URL) {
  throw new Error(
    "The search integration tests need ELASTICSEARCH_URL, for example: docker compose up -d --wait elasticsearch, then ELASTICSEARCH_URL=http://localhost:9200",
  );
}

let search: SearchAdapter;
const index = `test-${randomUUID()}`;

beforeAll(async () => {
  search = createSearch(
    integrationConfig({ ELASTICSEARCH_URL: process.env.ELASTICSEARCH_URL! }).search,
    createLogger({ level: "silent", service: "test" }),
  );
  await search.start!();
});

afterAll(async () => {
  await search?.client.indices.delete({ index, ignore_unavailable: true }).catch(() => undefined);
  await search?.stop!();
});

describe("Elasticsearch search adapter", () => {
  it("answers the readiness check", async () => {
    await expect(search.check()).resolves.toBeUndefined();
  });

  it("indexes documents and finds them by a full-text query, best match first", async () => {
    await search.index(index, "a", { title: "Production-ready Express services" }, { refresh: true });
    await search.index(index, "b", { title: "Gardening for beginners" }, { refresh: true });
    const hits = await search.search<{ title: string }>(index, { match: { title: "express production" } });
    expect(hits.map((hit) => hit.id)).toEqual(["a"]);
    expect(hits[0]!.source.title).toBe("Production-ready Express services");
  });

  it("removes a document, and removing a missing one succeeds", async () => {
    await search.remove(index, "a", { refresh: true });
    await search.remove(index, "never-indexed");
    expect(await search.search(index, { match: { title: "express" } })).toEqual([]);
  });
});
