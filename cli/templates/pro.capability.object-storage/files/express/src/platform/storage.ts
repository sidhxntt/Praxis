import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  NoSuchKey,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type { AppConfig } from "../config/index.js";
import type { LifecycleComponent } from "./lifecycle.js";
import type { Logger } from "./logger.js";

/**
 * Object storage (the object-storage capability): one S3 client for the
 * process, against AWS S3 or any S3-compatible server (Versity Gateway in
 * Compose). The lifecycle checks the bucket before the API listens, and
 * /api/v1/health/ready checks it again on every probe.
 *
 * Requests are signed with SigV4, presigned URLs included; with a custom
 * endpoint the bucket goes in the path (http://host:7070/<bucket>/<key>), which
 * S3-compatible servers need. Modules that store files receive `storage` from
 * the composition root; they never create a client of their own.
 */

export interface PutOptions {
  contentType?: string;
}

export interface PresignOptions {
  /** Seconds the URL stays valid; S3_PRESIGN_TTL_SECONDS when omitted. */
  expiresInSeconds?: number;
}

export interface StorageAdapter extends LifecycleComponent {
  readonly client: S3Client;
  readonly bucket: string;
  /** Resolves when the bucket exists and the credentials may use it; the readiness probe calls it. */
  check(): Promise<void>;
  put(key: string, body: string | Uint8Array, options?: PutOptions): Promise<void>;
  /** The object's bytes, or undefined when there is no object at `key`. */
  get(key: string): Promise<Uint8Array | undefined>;
  /** Deleting a key that does not exist succeeds, as in S3. */
  delete(key: string): Promise<void>;
  /** A URL anyone holding it can GET the object with, until it expires. */
  presignGet(key: string, options?: PresignOptions): Promise<string>;
  /** A URL a client can PUT the object to directly (send the same Content-Type), until it expires. */
  presignPut(key: string, options?: PresignOptions & PutOptions): Promise<string>;
}

/** S3 keys are 1 to 1024 bytes of UTF-8; a leading slash would make an empty first path segment. */
export function assertObjectKey(key: string): void {
  const bytes = Buffer.byteLength(key, "utf8");
  if (bytes === 0 || bytes > 1024 || key.startsWith("/")) {
    throw new TypeError(`object key ${JSON.stringify(key.slice(0, 80))} must be 1 to 1024 bytes and must not start with "/"`);
  }
}

export function createS3Client(config: AppConfig["storage"]): S3Client {
  return new S3Client({
    region: config.region,
    endpoint: config.endpoint,
    forcePathStyle: config.forcePathStyle,
    credentials: config.credentials,
    maxAttempts: 3,
    // Checksums only where S3 requires them: S3-compatible servers do not all accept the SDK's default CRC32 trailers.
    requestChecksumCalculation: "WHEN_REQUIRED",
    responseChecksumValidation: "WHEN_REQUIRED",
    requestHandler: { connectionTimeout: config.requestTimeoutMs, requestTimeout: config.requestTimeoutMs },
  });
}

export function createStorage(config: AppConfig["storage"], logger: Logger): StorageAdapter {
  const client = createS3Client(config);
  const { bucket } = config;

  async function check(): Promise<void> {
    try {
      await client.send(new HeadBucketCommand({ Bucket: bucket }));
    } catch (error) {
      throw new Error(`object storage bucket "${bucket}" is not usable: ${describe(error)}`, { cause: error });
    }
  }

  return {
    name: "storage",
    client,
    bucket,
    check,
    async start() {
      await check();
      logger.info({ bucket, endpoint: config.endpoint ?? `s3.${config.region}.amazonaws.com` }, "object storage ready");
    },
    async stop() {
      client.destroy();
    },
    async put(key, body, options = {}) {
      assertObjectKey(key);
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: body, ContentType: options.contentType }));
    },
    async get(key) {
      assertObjectKey(key);
      try {
        const object = await client.send(new GetObjectCommand({ Bucket: bucket, Key: key }));
        return object.Body ? await object.Body.transformToByteArray() : new Uint8Array();
      } catch (error) {
        if (error instanceof NoSuchKey || (error instanceof S3ServiceException && error.$metadata.httpStatusCode === 404)) return undefined;
        throw error;
      }
    },
    async delete(key) {
      assertObjectKey(key);
      await client.send(new DeleteObjectCommand({ Bucket: bucket, Key: key }));
    },
    presignGet(key, options = {}) {
      assertObjectKey(key);
      return getSignedUrl(client, new GetObjectCommand({ Bucket: bucket, Key: key }), {
        expiresIn: options.expiresInSeconds ?? config.presignTtlSeconds,
      });
    },
    presignPut(key, options = {}) {
      assertObjectKey(key);
      return getSignedUrl(client, new PutObjectCommand({ Bucket: bucket, Key: key, ContentType: options.contentType }), {
        expiresIn: options.expiresInSeconds ?? config.presignTtlSeconds,
      });
    },
  };
}

/** The S3 error name and status, without request IDs or credentials, for logs and startup failures. */
function describe(error: unknown): string {
  if (error instanceof S3ServiceException) return `${error.name} (HTTP ${error.$metadata.httpStatusCode ?? "?"})`;
  return error instanceof Error ? error.message : String(error);
}
