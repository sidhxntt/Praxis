// The access feature (fine-grained-auth): what a caller may do, from the
// role table in convex/_shared/permissions.ts. No table of its own: roles
// arrive in the verified token, so nothing here uses ctx.db.
import { v, type Infer } from "convex/values";
import type { AuthUser } from "../_shared/auth";
import { permissionsOf, ROLE_PERMISSIONS } from "../_shared/permissions";

export const accessView = v.object({ roles: v.array(v.string()), permissions: v.array(v.string()) });
export type AccessView = Infer<typeof accessView>;

export const roleTableView = v.array(v.object({ role: v.string(), permissions: v.array(v.string()) }));
export type RoleTableView = Infer<typeof roleTableView>;

/** The caller's own roles and the permissions they grant. */
export function accessOf(user: AuthUser): AccessView {
  return { roles: [...user.roles].sort(), permissions: permissionsOf(user) };
}

/** Every role and its permissions: for administrators (access:read). */
export function roleTable(): RoleTableView {
  return Object.entries(ROLE_PERMISSIONS)
    .map(([role, permissions]) => ({ role, permissions: [...permissions] }))
    .sort((left, right) => (left.role < right.role ? -1 : 1));
}
