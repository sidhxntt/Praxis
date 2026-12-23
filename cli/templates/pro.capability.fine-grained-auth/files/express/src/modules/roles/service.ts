import { assertCan } from "../../http/middleware/authorize.js";
import { userRoles, type AppAbility, type Role } from "../../http/policy.js";
import { RoleUserNotFoundError } from "./errors.js";
import type { RolesRepository } from "./repository.js";
import type { UserRoles } from "./schemas.js";

/**
 * Business rules of role assignments. Every operation is checked against the
 * caller's ability for that user's assignments (src/http/policy.ts): a user
 * reads their own, an admin reads and changes anyone's. Knows nothing about HTTP.
 */
export function createRolesService({ roles }: { roles: RolesRepository }) {
  const current = async (userId: string): Promise<UserRoles> => ({ userId, roles: await roles.rolesOf(userId) });

  return {
    /** The roles a user holds now; the authorizer reads them on every request. */
    rolesOf: (userId: string): Promise<string[]> => roles.rolesOf(userId),

    async list(ability: AppAbility, userId: string): Promise<UserRoles> {
      assertCan(ability, "read", userRoles(userId));
      return current(userId);
    },

    async grant(ability: AppAbility, userId: string, role: Role): Promise<UserRoles> {
      assertCan(ability, "update", userRoles(userId));
      if (!(await roles.grant(userId, role))) throw new RoleUserNotFoundError();
      return current(userId);
    },

    async revoke(ability: AppAbility, userId: string, role: Role): Promise<UserRoles> {
      assertCan(ability, "update", userRoles(userId));
      await roles.revoke(userId, role);
      return current(userId);
    },
  };
}

export type RolesService = ReturnType<typeof createRolesService>;
