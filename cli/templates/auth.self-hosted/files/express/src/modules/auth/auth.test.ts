import { randomUUID } from "node:crypto";
import jwt from "jsonwebtoken";
import { describe, expect, it } from "vitest";
import { identify, signAccessToken } from "../../http/middleware/auth.js";
import type { Database } from "../../platform/database.js";
import { buildApp, readError, testConfig, withServer } from "../../../test/support/app.js";

/** The users and revoked_tokens tables in memory, with their unique keys (Prisma's P2002, skipDuplicates). */
function fakeDatabase(): Database & { revoked: Map<string, Date> } {
  const rows: Array<{ id: string; email: string; passwordHash: string }> = [];
  const revoked = new Map<string, Date>();
  const user = {
    async findUnique({ where }: { where: { id?: string; email?: string } }) {
      return rows.find((row) => (where.id ? row.id === where.id : row.email === where.email)) ?? null;
    },
    async create({ data }: { data: { email: string; passwordHash: string } }) {
      if (rows.some((row) => row.email === data.email)) throw Object.assign(new Error("Unique constraint failed"), { code: "P2002" });
      const row = { id: randomUUID(), ...data };
      rows.push(row);
      return row;
    },
  };
  const revokedToken = {
    async createMany({ data }: { data: Array<{ jti: string; expiresAt: Date }> }) {
      let count = 0;
      for (const row of data) {
        if (revoked.has(row.jti)) continue;
        revoked.set(row.jti, row.expiresAt);
        count += 1;
      }
      return { count };
    },
    async deleteMany({ where }: { where: { expiresAt: { lt: Date } } }) {
      let count = 0;
      for (const [jti, expiresAt] of revoked) {
        if (expiresAt < where.expiresAt.lt) {
          revoked.delete(jti);
          count += 1;
        }
      }
      return { count };
    },
  };
  return Object.assign({ user, revokedToken } as unknown as Database, { revoked });
}

const json = (body: unknown, token?: string): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify(body),
});

interface Session {
  user: { id: string; email: string };
  token: string;
  refresh: string;
}

const credentials = { email: "ada@example.com", password: "correct-horse-battery" };

/** The token with its signature replaced: the header and claims are the real ones. */
const tampered = (token: string) => `${token.split(".").slice(0, 2).join(".")}.forged-signature`;

