import { describe, expect, it } from "vitest";
import { createSearch } from "../../src/platform/search.js";
import { createLogger } from "../../src/platform/logger.js";
import { testConfig } from "../support/app.js";

describe("search configuration", () => {
  it("reads the node, keeping credentials out of the URL", () => {
    expect(testConfig({ ELASTICSEARCH_URL: "http://localhost:9200/" }).search).toEqual({
      url: "http://localhost:9200",
      basicAuth: undefined,
      apiKey: undefined,
      requestTimeoutMs: 5000,
    });
    expect(testConfig({ ELASTICSEARCH_URL: "https://elastic:p%40ss@search.example.com:9243" }).search).toMatchObject({
      url: "https://search.example.com:9243",
      basicAuth: { username: "elastic", password: "p@ss" },
    });
  });

  it("refuses a missing or malformed URL and two kinds of credentials at once", () => {
    expect(() => testConfig({ ELASTICSEARCH_URL: "" })).toThrow(/ELASTICSEARCH_URL is required/);
    expect(() => testConfig({ ELASTICSEARCH_URL: "localhost:9200" })).toThrow(/ELASTICSEARCH_URL must be an http\(s\) URL/);
    expect(() => testConfig({ ELASTICSEARCH_URL: "https://elastic:secret@search.example.com", ELASTICSEARCH_API_KEY: "a2V5" })).toThrow(
      /ELASTICSEARCH_API_KEY and credentials in ELASTICSEARCH_URL are both set/,
    );
  });

  it("refuses credentials over plain HTTP in production", () => {
    expect(() =>
      testConfig({
        NODE_ENV: "production",
        ELASTICSEARCH_URL: "http://search.internal:9200",
        ELASTICSEARCH_API_KEY: "test-only-elasticsearch-key",
      }),
    ).toThrow(/ELASTICSEARCH_URL must use https in production when Elasticsearch credentials are set/);
    expect(testConfig({ NODE_ENV: "production", ELASTICSEARCH_URL: "http://elasticsearch:9200" }).search.url).toBe(
      "http://elasticsearch:9200",
    );
  });
});

describe("search adapter", () => {
  it("fails startup naming the node when Elasticsearch cannot be reached", async () => {
    const search = createSearch(
      testConfig({ ELASTICSEARCH_URL: "http://127.0.0.1:1", ELASTICSEARCH_REQUEST_TIMEOUT_MS: "500" }).search,
      createLogger({ level: "silent", service: "test" }),
    );
    await expect(search.start!()).rejects.toThrow(/Elasticsearch at http:\/\/127\.0\.0\.1:1 is not reachable/);
    await search.stop!();
  }, 30_000); // The client retries twice with a backoff before it gives up.
});
