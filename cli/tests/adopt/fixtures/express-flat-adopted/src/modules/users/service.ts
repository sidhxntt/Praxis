import { EmailTakenError } from "./errors.js";
import type { UsersRepository } from "./repository.js";
import type { NewUser, User } from "./schemas.js";
// @praxis:imports

export function createUsersService({ users }: { users: UsersRepository }) {
  return {
    async list(): Promise<User[]> {
      return users.list();
    },

    async create(input: NewUser): Promise<User> {
      if (await users.emailExists(input.email)) throw new EmailTakenError();
      return users.create(input);
    },

    // @praxis:service
  };
}

export type UsersService = ReturnType<typeof createUsersService>;
