import type { Database } from "../../platform/database.js";

/**
 * Data access for users: the only file of the auth module that touches the
 * database (the `users` table, model User in prisma/schema.prisma).
 */

/** The database the module needs; src/http/router.ts passes the Prisma client. */
export type UsersDatabase = Pick<Database, "user">;

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
}

const COLUMNS = { id: true, email: true, passwordHash: true } as const;

export function createUsersRepository(db: UsersDatabase) {
  return {
    findByEmail(email: string): Promise<UserRecord | null> {
      return db.user.findUnique({ where: { email }, select: COLUMNS });
    },

    findById(id: string): Promise<UserRecord | null> {
      return db.user.findUnique({ where: { id }, select: COLUMNS });
    },

    /** Creates the user, or returns undefined when the email is already taken. */
    async create(email: string, passwordHash: string): Promise<UserRecord | undefined> {
      try {
        return await db.user.create({ data: { email, passwordHash }, select: COLUMNS });
      } catch (error) {
        if (isUniqueViolation(error)) return undefined;
        throw error;
      }
    },
  };
}

export type UsersRepository = ReturnType<typeof createUsersRepository>;

/** Prisma's P2002: a unique constraint (here, users.email) refused the row. */
function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";
}
