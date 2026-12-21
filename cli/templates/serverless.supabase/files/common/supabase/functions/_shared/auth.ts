// Caller authentication for Edge Functions. Every function with
// `verify_jwt = false` in config.toml calls one of the verifiers below first
// (or carries a `// @praxis:public <reason>` marker in its index.ts).
//
//   signed-in user        callerFromJwt()            (verify_jwt = true)
//   database webhook      verifyWebhookSecret()      shared header secret
//   Supabase Auth hook    verifyStandardWebhook()    Standard Webhooks signature
//   URL-secret webhook    verifySecretValue()        secret from the query string
//   operator-only         verifyServiceRoleBearer()  bearer equals the service-role key

import { HttpError } from "./http.ts";

const encoder = new TextEncoder();

/**
 * Compares two secrets in constant time. Both sides are hashed first, so the
 * comparison takes the same time whatever the lengths and contents.
 */
export async function timingSafeEqualText(a: string, b: string): Promise<boolean> {
  const [left, right] = await Promise.all([
    crypto.subtle.digest("SHA-256", encoder.encode(a)),
    crypto.subtle.digest("SHA-256", encoder.encode(b)),
  ]);
  const x = new Uint8Array(left);
  const y = new Uint8Array(right);
  let difference = 0;
  for (let index = 0; index < x.length; index += 1) difference |= x[index] ^ y[index];
  return difference === 0;
}

function unauthorized(message = "Missing or invalid credentials."): HttpError {
  return new HttpError(401, "unauthorized", message);
}

/** Checks a secret value (header or URL secret) against the expected one. */
export async function verifySecretValue(provided: string | null | undefined, expected: string): Promise<void> {
  if (!expected) throw new HttpError(500, "misconfigured", "The function is missing its verification secret.");
  if (!provided || !(await timingSafeEqualText(provided, expected))) throw unauthorized();
}

export const WEBHOOK_SECRET_HEADER = "x-webhook-secret";

/** Database webhooks and providers that can send a header: a shared secret. */
export async function verifyWebhookSecret(
  request: Request,
  expected: string,
  header = WEBHOOK_SECRET_HEADER,
): Promise<void> {
  await verifySecretValue(request.headers.get(header), expected);
}

function bearerToken(request: Request): string | undefined {
  const value = request.headers.get("authorization") ?? "";
  const match = /^Bearer\s+(\S+)$/i.exec(value);
  return match?.[1];
}

/** Operator-only functions (broadcasts, backfills): the bearer is the service-role key. */
export async function verifyServiceRoleBearer(request: Request, serviceRoleKey: string): Promise<void> {
  await verifySecretValue(bearerToken(request), serviceRoleKey);
}

function decodeBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

function encodeBase64(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export interface StandardWebhookOptions {
  /** Maximum age of the signature, in seconds (default 300). */
  toleranceSeconds?: number;
  now?: () => number;
}

/**
 * Verifies a Standard Webhooks signature (https://www.standardwebhooks.com),
 * the scheme Supabase Auth hooks use. `secret` is the hook secret as the
 * dashboard shows it (`v1,whsec_…` or `whsec_…`); `payload` is the raw body.
 */
export async function verifyStandardWebhook(
  request: Request,
  payload: string,
  secret: string,
  options: StandardWebhookOptions = {},
): Promise<void> {
  const id = request.headers.get("webhook-id");
  const timestamp = request.headers.get("webhook-timestamp");
  const signatures = request.headers.get("webhook-signature");
  if (!id || !timestamp || !signatures || !/^\d+$/.test(timestamp)) throw unauthorized();

  const nowSeconds = Math.floor((options.now?.() ?? Date.now()) / 1000);
  const tolerance = options.toleranceSeconds ?? 300;
  if (Math.abs(nowSeconds - Number(timestamp)) > tolerance) {
    throw unauthorized("The webhook signature is too old or from the future.");
  }

  const encoded = secret.replace(/^v1,/, "").replace(/^whsec_/, "");
  let keyBytes: Uint8Array<ArrayBuffer>;
  try {
    keyBytes = decodeBase64(encoded);
  } catch {
    throw new HttpError(500, "misconfigured", "The webhook secret is not valid base64.");
  }
  const key = await crypto.subtle.importKey(
    "raw",
    keyBytes,
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const signed = await crypto.subtle.sign("HMAC", key, encoder.encode(`${id}.${timestamp}.${payload}`));
  const expected = encodeBase64(new Uint8Array(signed));

  for (const candidate of signatures.split(" ")) {
    const [version, value] = candidate.split(",", 2);
    if (version === "v1" && value && (await timingSafeEqualText(value, expected))) return;
  }
  throw unauthorized();
}

export interface Caller {
  id: string;
  email?: string;
  role?: string;
}

/** The part of a supabase-js client that callerFromJwt uses. */
export interface AuthClient {
  auth: {
    getUser(jwt?: string): Promise<{
      data: { user: { id: string; email?: string; role?: string } | null };
      error: unknown;
    }>;
  };
}

/**
 * Resolves the signed-in caller from the request's JWT with Supabase Auth.
 * Use the user client (anon key + the caller's Authorization header); never
 * trust a user id sent in the body.
 */
export async function callerFromJwt(request: Request, client: AuthClient): Promise<Caller> {
  const token = bearerToken(request);
  if (!token) throw unauthorized();
  const { data, error } = await client.auth.getUser(token);
  if (error || !data.user) throw unauthorized();
  return { id: data.user.id, email: data.user.email, role: data.user.role };
}
