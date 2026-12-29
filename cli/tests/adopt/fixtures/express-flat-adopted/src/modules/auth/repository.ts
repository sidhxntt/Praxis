import type { Database } from "../../platform/database.js";

export type AuthDatabase = Pick<Database, "user">;

export function createAuthRepository(db: AuthDatabase) {
  return {
    async idByEmail(email: string): Promise<number | undefined> {
      return (await db.user.findUnique({ where: { email }, select: { id: true } }))?.id;
    },
  };
}

export type AuthRepository = ReturnType<typeof createAuthRepository>;
