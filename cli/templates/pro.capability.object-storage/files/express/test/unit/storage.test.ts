import { describe, expect, it } from "vitest";
import { ConfigError } from "../../src/config/index.js";
import { assertObjectKey, createStorage } from "../../src/platform/storage.js";
import { createLogger } from "../../src/platform/logger.js";
import { testConfig } from "../support/app.js";

const logger = createLogger({ level: "silent", service: "test" });
const local = { S3_ENDPOINT: "http://127.0.0.1:7070/", S3_ACCESS_KEY: "praxis", S3_SECRET_KEY: "test-only-object-storage-secret-key" };

describe("object storage configuration", () => {
  it("reads an S3-compatible endpoint with path-style addressing and static credentials", () => {
    const { storage } = testConfig(local);
    expect(storage).toMatchObject({
      endpoint: "http://127.0.0.1:7070",
      region: "us-east-1",
      bucket: "praxis",
      forcePathStyle: true,
      credentials: { accessKeyId: "praxis", secretAccessKey: "test-only-object-storage-secret-key" },
      presignTtlSeconds: 900,
    });
  });

  it("uses AWS's endpoint and default credential chain when neither is set", () => {
    const { storage } = testConfig({ S3_REGION: "eu-west-1" });
    expect(storage).toMatchObject({ endpoint: undefined, forcePathStyle: false, credentials: undefined, region: "eu-west-1" });
  });

  it("refuses half a credential pair, an invalid bucket and an invalid endpoint", () => {
    expect(() => testConfig({ S3_ACCESS_KEY: "praxis" })).toThrow(
      new ConfigError("S3_SECRET_KEY", "is required when S3_ACCESS_KEY is set"),
    );
    expect(() => testConfig({ S3_SECRET_KEY: "x".repeat(40) })).toThrow(/S3_ACCESS_KEY is required when S3_SECRET_KEY is set/);
    expect(() => testConfig({ S3_BUCKET: "Not_A_Bucket" })).toThrow(/S3_BUCKET/);
    expect(() => testConfig({ S3_BUCKET: "" })).toThrow(/S3_BUCKET is required/);
    expect(() => testConfig({ S3_ENDPOINT: "localhost:7070" })).toThrow(/S3_ENDPOINT/);
    expect(() => testConfig({ S3_PRESIGN_TTL_SECONDS: "604801" })).toThrow(/S3_PRESIGN_TTL_SECONDS/);
  });

  it("refuses a short secret key in production", () => {
    const production = { ...local, NODE_ENV: "production", S3_SECRET_KEY: "too-short" };
    expect(() => testConfig(production)).toThrow(/S3_SECRET_KEY must be at least 32 characters in production/);
  });
});

describe("object storage adapter", () => {
  it("presigns GET and PUT URLs with SigV4 and path-style addressing, offline", async () => {
    const storage = createStorage(testConfig(local).storage, logger);
    const get = new URL(await storage.presignGet("reports/2026 summary.pdf", { expiresInSeconds: 60 }));
    expect(get.origin).toBe("http://127.0.0.1:7070");
    expect(get.pathname).toBe("/praxis/reports/2026%20summary.pdf");
    expect(get.searchParams.get("X-Amz-Algorithm")).toBe("AWS4-HMAC-SHA256");
    expect(get.searchParams.get("X-Amz-Expires")).toBe("60");
    expect(get.searchParams.get("X-Amz-Credential")).toMatch(/^praxis\/\d{8}\/us-east-1\/s3\/aws4_request$/);
    const put = new URL(await storage.presignPut("uploads/a.txt", { contentType: "text/plain" }));
    expect(put.searchParams.get("X-Amz-Expires")).toBe("900");
    expect(put.searchParams.get("X-Amz-SignedHeaders")).toContain("host");
    await storage.stop!();
  });

  it("refuses keys S3 cannot store", () => {
    expect(() => assertObjectKey("")).toThrow(TypeError);
    expect(() => assertObjectKey("/leading-slash")).toThrow(TypeError);
    expect(() => assertObjectKey("k".repeat(1025))).toThrow(TypeError);
    expect(() => assertObjectKey("photos/2026/a.jpg")).not.toThrow();
  });

  it("fails startup with the bucket's name when the store cannot be reached", async () => {
    const storage = createStorage(
      testConfig({ ...local, S3_ENDPOINT: "http://127.0.0.1:1", S3_REQUEST_TIMEOUT_MS: "500" }).storage,
      logger,
    );
    await expect(storage.start!()).rejects.toThrow(/object storage bucket "praxis" is not usable/);
    await storage.stop!();
  });
});
