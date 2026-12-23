// Sign-up, sign-in and bearer tokens for the reference applications.
// Passwords use scrypt (a KDF the grader accepts); tokens are HMAC-signed.

import { createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { collection } from "./store.js";
import { conflict, unauthorized, unprocessable } from "./http.js";

const SCRYPT = { N: 16384, r: 8, p: 1, keylen: 32 };
const secret = process.env.JWT_SIGNING_KEY ?? process.env.SESSION_SECRET ?? randomBytes(32).toString("hex");
const TTL_SECONDS = Number(process.env.JWT_TTL_SECONDS ?? 3600);

export const users = collection();

function hash(password) {
  const salt = randomBytes(16).toString("hex");
  const key = scryptSync(password, salt, SCRYPT.keylen, SCRYPT).toString("hex");
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt}$${key}`;
}

function verify(password, stored) {
  const [algorithm, N, r, p, salt, key] = stored.split("$");
  if (algorithm !== "scrypt") return false;
  const candidate = scryptSync(password, salt, key.length / 2, { N: Number(N), r: Number(r), p: Number(p) });
  const expected = Buffer.from(key, "hex");
  return candidate.length === expected.length && timingSafeEqual(candidate, expected);
}

function sign(payload) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${signature}`;
}

export function userFromToken(token) {
  if (typeof token !== "string" || !token.includes(".")) return null;
  const [body, signature] = token.split(".");
  const expected = createHmac("sha256", secret).update(body).digest("base64url");
  if (signature !== expected) return null;
  let payload;
  try {
    payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (typeof payload.exp !== "number" || payload.exp * 1000 < Date.now()) return null;
  return users.get(payload.sub);
}

/** Reads the bearer token of a request context; throws 401 when it is missing or invalid. */
export function requireUser(ctx) {
  const header = ctx.headers.authorization ?? "";
  const user = header.toLowerCase().startsWith("bearer ") ? userFromToken(header.slice(7).trim()) : null;
  if (!user) throw unauthorized();
  return user;
}

const email = (value) => typeof value === "string" && /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(value);

const token = (user) => sign({ sub: user.id, exp: Math.floor(Date.now() / 1000) + TTL_SECONDS });
const publicUser = (user) => ({ id: user.id, email: user.email });

/**
 * The auth contract every arm is graded against (it is what a Praxis project
 * ships, so a day-two task starts from the same API on both shapes):
 *
 *   POST /api/v1/auth/register  201 { user: { id, email }, token }
 *   POST /api/v1/auth/login     200 { user: { id, email }, token }
 *   GET  /api/v1/me             200 { user: { id, email } }
 */
export const authRoutes = [
  {
    method: "POST",
    path: "/api/v1/auth/register",
    handler: ({ body }) => {
      const address = typeof body?.email === "string" ? body.email.trim().toLowerCase() : body?.email;
      if (!email(address)) throw unprocessable("validation failed", { email: ["Enter a valid email address."] });
      if (typeof body?.password !== "string" || body.password.length < 8) throw unprocessable("validation failed", { password: ["Use at least 8 characters."] });
      if (users.all((row) => row.email === address).length > 0) throw conflict("An account with this email already exists.", undefined);
      const user = users.insert({ email: address, passwordHash: hash(body.password) });
      return { status: 201, body: { user: publicUser(user), token: token(user) } };
    },
  },
  {
    method: "POST",
    path: "/api/v1/auth/login",
    handler: ({ body }) => {
      const address = typeof body?.email === "string" ? body.email.trim().toLowerCase() : body?.email;
      const user = users.all((row) => row.email === address)[0];
      if (!user || typeof body?.password !== "string" || !verify(body.password, user.passwordHash)) throw unauthorized("invalid credentials");
      return { status: 200, body: { user: publicUser(user), token: token(user) } };
    },
  },
  {
    method: "GET",
    path: "/api/v1/me",
    handler: (ctx) => ({ status: 200, body: { user: publicUser(requireUser(ctx)) } }),
  },
];
