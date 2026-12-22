// convex-test + Vitest for fine-grained permissions: the role claim decides
// what a caller may do; another user's roles never leak to the caller.
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "../_generated/api";
import { hasPermission, permissionsOf } from "../_shared/permissions";
import schema from "../schema";
import { modules } from "../test.setup";

const ADMIN = { subject: "user_admin", issuer: "https://issuer.example.test", roles: ["admin"] };
const MEMBER = { subject: "user_member", issuer: "https://issuer.example.test", roles: ["member"] };
const refusedWith = (code: string) => expect.objectContaining({ data: expect.objectContaining({ code }) });

describe("permissions", () => {
  it("grants what the role table lists, and nothing for an unknown role", () => {
    expect(permissionsOf({ roles: ["admin"] })).toEqual(["access:read", "notes:moderate"]);
    expect(permissionsOf({ roles: ["moderator", "intern"] })).toEqual(["notes:moderate"]);
    expect(hasPermission({ roles: [] }, "notes:moderate")).toBe(false);
  });
});

describe("access.queries.me", () => {
  it("answers the caller's roles and permissions", async () => {
    const t = convexTest(schema, modules);
    expect(await t.withIdentity(ADMIN).query(api.access.queries.me, {})).toEqual({
      roles: ["admin"],
      permissions: ["access:read", "notes:moderate"],
    });
  });

  it("refuses an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);
    await expect(t.query(api.access.queries.me, {})).rejects.toEqual(refusedWith("unauthenticated"));
  });

  it("answers another user with their own roles only", async () => {
    const t = convexTest(schema, modules);
    await t.withIdentity(ADMIN).query(api.access.queries.me, {});
    expect(await t.withIdentity(MEMBER).query(api.access.queries.me, {})).toEqual({ roles: ["member"], permissions: [] });
  });
});

describe("access.queries.roles", () => {
  it("lists every role for a caller holding access:read", async () => {
    const t = convexTest(schema, modules);
    const roles = await t.withIdentity(ADMIN).query(api.access.queries.roles, {});
    expect(roles.map((row) => row.role)).toEqual(["admin", "member", "moderator"]);
  });

  it("refuses an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);
    await expect(t.query(api.access.queries.roles, {})).rejects.toEqual(refusedWith("unauthenticated"));
  });

  it("answers forbidden to another user without the permission", async () => {
    const t = convexTest(schema, modules);
    await expect(t.withIdentity(MEMBER).query(api.access.queries.roles, {})).rejects.toEqual(refusedWith("forbidden"));
  });
});
