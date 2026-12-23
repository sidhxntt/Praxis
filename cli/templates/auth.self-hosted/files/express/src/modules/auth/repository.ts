import type { Database } from "../../platform/database.js";

/**
 * Data access for the auth module: the only file of the module that touches
 * the database (the `users` table, model User, and `revoked_tokens`, model
 * RevokedToken, in prisma/schema.prisma).
 */

/** The database the module needs; src/http/router.ts passes the Prisma client. */
export type UsersDatabase = Pick<Database, "user" | "revokedToken">;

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

/**
 * The revocation list of refresh tokens, by token id (jti). A row is kept
 * until the token would have expired anyway.
 */
export function createRevocationsRepository(db: UsersDatabase) {
  return {
    /**
     * Puts the token on the list and reports whether this call did (true) or
     * it was there already (false). One INSERT … ON CONFLICT DO NOTHING, so of
     * two concurrent calls for one token exactly one gets true.
     */
    async revoke(id: string, expiresAt: Date): Promise<boolean> {
      const { count } = await db.revokedToken.createMany({ data: [{ jti: id, expiresAt }], skipDuplicates: true });
      return count === 1;
    },

    /** Deletes the rows of tokens that have expired: they are refused without the list. */
    async purgeExpired(now: Date): Promise<number> {
      const { count } = await db.revokedToken.deleteMany({ where: { expiresAt: { lt: now } } });
      return count;
    },
  };
}

export type UsersRepository = ReturnType<typeof createUsersRepository>;
export type RevocationsRepository = ReturnType<typeof createRevocationsRepository>;

/** Prisma's P2002: a unique constraint (here, users.email) refused the row. */
function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "P2002";
}
