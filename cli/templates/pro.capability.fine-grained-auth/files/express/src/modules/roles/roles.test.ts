import { randomUUID } from "node:crypto";
import { describe, expect, it } from "vitest";
import { signAccessToken } from "../../http/middleware/auth.js";
import type { Database } from "../../platform/database.js";
import { buildApp, readError, withServer } from "../../../test/support/app.js";

/** The user_roles table in memory, with its foreign key to users (Prisma's P2003). */
function fakeDatabase(users: string[], initial: Array<{ userId: string; role: string }> = []) {
  const rows = [...initial];
  let failing = false;
  const userRole = {
    async findMany({ where }: { where: { userId: string } }) {
      if (failing) throw new Error("connection refused");
      return rows
        .filter((row) => row.userId === where.userId)
        .map(({ role }) => ({ role }))
        .sort((a, b) => a.role.localeCompare(b.role));
    },
    async createMany({ data }: { data: Array<{ userId: string; role: string }> }) {
      for (const row of data) {
        if (!users.includes(row.userId)) throw Object.assign(new Error("Foreign key constraint violated"), { code: "P2003" });
        if (!rows.some((item) => item.userId === row.userId && item.role === row.role)) rows.push(row);
      }
      return { count: data.length };
    },
    async deleteMany({ where }: { where: { userId: string; role: string } }) {
      const before = rows.length;
      rows.splice(0, rows.length, ...rows.filter((row) => !(row.userId === where.userId && row.role === where.role)));
      return { count: before - rows.length };
    },
  };
  return {
    db: { userRole } as unknown as Database,
    fail: () => {
      failing = true;
    },
  };
}

const admin = randomUUID();
const member = randomUUID();

function setup() {
  const fake = fakeDatabase([admin, member], [{ userId: admin, role: "admin" }]);
  const { app, config } = buildApp({ db: fake.db });
  const bearer = (id: string) => ({ Authorization: `Bearer ${signAccessToken(config.auth, { id, email: `${id}@example.com` })}` });
  return { app, bearer, fail: fake.fail };
}

describe("roles module (fine-grained permissions)", () => {
  it("guards /api/v1/admin: 401 without a token, 403 without the role, 200 with it", async () => {
    const { app, bearer } = setup();
    await withServer(app, async (base) => {
      const anonymous = await fetch(`${base}/api/v1/admin`);
      expect(anonymous.status).toBe(401);
      const forbidden = await fetch(`${base}/api/v1/admin`, { headers: bearer(member) });
      expect(forbidden.status).toBe(403);
      expect(await readError(forbidden)).toMatchObject({ status: 403, code: "forbidden" });
      const allowed = await fetch(`${base}/api/v1/admin`, { headers: bearer(admin) });
      expect(allowed.status).toBe(200);
      expect(await allowed.json()).toEqual({ status: "authorized" });
    });
  });

  it("applies a granted or revoked role on the next request, with the same token", async () => {
    const { app, bearer } = setup();
    await withServer(app, async (base) => {
      const granted = await fetch(`${base}/api/v1/users/${member}/roles/admin`, { method: "PUT", headers: bearer(admin) });
      expect(granted.status).toBe(200);
      expect(await granted.json()).toEqual({ userId: member, roles: ["admin"] });
      // Granting a role the user holds changes nothing.
      expect((await fetch(`${base}/api/v1/users/${member}/roles/admin`, { method: "PUT", headers: bearer(admin) })).status).toBe(200);
      expect((await fetch(`${base}/api/v1/admin`, { headers: bearer(member) })).status).toBe(200);

      const revoked = await fetch(`${base}/api/v1/users/${member}/roles/admin`, { method: "DELETE", headers: bearer(admin) });
      expect(await revoked.json()).toEqual({ userId: member, roles: [] });
      expect((await fetch(`${base}/api/v1/admin`, { headers: bearer(member) })).status).toBe(403);
    });
  });

  it("lets a user read their own roles, not another user's, and not change any", async () => {
    const { app, bearer } = setup();
    await withServer(app, async (base) => {
      const own = await fetch(`${base}/api/v1/users/${member}/roles`, { headers: bearer(member) });
      expect(own.status).toBe(200);
      expect(await own.json()).toEqual({ userId: member, roles: [] });
      expect((await fetch(`${base}/api/v1/users/${admin}/roles`, { headers: bearer(member) })).status).toBe(403);
      expect((await fetch(`${base}/api/v1/users/${member}/roles/admin`, { method: "PUT", headers: bearer(member) })).status).toBe(403);
      const any = await fetch(`${base}/api/v1/users/${member}/roles`, { headers: bearer(admin) });
      expect(any.status).toBe(200);
    });
  });

  it("validates the user id and the role, and refuses a user that does not exist", async () => {
    const { app, bearer } = setup();
    await withServer(app, async (base) => {
      const badId = await fetch(`${base}/api/v1/users/not-a-uuid/roles/admin`, { method: "PUT", headers: bearer(admin) });
      expect(badId.status).toBe(422);
      const badRole = await fetch(`${base}/api/v1/users/${member}/roles/owner`, { method: "PUT", headers: bearer(admin) });
      expect(badRole.status).toBe(422);
      expect(Object.keys((await readError(badRole)).details ?? {})).toEqual(["role"]);
      const missing = await fetch(`${base}/api/v1/users/${randomUUID()}/roles/admin`, { method: "PUT", headers: bearer(admin) });
      expect(missing.status).toBe(404);
      expect((await readError(missing)).code).toBe("user_not_found");
    });
  });

  it("fails closed when the roles cannot be read", async () => {
    const { app, bearer, fail } = setup();
    fail();
    await withServer(app, async (base) => {
      const response = await fetch(`${base}/api/v1/admin`, { headers: bearer(admin) });
      expect(response.status).toBe(500);
    });
  });
});
