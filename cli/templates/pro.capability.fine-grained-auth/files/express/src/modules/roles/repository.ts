import type { Database } from "../../platform/database.js";

/**
 * Data access for role assignments: the only file of the roles module that
 * touches the database (the `user_roles` table, model UserRole in
 * prisma/schema.prisma). A user's rows are deleted with the user.
 */

/** The database the module needs; src/http/router.ts passes the Prisma client. */
export type RolesDatabase = Pick<Database, "userRole">;

export function createRolesRepository(db: RolesDatabase) {
  return {
    /** The roles a user holds, in name order; none for an unknown user. */
    async rolesOf(userId: string): Promise<string[]> {
      const rows = await db.userRole.findMany({ where: { userId }, select: { role: true }, orderBy: { role: "asc" } });
      return rows.map((row) => row.role);
    },

    /** Grants a role (a role already held stays as it is); false when the user does not exist. */
    async grant(userId: string, role: string): Promise<boolean> {
      try {
        // INSERT ... ON CONFLICT DO NOTHING: concurrent grants of the same role both succeed.
        await db.userRole.createMany({ data: [{ userId, role }], skipDuplicates: true });
        return true;
      } catch (error) {
        if (isForeignKeyViolation(error)) return false;
        throw error;
      }
    },

    /** Revokes a role; revoking one the user does not hold changes nothing. */
    async revoke(userId: string, role: string): Promise<void> {
      await db.userRole.deleteMany({ where: { userId, role } });
    },
  };
}

export type RolesRepository = ReturnType<typeof createRolesRepository>;

/** Prisma's P2003: the foreign key to users refused the row (no such user). */
function isForeignKeyViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2003";
}
