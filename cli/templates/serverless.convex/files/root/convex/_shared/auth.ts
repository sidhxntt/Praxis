// How each caller authenticates. Every public function, action and HTTP route
// carries a `// @praxis:auth <mode>` marker, and its first statement is the
// matching helper below (ESLint enforces both; doctor --architecture reads the
// marker):
//
//   user      requireUser(ctx)                      signed-in user (JWT verified by Convex)
//   webhook   verifyWebhookSecret / verifyStandardWebhook, before anything else
//   operator  requireOperator(request, secret)      or an internal function run with `npx convex run`
//   public    none, with a reason; rate-limited per hashed IP and per target
//
// Two identities: a public function resolves the caller here; privileged work
// runs in an internal function. Never trust a user id that arrives in args.
import type { ActionMeta, Auth, MutationMeta, QueryMeta, UserIdentity } from "convex/server";
import { AppError, forbidden, unauthenticated } from "./errors";
import { requestIdOf } from "./observability";

type CallerCtx = { auth: Auth; meta: QueryMeta | MutationMeta | ActionMeta };

export type AuthUser = {
  /** Stable owner id: the provider's tokenIdentifier (issuer + subject). */
  id: string;
  subject: string;
  issuer: string;
  roles: readonly string[];
};

function rolesOf(identity: UserIdentity): string[] {
  const claim = identity.roles ?? identity["role"];
  if (typeof claim === "string") return [claim];
  if (Array.isArray(claim)) return claim.filter((role): role is string => typeof role === "string");
  return [];
}

/** The signed-in caller, or unauthenticated. */
export async function requireUser(ctx: CallerCtx): Promise<AuthUser> {
  const identity = await ctx.auth.getUserIdentity();
  if (identity === null) throw unauthenticated().withRequestId(await requestIdOf(ctx));
  return {
    id: identity.tokenIdentifier,
    subject: identity.subject,
    issuer: identity.issuer,
    roles: rolesOf(identity),
  };
}

/** The signed-in caller holding `role` (from the token's roles/role claim), or forbidden. */
export async function requireRole(ctx: CallerCtx, role: string): Promise<AuthUser> {
  const user = await requireUser(ctx);
  if (!user.roles.includes(role)) throw forbidden().withRequestId(await requestIdOf(ctx));
  return user;
}

const encoder = new TextEncoder();

async function sha256(value: string): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", encoder.encode(value)));
}

/**
 * Compares two strings in constant time with respect to their contents: both
 * are hashed first, so neither the length nor the position of the first
 * difference leaks through timing.
 */
export async function timingSafeEqual(a: string, b: string): Promise<boolean> {
  const [left, right] = await Promise.all([sha256(a), sha256(b)]);
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) difference |= left[index]! ^ right[index]!;
  return difference === 0;
}

export const WEBHOOK_SECRET_HEADER = "x-webhook-secret";

/**
 * A provider webhook that sends a shared secret header. Call it first in the
 * httpAction, before reading the body or touching data.
 */
export async function verifyWebhookSecret(request: Request, expectedSecret: string): Promise<void> {
  const presented = request.headers.get(WEBHOOK_SECRET_HEADER);
  if (presented === null || !(await timingSafeEqual(presented, expectedSecret))) {
    throw new AppError("unauthenticated", "The webhook secret is missing or wrong.");
  }
}

function bytesFromBase64(value: string): Uint8Array<ArrayBuffer> {
  const binary = atob(value);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function base64FromBytes(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export const STANDARD_WEBHOOK_TOLERANCE_SECONDS = 300;

/**
 * A Standard Webhooks signature (https://www.standardwebhooks.com): headers
 * webhook-id, webhook-timestamp and webhook-signature ("v1,<base64>"), signed
 * with HMAC-SHA256 over "<id>.<timestamp>.<body>" using a "whsec_<base64>"
 * secret. Rejects timestamps more than five minutes from `now`. Pass the raw
 * body text exactly as received.
 */
export async function verifyStandardWebhook(
  request: Request,
  rawBody: string,
  secret: string,
  now: number = Date.now(),
): Promise<void> {
  const id = request.headers.get("webhook-id");
  const timestamp = request.headers.get("webhook-timestamp");
  const signatures = request.headers.get("webhook-signature");
  const refuse = () => new AppError("unauthenticated", "The webhook signature is missing or wrong.");
  if (!id || !timestamp || !signatures || !/^\d+$/.test(timestamp)) throw refuse();
  if (Math.abs(now / 1000 - Number(timestamp)) > STANDARD_WEBHOOK_TOLERANCE_SECONDS) throw refuse();

  const key = await crypto.subtle.importKey(
    "raw",
    bytesFromBase64(secret.startsWith("whsec_") ? secret.slice("whsec_".length) : secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const expected = base64FromBytes(
    new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(`${id}.${timestamp}.${rawBody}`))),
  );
  for (const candidate of signatures.split(" ")) {
    const [version, signature] = candidate.split(",", 2);
    if (version === "v1" && signature !== undefined && (await timingSafeEqual(signature, expected))) return;
  }
  throw refuse();
}

/**
 * Operator-only HTTP routes (broadcasts, backfills): the bearer token must
 * equal the operator secret. Prefer an internal function run with
 * `npx convex run`, which needs a deploy key instead of a shared secret.
 */
export async function requireOperator(request: Request, operatorSecret: string): Promise<void> {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice("Bearer ".length) : "";
  if (token === "" || !(await timingSafeEqual(token, operatorSecret))) {
    throw new AppError("unauthenticated", "Operator credentials are missing or wrong.");
  }
}
