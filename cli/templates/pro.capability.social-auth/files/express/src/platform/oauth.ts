import { createHash } from "node:crypto";
import * as oauth from "oauth4webapi";
import type { SocialConfig, SocialProviderName } from "../config/social.js";

/**
 * The OAuth 2.0 providers social sign-in talks to, through oauth4webapi: the
 * authorization URL the browser is sent to, and the code exchange and profile
 * read when it comes back. Every provider uses PKCE (S256). Every request to a
 * provider (token, profile, emails) has a timeout. Only https endpoints are
 * allowed, except for the `endpoints` override tests use. Nothing here keeps a
 * connection open, so the adapter has nothing to start or stop.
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

/** The issuer oauth4webapi checks an ID token (Google's) against. */
const ISSUERS: Readonly<Record<SocialProviderName, string>> = {
  github: "https://github.com",
  google: "https://accounts.google.com",
};

/**
 * How the client authenticates at the token endpoint: GitHub documents the
 * client ID and secret as form parameters (client_secret_post); Google takes
 * HTTP Basic (client_secret_basic, form-encoded as RFC 6749 section 2.3.1 asks).
 */
const CLIENT_AUTH: Readonly<Record<SocialProviderName, (secret: string) => oauth.ClientAuth>> = {
  github: oauth.ClientSecretPost,
  google: oauth.ClientSecretBasic,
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
  /**
   * Endpoint overrides, for tests against a local stand-in for a provider. An
   * overridden provider may use plain http; the real endpoints are https only.
   */
  endpoints?: Partial<Record<SocialProviderName, ProviderEndpoints>>;
  /** Sent as User-Agent, which GitHub's API requires. */
  userAgent?: string;
  /** Longest wait for each request to a provider: the code exchange, the profile and the emails. */
  timeoutMs?: number;
}

/** What a provider's requests share: the User-Agent, the timeout, and whether http is allowed. */
interface RequestSettings {
  userAgent: string;
  timeoutMs: number;
  allowHttp: boolean;
}

/** The enabled providers (those with a client ID and secret), by name. */
export function createOAuthProviders(
  config: SocialConfig["providers"],
  options: OAuthProviderOptions = {},
): ReadonlyMap<SocialProviderName, OAuthProvider> {
  const providers = new Map<SocialProviderName, OAuthProvider>();
  for (const [name, settings] of Object.entries(config) as Array<
    [SocialProviderName, NonNullable<SocialConfig["providers"][SocialProviderName]>]
  >) {
    const override = options.endpoints?.[name];
    const endpoints = override ?? PROVIDER_ENDPOINTS[name];
    const request: RequestSettings = {
      userAgent: options.userAgent ?? "praxis-api",
      timeoutMs: options.timeoutMs ?? 10_000,
      allowHttp: override !== undefined,
    };
    const server: oauth.AuthorizationServer = {
      issuer: ISSUERS[name],
      authorization_endpoint: endpoints.authorization,
      token_endpoint: endpoints.token,
    };
    const client: oauth.Client = { client_id: settings.clientId };
    const clientAuth = CLIENT_AUTH[name](settings.clientSecret);
    const getJson = (url: string, accessToken: string) => fetchJson(url, accessToken, request);
    providers.set(name, {
      name,
      authorizationUrl(state, codeVerifier) {
        const url = new URL(endpoints.authorization);
        url.searchParams.set("response_type", "code");
        url.searchParams.set("client_id", settings.clientId);
        url.searchParams.set("redirect_uri", settings.callbackUrl);
        url.searchParams.set("scope", SCOPES[name].join(" "));
        url.searchParams.set("state", state);
        url.searchParams.set("code_challenge", pkceChallenge(codeVerifier));
        url.searchParams.set("code_challenge_method", "S256");
        return url;
      },
      async identify(code, codeVerifier) {
        const accessToken = await exchange({ server, client, clientAuth, redirectUri: settings.callbackUrl, code, codeVerifier, request });
        return name === "github" ? githubIdentity(endpoints, accessToken, getJson) : googleIdentity(endpoints, accessToken, getJson);
      },
    });
  }
  return providers;
}

/** The PKCE S256 code challenge: BASE64URL(SHA-256(verifier)) (RFC 7636 section 4.2). */
export function pkceChallenge(codeVerifier: string): string {
  return createHash("sha256").update(codeVerifier, "ascii").digest("base64url");
}

interface Exchange {
  server: oauth.AuthorizationServer;
  client: oauth.Client;
  clientAuth: oauth.ClientAuth;
  redirectUri: string;
  code: string;
  codeVerifier: string;
  request: RequestSettings;
}

/** The authorization-code grant with the PKCE verifier; resolves to the access token. */
async function exchange({ server, client, clientAuth, redirectUri, code, codeVerifier, request }: Exchange): Promise<string> {
  // The service has already matched the callback's state to the sealed one (constant time).
  const callback = oauth.validateAuthResponse(server, client, new URLSearchParams({ code }), oauth.skipStateCheck);
  let response: Response;
  try {
    response = await oauth.authorizationCodeGrantRequest(server, client, clientAuth, callback, redirectUri, codeVerifier, {
      headers: { "user-agent": request.userAgent },
      signal: AbortSignal.timeout(request.timeoutMs),
      // Only for an `endpoints` override (a local stand-in in tests): the real token endpoints are https.
      [oauth.allowInsecureRequests]: request.allowHttp,
    });
  } catch (error) {
    throw new OAuthUnavailableError("the provider's token endpoint could not be reached", { cause: error });
  }
  try {
    // GitHub answers a bad or reused code with 200 and { "error": "bad_verification_code" }.
    if (response.status === 200) {
      const error = record(
        await response
          .clone()
          .json()
          .catch(() => undefined),
      ).error;
      if (typeof error === "string") {
        await response.body?.cancel();
        throw new OAuthRejectedError(`the provider refused the code (${error})`);
      }
    }
    const tokens = await oauth.processAuthorizationCodeResponse(server, client, response);
    return tokens.access_token;
  } catch (error) {
    if (error instanceof OAuthRejectedError) throw error;
    if (error instanceof oauth.ResponseBodyError)
      throw new OAuthRejectedError(`the provider refused the code (${error.error})`, { cause: error });
    if (error instanceof oauth.WWWAuthenticateChallengeError) {
      throw new OAuthRejectedError(`the provider refused the client credentials (${error.status})`, { cause: error });
    }
    throw new OAuthUnavailableError("the provider's token endpoint answered unexpectedly", { cause: error });
  }
}

type GetJson = (url: string, accessToken: string) => Promise<unknown>;

async function fetchJson(url: string, accessToken: string, request: RequestSettings): Promise<unknown> {
  if (new URL(url).protocol !== "https:" && !request.allowHttp) {
    throw new OAuthUnavailableError(`${new URL(url).host} is not an https endpoint`);
  }
  let response: Response;
  try {
    response = await fetch(url, {
      headers: {
        Accept: "application/json",
        Authorization: `Bearer ${accessToken}`,
        "User-Agent": request.userAgent,
      },
      signal: AbortSignal.timeout(request.timeoutMs),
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
  typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};

async function githubIdentity(endpoints: ProviderEndpoints, accessToken: string, getJson: GetJson): Promise<SocialIdentity> {
  const profile = record(await getJson(endpoints.profile, accessToken));
  if (typeof profile.id !== "number" && typeof profile.id !== "string")
    throw new OAuthUnavailableError("GitHub returned a profile without an id");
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
