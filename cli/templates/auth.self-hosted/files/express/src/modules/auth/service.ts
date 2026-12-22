import bcrypt from "bcryptjs";
import { signAccessToken, type AuthConfig, type Principal } from "../../http/middleware/auth.js";
import { EmailTakenError, InvalidCredentialsError, UserNotFoundError } from "./errors.js";
import type { UsersRepository } from "./repository.js";
import type { AuthSession, LoginInput, PublicUser, RegisterInput } from "./schemas.js";

/** bcrypt work factor: about a quarter of a second per hash on current hardware. */
export const BCRYPT_COST = 12;

export interface AuthServiceDependencies {
  users: UsersRepository;
  config: AuthConfig;
  /** bcrypt cost; lower it only in tests. */
  cost?: number;
}

/** Business rules of sign-up, sign-in and the current user. Knows nothing about HTTP. */
export function createAuthService({ users, config, cost = BCRYPT_COST }: AuthServiceDependencies) {
  // Compared when the email is unknown, so a login takes as long whether or not the account exists.
  let decoy: Promise<string> | undefined;
  const decoyHash = () => (decoy ??= bcrypt.hash("praxis-decoy-password", cost));

  const session = (user: PublicUser): AuthSession => ({
    user: { id: user.id, email: user.email },
    token: signAccessToken(config, { id: user.id, email: user.email }),
  });

  return {
    async register(input: RegisterInput): Promise<AuthSession> {
      const created = await users.create(input.email, await bcrypt.hash(input.password, cost));
      if (!created) throw new EmailTakenError();
      return session(created);
    },

    async login(input: LoginInput): Promise<AuthSession> {
      const user = await users.findByEmail(input.email);
      const matches = await bcrypt.compare(input.password, user?.passwordHash ?? await decoyHash());
      if (!user || !matches) throw new InvalidCredentialsError();
      return session(user);
    },

    async me(principal: Principal): Promise<PublicUser> {
      const user = await users.findById(principal.id);
      if (!user) throw new UserNotFoundError();
      return { id: user.id, email: user.email };
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
