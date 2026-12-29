import type { Database } from "../../platform/database.js";
import type { NewUser, User } from "./schemas.js";

export type UsersDatabase = Pick<Database, "user">;

const select = { id: true, email: true, name: true } as const;

export function createUsersRepository(db: UsersDatabase) {
  return {
    list: (): Promise<User[]> => db.user.findMany({ orderBy: { id: "asc" }, select }),
    emailExists: async (email: string): Promise<boolean> => (await db.user.findUnique({ where: { email }, select: { id: true } })) !== null,
    create: (data: NewUser): Promise<User> => db.user.create({ data, select }),
  };
}

export type UsersRepository = ReturnType<typeof createUsersRepository>;
