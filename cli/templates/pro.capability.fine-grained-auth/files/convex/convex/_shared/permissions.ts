// Fine-grained permissions (fine-grained-auth): which role may do what.
//
// A caller's roles come from the token's `roles` (or `role`) claim, which the
// auth provider sets: a Clerk session token claim, or a custom claim of any
// OIDC provider (docs/operations/manual-setup.md). Feature code checks a
// permission, never a role name, so a role can change without touching code:
//
//   const user = await requirePermission(ctx, "notes:moderate");
//
// requirePermission is an auth helper: call it first in a public function,
// in place of requireUser (ESLint's praxis/function-contract accepts it).
import { requireUser, type AuthUser } from "./auth";
import { forbidden } from "./errors";
import { requestIdOf } from "./observability";

/** Every permission, and the roles that hold it. Change access here, in one place. */
export const ROLE_PERMISSIONS = {
  admin: ["access:read", "notes:moderate"],
  moderator: ["notes:moderate"],
  member: [],
} as const satisfies Record<string, readonly string[]>;

export type Role = keyof typeof ROLE_PERMISSIONS;
export type Permission = (typeof ROLE_PERMISSIONS)[Role][number];

type CallerCtx = Parameters<typeof requireUser>[0];

/** The permissions a caller's roles grant; roles this file does not know grant none. */
export function permissionsOf(user: Pick<AuthUser, "roles">): Permission[] {
  const granted = new Set<Permission>();
  for (const role of user.roles) {
    const permissions = (ROLE_PERMISSIONS as Record<string, readonly Permission[]>)[role];
    for (const permission of permissions ?? []) granted.add(permission);
  }
  return [...granted].sort();
}

export function hasPermission(user: Pick<AuthUser, "roles">, permission: Permission): boolean {
  return permissionsOf(user).includes(permission);
}

/** The signed-in caller if one of their roles grants `permission`; forbidden otherwise. */
export async function requirePermission(ctx: CallerCtx, permission: Permission): Promise<AuthUser> {
  const user = await requireUser(ctx);
  if (!hasPermission(user, permission)) throw forbidden().withRequestId(await requestIdOf(ctx));
  return user;
}
