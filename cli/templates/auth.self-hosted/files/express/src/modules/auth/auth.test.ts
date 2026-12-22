import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import type { Database } from "../../platform/database.js";
import { buildApp, readError, withServer } from "../../../test/support/app.js";

/** The users table in memory, with the unique email constraint (Prisma's P2002). */
function fakeDatabase(): Database {
  const rows: Array<{ id: string; email: string; passwordHash: string }> = [];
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
  return { user } as unknown as Database;
}

const json = (body: unknown, token?: string): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify(body),
});

describe("auth module (JWT)", () => {
  it("registers, signs in and returns the signed-in user", async () => {
    const { app } = buildApp({ db: fakeDatabase() });
    await withServer(app, async (base) => {
      const credentials = { email: "  Ada@Example.com ", password: "correct-horse-battery" };
      const registered = await fetch(`${base}/api/v1/auth/register`, json(credentials));
      expect(registered.status).toBe(201);
      const session = (await registered.json()) as { user: { id: string; email: string }; token: string };
      expect(session.user.email).toBe("ada@example.com");
      expect(session).not.toHaveProperty("user.passwordHash");

      const duplicate = await fetch(`${base}/api/v1/auth/register`, json(credentials));
      expect(duplicate.status).toBe(409);
      expect((await readError(duplicate)).code).toBe("email_taken");

      const login = await fetch(`${base}/api/v1/auth/login`, json({ email: "ADA@example.com", password: credentials.password }));
      expect(login.status).toBe(200);
      const { token } = (await login.json()) as { token: string };

      const me = await fetch(`${base}/api/v1/me`, { headers: { Authorization: `Bearer ${token}` } });
      expect(me.status).toBe(200);
      expect(await me.json()).toEqual({ user: session.user });
    });
  });

  it("refuses a wrong password and an unknown email alike", async () => {
    const { app } = buildApp({ db: fakeDatabase() });
    await withServer(app, async (base) => {
      await fetch(`${base}/api/v1/auth/register`, json({ email: "ada@example.com", password: "correct-horse-battery" }));
      for (const attempt of [{ email: "ada@example.com", password: "wrong-password" }, { email: "nobody@example.com", password: "x" }]) {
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
    });
  });

  it("protects /api/v1/me", async () => {
    const { app } = buildApp({ db: fakeDatabase() });
    await withServer(app, async (base) => {
      const missing = await fetch(`${base}/api/v1/me`);
      expect(missing.status).toBe(401);
      expect(missing.headers.get("www-authenticate")).toBe("Bearer");
      expect((await readError(missing)).code).toBe("unauthorized");
      const forged = await fetch(`${base}/api/v1/me`, { headers: { Authorization: "Bearer forged.token.value" } });
      expect(forged.status).toBe(401);
    });
  });
});
