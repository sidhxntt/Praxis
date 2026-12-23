import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { DatabaseAdapter } from "../../src/platform/database.js";
import { buildApp, withServer } from "../support/app.js";
import { connect } from "./support.js";

let database: DatabaseAdapter;
const domain = `${randomUUID()}.test`;

beforeAll(async () => {
  database = await connect();
});

afterAll(async () => {
  // Deleting the users deletes their role assignments (ON DELETE CASCADE).
  if (database) await database.client.user.deleteMany({ where: { email: { endsWith: `@${domain}` } } });
  await database?.stop!();
});

const register = async (base: string, name: string) => {
  const response = await fetch(`${base}/api/v1/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: `${name}@${domain}`, password: "correct-horse-battery" }),
  });
  expect(response.status).toBe(201);
  const { user, token } = (await response.json()) as { user: { id: string }; token: string };
  return { id: user.id, headers: { Authorization: `Bearer ${token}` } };
};

describe("roles against PostgreSQL", () => {
  it("reads roles from user_roles on every request and keeps them with the user", async () => {
    const { app } = buildApp({ db: database.client });
    await withServer(app, async (base) => {
      const admin = await register(base, "admin");
      const member = await register(base, "member");
      // The first admin is granted in the database (README: "Roles"); later ones through the API.
      await database.client.$executeRaw`INSERT INTO user_roles (user_id, role) VALUES (${admin.id}::uuid, 'admin')`;

      expect((await fetch(`${base}/api/v1/admin`, { headers: admin.headers })).status).toBe(200);
      expect((await fetch(`${base}/api/v1/admin`, { headers: member.headers })).status).toBe(403);

      // Two concurrent grants of the same role both succeed and store one row.
      const grants = await Promise.all(
        [1, 2].map(() => fetch(`${base}/api/v1/users/${member.id}/roles/admin`, { method: "PUT", headers: admin.headers })),
      );
      expect(grants.map((response) => response.status)).toEqual([200, 200]);
      expect(await database.client.userRole.count({ where: { userId: member.id } })).toBe(1);
      expect((await fetch(`${base}/api/v1/admin`, { headers: member.headers })).status).toBe(200);

      const revoked = await fetch(`${base}/api/v1/users/${member.id}/roles/admin`, { method: "DELETE", headers: admin.headers });
      expect(await revoked.json()).toEqual({ userId: member.id, roles: [] });
      expect((await fetch(`${base}/api/v1/admin`, { headers: member.headers })).status).toBe(403);

      const unknown = await fetch(`${base}/api/v1/users/${randomUUID()}/roles/admin`, { method: "PUT", headers: admin.headers });
      expect(unknown.status).toBe(404);

      await database.client.user.delete({ where: { id: admin.id } });
      expect(await database.client.userRole.count({ where: { userId: admin.id } })).toBe(0);
    });
  });
});
