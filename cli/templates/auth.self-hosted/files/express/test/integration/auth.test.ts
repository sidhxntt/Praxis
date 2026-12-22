import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DatabaseAdapter } from "../../src/platform/database.js";
import { buildApp, readError, withServer } from "../support/app.js";
import { connect } from "./support.js";

let database: DatabaseAdapter;
const domain = `${randomUUID()}.test`;

beforeAll(async () => {
  database = await connect();
});

afterAll(async () => {
  if (database) await database.client.user.deleteMany({ where: { email: { endsWith: `@${domain}` } } });
  await database?.stop!();
});

const post = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

describe("auth module against PostgreSQL", () => {
  it("stores users once per email and signs them in", async () => {
    const { app } = buildApp({ db: database.client });
    await withServer(app, async (base) => {
      const credentials = { email: `Ada@${domain}`, password: "correct-horse-battery" };
      const registered = await fetch(`${base}/api/v1/auth/register`, post(credentials));
      expect(registered.status).toBe(201);
      // The unique index on users.email, not a read-then-write check, refuses the second account.
      const [first, second] = await Promise.all([
        fetch(`${base}/api/v1/auth/register`, post(credentials)),
        fetch(`${base}/api/v1/auth/register`, post(credentials)),
      ]);
      expect([first.status, second.status]).toEqual([409, 409]);
      expect((await readError(first)).code).toBe("email_taken");

      const login = await fetch(`${base}/api/v1/auth/login`, post(credentials));
      expect(login.status).toBe(200);
      const { token, user } = (await login.json()) as { token: string; user: { email: string } };
      expect(user.email).toBe(`ada@${domain}`);
      const me = await fetch(`${base}/api/v1/me`, { headers: { Authorization: `Bearer ${token}` } });
      expect(me.status).toBe(200);
    });
  });
});
