import { ArcticFetchError, CodeChallengeMethod, OAuth2Client, OAuth2RequestError, type OAuth2Tokens } from "arctic";
import type { SocialConfig, SocialProviderName } from "../config/social.js";

/**
 * The OAuth 2.0 providers social sign-in talks to (arctic's OAuth2Client):
 * the authorization URL the browser is sent to, and the code exchange and
 * profile read when it comes back. Every provider uses PKCE (S256). Nothing
 * here keeps a connection open, so the adapter has nothing to start or stop.
 */

export interface ProviderEndpoints {
  authorization: string;
  token: string;
  /** The user's profile, read with the access token. */
  profile: string;
  /** GitHub only: the user's email addresses, for the primary verified one. */
  emails?: string;
}

export const PROVIDER_ENDPOINTS: Readonly<Record<SocialProviderName, ProviderEndpoints>> = {
  github: {
    authorization: "https://github.com/login/oauth/authorize",
    token: "https://github.com/login/oauth/access_token",
    profile: "https://api.github.com/user",
    emails: "https://api.github.com/user/emails",
  },
  google: {
    authorization: "https://accounts.google.com/o/oauth2/v2/auth",
    token: "https://oauth2.googleapis.com/token",
    profile: "https://openidconnect.googleapis.com/v1/userinfo",
  },
};

const SCOPES: Readonly<Record<SocialProviderName, string[]>> = {
  github: ["read:user", "user:email"],
  google: ["openid", "email", "profile"],
};

/** Who the provider says signed in. */
export interface SocialIdentity {
  provider: SocialProviderName;
  /** The provider's stable user id (never the email, which can change hands). */
  subject: string;
  /** The user's verified email at the provider, or null when it has none. */
  email: string | null;
}

export interface OAuthProvider {
  name: SocialProviderName;
  /** Where to send the browser; `state` and `codeVerifier` come back to identify(). */
  authorizationUrl(state: string, codeVerifier: string): URL;
  /** Exchanges the code the provider returned and reads the user's identity. */
  identify(code: string, codeVerifier: string): Promise<SocialIdentity>;
}

/** The provider refused the code or the token (an expired or forged code, a revoked app). */
export class OAuthRejectedError extends Error {
  override name = "OAuthRejectedError";
}

/** The provider could not be reached or answered something unexpected. */
export class OAuthUnavailableError extends Error {
  override name = "OAuthUnavailableError";
}

export interface OAuthProviderOptions {
  /** Endpoint overrides, for tests against a local stand-in for a provider. */
  endpoints?: Partial<Record<SocialProviderName, ProviderEndpoints>>;
  /** Sent as User-Agent, which GitHub's API requires. */
  userAgent?: string;
  /** Longest wait for a profile request. */
  timeoutMs?: number;
}

/** The enabled providers (those with a client ID and secret), by name. */
export function createOAuthProviders(
  config: SocialConfig["providers"],
  options: OAuthProviderOptions = {},
): ReadonlyMap<SocialProviderName, OAuthProvider> {
  const providers = new Map<SocialProviderName, OAuthProvider>();
  for (const [name, settings] of Object.entries(config) as Array<[SocialProviderName, NonNullable<SocialConfig["providers"][SocialProviderName]>]>) {
    const endpoints = options.endpoints?.[name] ?? PROVIDER_ENDPOINTS[name];
    const client = new OAuth2Client(settings.clientId, settings.clientSecret, settings.callbackUrl);
    const getJson = (url: string, accessToken: string) => fetchJson(url, accessToken, options);
    providers.set(name, {
      name,
      authorizationUrl: (state, codeVerifier) =>
        client.createAuthorizationURLWithPKCE(endpoints.authorization, state, CodeChallengeMethod.S256, codeVerifier, SCOPES[name]),
      async identify(code, codeVerifier) {
        const accessToken = await exchange(() => client.validateAuthorizationCode(endpoints.token, code, codeVerifier));
        return name === "github"
          ? githubIdentity(endpoints, accessToken, getJson)
          : googleIdentity(endpoints, accessToken, getJson);
      },
    });
  }
  return providers;
}

async function exchange(validate: () => Promise<OAuth2Tokens>): Promise<string> {
  let tokens: OAuth2Tokens;
  try {
    tokens = await validate();
  } catch (error) {
    if (error instanceof OAuth2RequestError) throw new OAuthRejectedError(`the provider refused the code (${error.code})`, { cause: error });
    if (error instanceof ArcticFetchError) throw new OAuthUnavailableError("the provider's token endpoint could not be reached", { cause: error });
    throw new OAuthUnavailableError("the provider's token endpoint answered unexpectedly", { cause: error });
  }
  // GitHub answers a bad or reused code with 200 and { "error": "bad_verification_code" }.
  const error = record(tokens.data).error;
  if (typeof error === "string") throw new OAuthRejectedError(`the provider refused the code (${error})`);
  try {
    return tokens.accessToken();
  } catch (cause) {
    throw new OAuthUnavailableError("the provider's token response has no access token", { cause });
  }
}

type GetJson = (url: string, accessToken: string) => Promise<unknown>;

async function fetchJson(url: string, accessToken: string, options: OAuthProviderOptions): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${accessToken}`,
        "User-Agent": options.userAgent ?? "praxis-api",
      },
      signal: AbortSignal.timeout(options.timeoutMs ?? 10_000),
    });
  } catch (error) {
    throw new OAuthUnavailableError(`${new URL(url).host} could not be reached`, { cause: error });
  }
  if (response.status === 401 || response.status === 403) {
    await response.body?.cancel();
    throw new OAuthRejectedError(`${new URL(url).host} refused the access token (${response.status})`);
  }
  if (!response.ok) {
    await response.body?.cancel();
    throw new OAuthUnavailableError(`${new URL(url).host} answered ${response.status}`);
  }
  try {
    return await response.json();
  } catch (error) {
    throw new OAuthUnavailableError(`${new URL(url).host} answered with something other than JSON`, { cause: error });
  }
}

const record = (value: unknown): Record<string, unknown> =>
  (typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {});

async function githubIdentity(endpoints: ProviderEndpoints, accessToken: string, getJson: GetJson): Promise<SocialIdentity> {
  const profile = record(await getJson(endpoints.profile, accessToken));
  if (typeof profile.id !== "number" && typeof profile.id !== "string") throw new OAuthUnavailableError("GitHub returned a profile without an id");
  // /user shows only a public email; /user/emails says which address is primary and verified.
  const emails = endpoints.emails ? await getJson(endpoints.emails, accessToken) : [];
  const primary = (Array.isArray(emails) ? emails : []).map(record).find((entry) => entry.primary === true && entry.verified === true);
  return { provider: "github", subject: String(profile.id), email: typeof primary?.email === "string" ? primary.email : null };
}

async function googleIdentity(endpoints: ProviderEndpoints, accessToken: string, getJson: GetJson): Promise<SocialIdentity> {
  const profile = record(await getJson(endpoints.profile, accessToken));
  if (typeof profile.sub !== "string") throw new OAuthUnavailableError("Google returned a profile without a subject");
  return {
    provider: "google",
    subject: profile.sub,
    email: profile.email_verified === true && typeof profile.email === "string" ? profile.email : null,
  };
}
