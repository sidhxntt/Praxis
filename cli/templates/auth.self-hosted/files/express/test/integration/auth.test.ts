import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DatabaseAdapter } from "../../src/platform/database.js";
import { buildApp, readError, withServer } from "../support/app.js";
import { connect } from "./support.js";

let database: DatabaseAdapter;
const domain = `${randomUUID()}.test`;
const issued: string[] = [];

beforeAll(async () => {
  database = await connect();
});

afterAll(async () => {
  if (database) {
    await database.client.revokedToken.deleteMany({ where: { jti: { in: issued } } });
    await database.client.user.deleteMany({ where: { email: { endsWith: `@${domain}` } } });
  }
  await database?.stop!();
});

const post = (body: unknown): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify(body),
});

/** The jti of a JWT, so the test can delete the revocation rows it made. */
const tokenId = (token: string) =>
  (JSON.parse(Buffer.from(token.split(".")[1] ?? "", "base64url").toString("utf8")) as { jti: string }).jti;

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

  it("rotates a refresh token exactly once, even for two requests at the same moment, and revokes", async () => {
    const { app } = buildApp({ db: database.client });
    await withServer(app, async (base) => {
      const credentials = { email: `grace@${domain}`, password: "correct-horse-battery" };
      const { refresh } = (await (await fetch(`${base}/api/v1/auth/register`, post(credentials))).json()) as { refresh: string };
      issued.push(tokenId(refresh));
      // The revocation insert decides: one exchange wins, the other is refused.
      const attempts = await Promise.all([
        fetch(`${base}/api/v1/auth/token/refresh`, post({ refresh })),
        fetch(`${base}/api/v1/auth/token/refresh`, post({ refresh })),
      ]);
      expect(attempts.map((response) => response.status).sort()).toEqual([200, 401]);
      const winner = attempts.find((response) => response.status === 200)!;
      const pair = (await winner.json()) as { access: string; refresh: string };
      issued.push(tokenId(pair.refresh));
      expect((await fetch(`${base}/api/v1/me`, { headers: { Authorization: `Bearer ${pair.access}` } })).status).toBe(200);

      expect((await fetch(`${base}/api/v1/auth/token/revoke`, post({ refresh: pair.refresh }))).status).toBe(204);
      const revoked = await fetch(`${base}/api/v1/auth/token/refresh`, post({ refresh: pair.refresh }));
      expect(revoked.status).toBe(401);
      expect((await readError(revoked)).code).toBe("invalid_refresh_token");
      const rows = await database.client.revokedToken.findMany({ where: { jti: { in: issued } } });
      expect(rows).toHaveLength(2);
      for (const row of rows) expect(row.expiresAt.getTime()).toBeGreaterThan(Date.now());
    });
  });
});