describe("auth module (JWT)", () => {
  it("registers, signs in and returns the signed-in user", async () => {
    const { app } = buildApp({ db: fakeDatabase() });
    await withServer(app, async (base) => {
      const registration = { email: "  Ada@Example.com ", password: credentials.password };
      const registered = await fetch(`${base}/api/v1/auth/register`, json(registration));
      expect(registered.status).toBe(201);
      const session = (await registered.json()) as Session;
      expect(session.user.email).toBe("ada@example.com");
      expect(session).not.toHaveProperty("user.passwordHash");
      expect(typeof session.refresh).toBe("string");

      const duplicate = await fetch(`${base}/api/v1/auth/register`, json(registration));
      expect(duplicate.status).toBe(409);
      expect((await readError(duplicate)).code).toBe("email_taken");

      const login = await fetch(`${base}/api/v1/auth/login`, json({ email: "ADA@example.com", password: credentials.password }));
      expect(login.status).toBe(200);
      const { token } = (await login.json()) as Session;

      const me = await fetch(`${base}/api/v1/me`, { headers: { Authorization: `Bearer ${token}` } });
      expect(me.status).toBe(200);
      expect(await me.json()).toEqual({ user: session.user });
    });
  });

  it("refuses a wrong password and an unknown email alike", async () => {
    const { app } = buildApp({ db: fakeDatabase() });
    await withServer(app, async (base) => {
      await fetch(`${base}/api/v1/auth/register`, json(credentials));
      for (const attempt of [
        { email: "ada@example.com", password: "wrong-password" },
        { email: "nobody@example.com", password: "x" },
      ]) {
        const response = await fetch(`${base}/api/v1/auth/login`, json(attempt));
        expect(response.status).toBe(401);
        expect((await readError(response)).code).toBe("invalid_credentials");
      }
    });
  });

  it("validates the request body", async () => {
    const { app } = buildApp({ db: fakeDatabase() });
    await withServer(app, async (base) => {
      const response = await fetch(`${base}/api/v1/auth/register`, json({ email: "not-an-email", password: "short" }));
      expect(response.status).toBe(422);
      expect(Object.keys((await readError(response)).details ?? {}).sort()).toEqual(["email", "password"]);
      const tooLong = await fetch(`${base}/api/v1/auth/register`, json({ email: "ada@example.com", password: "é".repeat(37) }));
      expect(tooLong.status).toBe(422);
      const noToken = await fetch(`${base}/api/v1/auth/token/refresh`, json({}));
      expect(noToken.status).toBe(422);
    });
  });

  it("protects /api/v1/me: no token, a forged one, a tampered signature, a refresh token and another key are refused", async () => {
    const { app, config } = buildApp({ db: fakeDatabase() });
    await withServer(app, async (base) => {
      const session = (await (await fetch(`${base}/api/v1/auth/register`, json(credentials))).json()) as Session;
      const me = (token?: string) => fetch(`${base}/api/v1/me`, token ? { headers: { Authorization: `Bearer ${token}` } } : {});

      const missing = await me();
      expect(missing.status).toBe(401);
      expect(missing.headers.get("www-authenticate")).toBe("Bearer");
      expect((await readError(missing)).code).toBe("unauthorized");
      expect((await me("forged.token.value")).status).toBe(401);
      expect((await me(tampered(session.token))).status).toBe(401);
      expect((await me(session.refresh)).status).toBe(401);
      const otherKey = jwt.sign({ email: credentials.email, token_type: "access" }, `${config.auth.signingKey}-other`, {
        algorithm: "HS256",
        subject: session.user.id,
        issuer: "{{projectName}}-api",
        jwtid: randomUUID(),
        expiresIn: 60,
      });
      expect((await me(otherKey)).status).toBe(401);
      const unsigned = `${Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url")}.${session.token.split(".")[1]}.`;
      expect((await me(unsigned)).status).toBe(401);
      expect((await me(session.token)).status).toBe(200);
    });
  });

  it("refuses an expired access token", async () => {
    const { app, config } = buildApp({ db: fakeDatabase() });
    await withServer(app, async (base) => {
      const expired = jwt.sign({ email: credentials.email, token_type: "access" }, config.auth.signingKey, {
        algorithm: "HS256",
        subject: randomUUID(),
        issuer: "{{projectName}}-api",
        jwtid: randomUUID(),
        expiresIn: -10,
      });
      expect((await fetch(`${base}/api/v1/me`, { headers: { Authorization: `Bearer ${expired}` } })).status).toBe(401);
    });
  });

  it("rotates a refresh token once: the pair works, the used token is refused", async () => {
    const db = fakeDatabase();
    const { app } = buildApp({ db });
    await withServer(app, async (base) => {
      const session = (await (await fetch(`${base}/api/v1/auth/register`, json(credentials))).json()) as Session;
      const rotated = await fetch(`${base}/api/v1/auth/token/refresh`, json({ refresh: session.refresh }));
      expect(rotated.status).toBe(200);
      const pair = (await rotated.json()) as { access: string; refresh: string };
      expect(Object.keys(pair).sort()).toEqual(["access", "refresh"]);
      expect(pair.refresh).not.toBe(session.refresh);
      expect(db.revoked.size).toBe(1);

      const reused = await fetch(`${base}/api/v1/auth/token/refresh`, json({ refresh: session.refresh }));
      expect(reused.status).toBe(401);
      expect((await readError(reused)).code).toBe("invalid_refresh_token");

      const me = await fetch(`${base}/api/v1/me`, { headers: { Authorization: `Bearer ${pair.access}` } });
      expect(me.status).toBe(200);
      // An access token is not a refresh token, and a tampered refresh token is refused before the list is read.
      expect((await fetch(`${base}/api/v1/auth/token/refresh`, json({ refresh: pair.access }))).status).toBe(401);
      expect((await fetch(`${base}/api/v1/auth/token/refresh`, json({ refresh: tampered(pair.refresh) }))).status).toBe(401);
      expect(db.revoked.size).toBe(1);
    });
  });

  it("revokes a refresh token (sign out): 204, again 204, and the token no longer refreshes", async () => {
    const { app } = buildApp({ db: fakeDatabase() });
    await withServer(app, async (base) => {
      const session = (await (await fetch(`${base}/api/v1/auth/register`, json(credentials))).json()) as Session;
      const revoke = () => fetch(`${base}/api/v1/auth/token/revoke`, json({ refresh: session.refresh }));
      expect((await revoke()).status).toBe(204);
      expect((await revoke()).status).toBe(204);
      const refused = await fetch(`${base}/api/v1/auth/token/refresh`, json({ refresh: session.refresh }));
      expect(refused.status).toBe(401);
      const forged = await fetch(`${base}/api/v1/auth/token/revoke`, json({ refresh: "forged.token.value" }));
      expect(forged.status).toBe(401);
      expect((await readError(forged)).code).toBe("invalid_refresh_token");
    });
  });

  it("identify records a valid caller for Idempotency-Key and marks refused credentials", async () => {
    const config = testConfig();
    const run = (authorization?: string) => {
      const locals: Record<string, unknown> = {};
      identify(config.auth)({ headers: authorization ? { authorization } : {} } as never, { locals } as never, () => undefined);
      return locals;
    };
    const token = signAccessToken(config.auth, { id: "user-1", email: credentials.email });
    expect(run()).toEqual({});
    expect(run(`Bearer ${token}`)).toEqual({ principal: { id: "user-1", email: credentials.email } });
    expect(run(`Bearer ${tampered(token)}`)).toEqual({ authenticationFailed: true });
    expect(run("Basic YWRhOnB3")).toEqual({ authenticationFailed: true });
  });
});
