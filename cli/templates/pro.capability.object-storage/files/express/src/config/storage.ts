/**
 * Object storage settings (the object-storage capability), read once by
 * loadConfig in src/config/index.ts. Kept in its own file so the checks below
 * stay next to the values they guard.
 */

export interface StorageConfig {
  /**
   * An S3-compatible server (Versity Gateway in Compose, MinIO, R2, ...); AWS's
   * regional endpoint when undefined.
   */
  endpoint: string | undefined;
  region: string;
  bucket: string;
  /**
   * Static credentials. When undefined the AWS SDK's default chain is used (an
   * IAM role, web identity or the AWS_* variables), which is what a deployment
   * on AWS should do.
   */
  credentials: { accessKeyId: string; secretAccessKey: string } | undefined;
  /** Bucket in the path (http://host/bucket/key), which S3-compatible servers need; on whenever an endpoint is set. */
  forcePathStyle: boolean;
  /** Lifetime of a presigned URL. */
  presignTtlSeconds: number;
  /** Longest a single S3 request may take, including the readiness check. */
  requestTimeoutMs: number;
}

interface StorageEnvironment {
  S3_ENDPOINT?: string | undefined;
  S3_REGION: string;
  S3_BUCKET: string;
  S3_ACCESS_KEY?: string | undefined;
  S3_SECRET_KEY?: string | undefined;
  S3_PRESIGN_TTL_SECONDS: number;
  S3_REQUEST_TIMEOUT_MS: number;
}

/** Throws the ConfigError naming `key`; passed in by loadConfig. */
type Fail = (key: string, detail: string) => never;

export function readStorageConfig(env: StorageEnvironment, fail: Fail): StorageConfig {
  const accessKeyId = env.S3_ACCESS_KEY;
  const secretAccessKey = env["S3_SECRET_KEY"];
  // One without the other would silently fall back to the default chain with a
  // different identity, or fail on the first request instead of at startup.
  if (accessKeyId && !secretAccessKey) fail("S3_SECRET_KEY", "is required when S3_ACCESS_KEY is set");
  if (secretAccessKey && !accessKeyId) fail("S3_ACCESS_KEY", "is required when S3_SECRET_KEY is set");
  return {
    endpoint: env.S3_ENDPOINT?.replace(/\/+$/, ""),
    region: env.S3_REGION,
    bucket: env.S3_BUCKET,
    credentials: accessKeyId && secretAccessKey ? { accessKeyId, secretAccessKey } : undefined,
    forcePathStyle: env.S3_ENDPOINT !== undefined,
    presignTtlSeconds: env.S3_PRESIGN_TTL_SECONDS,
    requestTimeoutMs: env.S3_REQUEST_TIMEOUT_MS,
  };
}
