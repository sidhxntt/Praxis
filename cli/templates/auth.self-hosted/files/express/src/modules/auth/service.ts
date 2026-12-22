import bcrypt from "bcryptjs";
import {
  signAccessToken,
  signRefreshToken,
  verifyRefreshToken,
  type AuthConfig,
  type Principal,
} from "../../http/middleware/auth.js";
import { EmailTakenError, InvalidCredentialsError, InvalidRefreshTokenError, UserNotFoundError } from "./errors.js";
import type { RevocationsRepository, UsersRepository } from "./repository.js";
import type { AuthSession, LoginInput, PublicUser, RefreshInput, RegisterInput, TokenPair } from "./schemas.js";

/** bcrypt work factor: about a quarter of a second per hash on current hardware. */
export const BCRYPT_COST = 12;
/** Rows of expired tokens leave the revocation list at most this often (per process). */
const PURGE_INTERVAL_MS = 60 * 60 * 1000;

export interface AuthServiceDependencies {
  users: UsersRepository;
  revocations: RevocationsRepository;
  config: AuthConfig;
  /** bcrypt cost; lower it only in tests. */
  cost?: number;
  /** The clock; tests move it. */
  now?: () => Date;
}

/**
 * Business rules of sign-up, sign-in, token refresh and revocation, and the
 * current user. Knows nothing about HTTP. The refresh rules are the Gin
 * stack's: a refresh token works once (the exchange revokes it), and a
 * revoked one is refused.
 */
export function createAuthService({ users, revocations, config, cost = BCRYPT_COST, now = () => new Date() }: AuthServiceDependencies) {
  // Compared when the email is unknown, so a login takes as long whether or not the account exists.
  let decoy: Promise<string> | undefined;
  const decoyHash = () => (decoy ??= bcrypt.hash("praxis-decoy-password", cost));
  let lastPurge = 0;

  const principal = (user: PublicUser): Principal => ({ id: user.id, email: user.email });
  const session = (user: PublicUser): AuthSession => ({
    user: { id: user.id, email: user.email },
    token: signAccessToken(config, principal(user)),
    refresh: signRefreshToken(config, principal(user)),
  });

  async function purgeExpired(): Promise<void> {
    const at = now();
    if (at.getTime() - lastPurge < PURGE_INTERVAL_MS) return;
    lastPurge = at.getTime();
    await revocations.purgeExpired(at);
  }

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

    /**
     * Exchanges a refresh token for a new pair, exactly once: the revocation
     * insert decides, so of two requests with the same token only one wins.
     */
    async refresh(input: RefreshInput): Promise<TokenPair> {
      const claims = verifyRefreshToken(config, input.refresh);
      if (!claims) throw new InvalidRefreshTokenError();
      if (!(await revocations.revoke(claims.id, claims.expiresAt))) throw new InvalidRefreshTokenError();
      await purgeExpired();
      // The account may have been deleted since the token was issued.
      const user = await users.findById(claims.principal.id);
      if (!user) throw new InvalidRefreshTokenError();
      return { access: signAccessToken(config, principal(user)), refresh: signRefreshToken(config, principal(user)) };
    },

    /** Revokes a refresh token (sign out). Revoking one that is already revoked succeeds. */
    async revoke(input: RefreshInput): Promise<void> {
      const claims = verifyRefreshToken(config, input.refresh);
      if (!claims) throw new InvalidRefreshTokenError();
      await revocations.revoke(claims.id, claims.expiresAt);
      await purgeExpired();
    },

    async me(caller: Principal): Promise<PublicUser> {
      const user = await users.findById(caller.id);
      if (!user) throw new UserNotFoundError();
      return { id: user.id, email: user.email };
    },
  };
}

export type AuthService = ReturnType<typeof createAuthService>;
