import { randomBytes } from "node:crypto";

/**
 * Social sign-in settings (src/modules/social, src/platform/oauth.ts), read
 * from the variables src/config/index.ts declares. A provider is enabled when
 * its client ID and secret are both set.
 *
 * - SESSION_SECRET signs the short-lived cookie that carries the sign-in state.
 *   Outside development it is required; whenever it is set it must have at
 *   least 32 characters. In development an unset secret is replaced by a
 *   random one for this process.
 * - Production needs at least one provider, and each enabled provider's
 *   callback URL set explicitly: https, or http on a loopback host (the local
 *   Compose stack runs in production mode on localhost).
 */

export const SOCIAL_PROVIDERS = ["github", "google"] as const;
export type SocialProviderName = (typeof SOCIAL_PROVIDERS)[number];

/** Secrets shorter than this are refused (the same rule as the other signing keys). */
export const MIN_SESSION_SECRET_LENGTH = 32;

export interface SocialProviderConfig {
  clientId: string;
  clientSecret: string;
  /** Where the provider sends the browser back: this API's /api/v1/auth/social/<provider>/callback. */
  callbackUrl: string;
}

export interface SocialConfig {
  /** Signs the sign-in state cookie (HMAC-SHA256). */
  sessionSecret: string;
  /** The state cookie is Secure (HTTPS only) in production. */
  secureCookies: boolean;
  providers: Partial<Record<SocialProviderName, SocialProviderConfig>>;
}

export interface SocialEnvironment {
  NODE_ENV: "development" | "test" | "production";
  PORT?: number | undefined;
  SESSION_SECRET?: string | undefined;
  OAUTH_GITHUB_CLIENT_ID?: string | undefined;
  OAUTH_GITHUB_CLIENT_SECRET?: string | undefined;
  OAUTH_GITHUB_CALLBACK_URL?: string | undefined;
  OAUTH_GOOGLE_CLIENT_ID?: string | undefined;
  OAUTH_GOOGLE_CLIENT_SECRET?: string | undefined;
  OAUTH_GOOGLE_CALLBACK_URL?: string | undefined;
}

/** Stops loading the configuration with the variable at fault (src/config/index.ts throws ConfigError). */
export type ConfigFailure = (key: string, detail: string) => never;

const LOOPBACK_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

export function readSocialConfig(env: SocialEnvironment, fail: ConfigFailure): SocialConfig {
  const production = env.NODE_ENV === "production";
  const providers: SocialConfig["providers"] = {};
  for (const name of SOCIAL_PROVIDERS) {
    const prefix = `OAUTH_${name.toUpperCase()}`;
    const key = (suffix: string) => `${prefix}_${suffix}` as keyof SocialEnvironment;
    const clientId = env[key("CLIENT_ID")] as string | undefined;
    const clientSecret = env[key("CLIENT_SECRET")] as string | undefined;
    const callback = env[key("CALLBACK_URL")] as string | undefined;
    if (!clientId && !clientSecret) continue;
    if (!clientId) fail(key("CLIENT_ID"), `is required when ${key("CLIENT_SECRET")} is set`);
    if (!clientSecret) fail(key("CLIENT_SECRET"), `is required when ${key("CLIENT_ID")} is set`);
    if (!callback && production) {
      fail(
        key("CALLBACK_URL"),
        `is required in production when ${key("CLIENT_ID")} is set: this API's https URL ending in /api/v1/auth/social/${name}/callback`,
      );
    }
    const callbackUrl = callback ?? `http://localhost:${env.PORT ?? 4000}/api/v1/auth/social/${name}/callback`;
    checkCallbackUrl(key("CALLBACK_URL"), callbackUrl, production, fail);
    providers[name] = { clientId, clientSecret, callbackUrl };
  }
  if (production && Object.keys(providers).length === 0) {
    fail(
      "OAUTH_GITHUB_CLIENT_ID",
      "or OAUTH_GOOGLE_CLIENT_ID (each with its secret) must be set in production: social sign-in is enabled but has no provider",
    );
  }
  return {
    sessionSecret: readSessionSecret(env, fail),
    secureCookies: production,
    providers,
  };
}

function readSessionSecret(env: SocialEnvironment, fail: ConfigFailure): string {
  const secret = env.SESSION_SECRET;
  if (!secret) {
    if (env.NODE_ENV === "development") return randomBytes(32).toString("base64url");
    fail(
      "SESSION_SECRET",
      `is required outside development: at least ${MIN_SESSION_SECRET_LENGTH} random characters, which sign the social sign-in state cookie`,
    );
  }
  if (secret.length < MIN_SESSION_SECRET_LENGTH) {
    fail("SESSION_SECRET", `must be at least ${MIN_SESSION_SECRET_LENGTH} characters (it has ${secret.length})`);
  }
  return secret;
}

function checkCallbackUrl(key: string, value: string, production: boolean, fail: ConfigFailure): void {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    fail(key, `must be an absolute URL such as https://api.example.com/api/v1/auth/social/<provider>/callback (received "${value}")`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") fail(key, "must be an http or https URL");
  if (production && url.protocol === "http:" && !LOOPBACK_HOSTS.has(url.hostname)) {
    fail(key, "must use https in production (http is accepted only on localhost)");
  }
}
