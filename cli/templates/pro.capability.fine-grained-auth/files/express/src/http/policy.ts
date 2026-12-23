import { AbilityBuilder, createMongoAbility, subject, type ForcedSubject, type MongoAbility } from "@casl/ability";

/**
 * The access policy: what each role, and every signed-in user, may do. It is
 * the one place permissions are decided; src/http/middleware/authorize.ts
 * enforces it on routes, and services check single objects with
 * `abilityOf(response).can(action, subject(...))`.
 *
 * To add a permission, add its subject below and a rule in defineAbilityFor:
 *
 *   type OrderSubject = ForcedSubject<"Order"> & { ownerId: string };
 *   can(["read", "update"], "Order", { ownerId: actor.id });   // their own orders
 *
 * Rules are allow-lists: anything no rule grants is refused.
 */

/**
 * Roles a user can hold (the user_roles table). `admin` may do everything.
 * A new role also goes in openapi/openapi.yaml: the RoleName and UserRoles
 * enums, and UserRoles.roles maxItems (one per role).
 */
export const ROLES = ["admin"] as const;
export type Role = (typeof ROLES)[number];

/** `manage` is CASL's wildcard action: every action. */
export type Action = "manage" | "create" | "read" | "update" | "delete";

/** One user's role assignments; per object, the user they belong to. */
export type UserRoleSubject = ForcedSubject<"UserRole"> & { userId: string };

/** What permissions are about. `all` is CASL's wildcard subject. */
export type Subjects = "all" | "Admin" | "UserRole" | UserRoleSubject;

export type AppAbility = MongoAbility<[Action, Subjects]>;

/** Who is asking: the signed-in user and the roles they hold now. */
export interface Actor {
  id: string;
  roles: readonly string[];
}

export function defineAbilityFor(actor: Actor): AppAbility {
  const { can, build } = new AbilityBuilder<AppAbility>(createMongoAbility);
  // Every signed-in user may read their own role assignments.
  can("read", "UserRole", { userId: actor.id });
  if (actor.roles.includes("admin")) can("manage", "all");
  return build();
}

/** The role assignments of one user, as a subject a rule's conditions are checked against. */
export function userRoles(userId: string): UserRoleSubject {
  return subject("UserRole", { userId });
}
