import jwt from "jsonwebtoken";
import { UnknownUserError } from "./errors.js";
import type { AuthRepository } from "./repository.js";
import { tokenSchema } from "./schemas.js";
// @praxis:imports

/** Signing in, and who a token belongs to. */
export function createAuthService({ users, secret }: { users: AuthRepository; secret: string }) {
  return {
    async signIn(email: string): Promise<string> {
      const id = await users.idByEmail(email);
      if (id === undefined) throw new UnknownUserError();
      return jwt.sign({ id }, secret, { expiresIn: "1h" });
    },

    userOf(token: string): number | undefined {
      try {
        return tokenSchema.parse(jwt.verify(token, secret)).id;
      } catch {
        return undefined;
      }
    },

    // @praxis:service
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
