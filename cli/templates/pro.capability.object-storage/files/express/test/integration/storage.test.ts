import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createStorage, type StorageAdapter } from "../../src/platform/storage.js";
import { createLogger } from "../../src/platform/logger.js";
import { integrationConfig } from "./support.js";

// Like DATABASE_URL, a missing object store fails the run instead of skipping it.
const variables = ["S3_ENDPOINT", "S3_BUCKET", "S3_ACCESS_KEY", "S3_SECRET_KEY"] as const;
const missing = variables.filter((name) => !process.env[name]);
if (missing.length > 0) {
  throw new Error(
    `The object-storage integration tests need ${missing.join(", ")}: start the gateway with docker compose up -d object-storage and use the S3_* values from docker-compose.yml.`,
  );
}

let storage: StorageAdapter;
const prefix = `test/${randomUUID()}`;

beforeAll(async () => {
  const env = Object.fromEntries(variables.map((name) => [name, process.env[name]!]));
  storage = createStorage(
    integrationConfig({ ...env, S3_REGION: process.env.S3_REGION ?? "us-east-1" }).storage,
    createLogger({ level: "silent", service: "test" }),
  );
  await storage.start!();
});

afterAll(async () => {
  await storage?.stop!();
});

describe("S3-compatible object storage", () => {
  it("answers the readiness check for its bucket", async () => {
    await expect(storage.check()).resolves.toBeUndefined();
  });

  it("puts, gets and deletes an object", async () => {
    const key = `${prefix}/hello.txt`;
    await storage.put(key, "hello from the integration test", { contentType: "text/plain" });
    expect(Buffer.from((await storage.get(key))!).toString("utf8")).toBe("hello from the integration test");
    await storage.delete(key);
    expect(await storage.get(key)).toBeUndefined();
  });

  it("serves an object through a presigned GET URL and accepts one through a presigned PUT URL", async () => {
    const key = `${prefix}/presigned.bin`;
    const upload = await fetch(await storage.presignPut(key, { contentType: "application/octet-stream" }), {
      method: "PUT",
      headers: { "Content-Type": "application/octet-stream" },
      body: new Uint8Array([1, 2, 3, 4]),
    });
    expect(upload.status).toBe(200);
    const download = await fetch(await storage.presignGet(key));
    expect(download.status).toBe(200);
    expect([...new Uint8Array(await download.arrayBuffer())]).toEqual([1, 2, 3, 4]);
    // A presigned URL is bound to its signature: changing the key invalidates it.
    const tampered = (await storage.presignGet(key)).replace("presigned.bin", "other.bin");
    expect((await fetch(tampered)).status).toBe(403);
    await storage.delete(key);
  });

  it("refuses a bucket that does not exist", async () => {
    const env = Object.fromEntries(variables.map((name) => [name, process.env[name]!]));
    const other = createStorage(
      integrationConfig({ ...env, S3_BUCKET: `missing-${randomUUID().slice(0, 8)}` }).storage,
      createLogger({ level: "silent", service: "test" }),
    );
    await expect(other.start!()).rejects.toThrow(/is not usable/);
    await other.stop!();
  });
});
