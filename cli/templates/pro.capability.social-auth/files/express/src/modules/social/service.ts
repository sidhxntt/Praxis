import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import type { SocialProviderName } from "../../config/social.js";
import { OAuthRejectedError, OAuthUnavailableError, type OAuthProvider, type SocialIdentity } from "../../platform/oauth.js";
import { ProviderUnavailableError, SocialSignInFailedError, UnknownProviderError } from "./errors.js";
import type { CallbackQuery } from "./schemas.js";

/**
 * Business rules of social sign-in (OAuth 2.0 authorization code with PKCE).
 * Knows nothing about HTTP: routes.ts moves the sealed state in and out of a
 * cookie.
 *
 * start: the server generates the state and the PKCE verifier (a state in the
 * request is never used, so another site cannot pre-seed one: login CSRF) and
 * seals them, with the provider and an expiry, into a value signed with
 * SESSION_SECRET.
 * finish: the callback is accepted only with that sealed value, unexpired, for
 * the same provider and with the same state; only then is the code exchanged.
 */

/** How long a started sign-in may take to come back. */
export const STATE_TTL_SECONDS = 600;

interface SealedState {
  provider: string;
  state: string;
  verifier: string;
  /** Epoch milliseconds. */
  expiresAt: number;
}

export interface SocialServiceDependencies {
  providers: ReadonlyMap<SocialProviderName, OAuthProvider>;
  sessionSecret: string;
  now?: () => number;
}

export function createSocialService({ providers, sessionSecret, now = Date.now }: SocialServiceDependencies) {
  const sign = (payload: string) => createHmac("sha256", sessionSecret).update(payload).digest("base64url");

  const seal = (value: SealedState): string => {
    const payload = Buffer.from(JSON.stringify(value)).toString("base64url");
    return `${payload}.${sign(payload)}`;
  };

  const unseal = (sealed: string | undefined): SealedState | undefined => {
    const [payload, signature, extra] = (sealed ?? "").split(".");
    if (!payload || !signature || extra !== undefined || !safeEqual(signature, sign(payload))) return undefined;
    try {
      const value = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Partial<SealedState>;
      if (
        typeof value.provider !== "string" ||
        typeof value.state !== "string" ||
        typeof value.verifier !== "string" ||
        typeof value.expiresAt !== "number"
      )
        return undefined;
      return value as SealedState;
    } catch {
      return undefined;
    }
  };

  const provider = (name: string): OAuthProvider => {
    const found = providers.get(name as SocialProviderName);
    if (!found) throw new UnknownProviderError();
    return found;
  };

  return {
    /** Begins a sign-in: where to send the browser, and the sealed state to keep until the callback. */
    start(name: string): { location: string; sealedState: string } {
      const chosen = provider(name);
      const state = randomToken();
      const verifier = randomToken();
      return {
        location: chosen.authorizationUrl(state, verifier).toString(),
        sealedState: seal({ provider: chosen.name, state, verifier, expiresAt: now() + STATE_TTL_SECONDS * 1000 }),
      };
    },

    /** Completes a sign-in from the callback's query and the sealed state start() returned. */
    async finish(name: string, query: CallbackQuery, sealedState: string | undefined): Promise<SocialIdentity> {
      const chosen = provider(name);
      const started = unseal(sealedState);
      if (
        !started ||
        started.provider !== chosen.name ||
        started.expiresAt <= now() ||
        !query.state ||
        !safeEqual(query.state, started.state)
      ) {
        throw new SocialSignInFailedError("This sign-in was not started here or has expired. Start it again.");
      }
      if (query.error) throw new SocialSignInFailedError(`The provider did not sign you in (${query.error}).`);
      if (!query.code) throw new SocialSignInFailedError("The provider returned no authorization code.");
      try {
        return await chosen.identify(query.code, started.verifier);
      } catch (error) {
        if (error instanceof OAuthRejectedError)
          throw new SocialSignInFailedError("The provider did not confirm the sign-in. Start it again.");
        if (error instanceof OAuthUnavailableError) throw new ProviderUnavailableError({ cause: error });
        throw error;
      }
    },
  };
}

export type SocialService = ReturnType<typeof createSocialService>;

/** 32 random bytes, URL-safe: the state and the PKCE verifier (43 characters, as RFC 7636 asks). */
function randomToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Constant-time comparison of two strings. */
function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
