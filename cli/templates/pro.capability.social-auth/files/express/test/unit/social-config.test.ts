import { describe, expect, it } from "vitest";
import { ConfigError, loadConfig } from "../../src/config/index.js";
import { REQUIRED_TEST_ENV } from "../support/env.js";

// The shared test values configure GitHub; these tests start from no provider (blank is unset).
const noProvider = { OAUTH_GITHUB_CLIENT_ID: "", OAUTH_GITHUB_CLIENT_SECRET: "", OAUTH_GITHUB_CALLBACK_URL: "" };
const base = { ...REQUIRED_TEST_ENV, ...noProvider, DATABASE_URL: "postgresql://app:app@127.0.0.1:1/app" };
const github = { OAUTH_GITHUB_CLIENT_ID: "Iv1.github-client", OAUTH_GITHUB_CLIENT_SECRET: "test-only-oauth-app-client-secret-of-40-chars" };
const production = {
  ...base,
  NODE_ENV: "production",
  CORS_ORIGIN: "https://app.example.com",
  SESSION_SECRET: "a-real-session-secret-of-48-random-characters-00",
};

function failure(env: Record<string, string | undefined>): ConfigError {
  try {
    loadConfig(env);
  } catch (error) {
    if (error instanceof ConfigError) return error;
    throw error;
  }
  throw new Error("loadConfig accepted the environment");
}

describe("social sign-in configuration", () => {
  it("enables a provider only with both its client ID and secret", () => {
    expect(loadConfig({ ...base, NODE_ENV: "test" }).social.providers).toEqual({});
    const config = loadConfig({ ...base, NODE_ENV: "test", ...github });
    expect(config.social.providers.github).toEqual({
      clientId: "Iv1.github-client",
      clientSecret: github.OAUTH_GITHUB_CLIENT_SECRET,
      callbackUrl: "http://localhost:4000/api/v1/auth/social/github/callback",
    });
    expect(failure({ ...base, NODE_ENV: "test", OAUTH_GOOGLE_CLIENT_ID: "google-client" }).key).toBe("OAUTH_GOOGLE_CLIENT_SECRET");
  });

  it("requires a session secret of 32+ characters outside development, and makes one up in development", () => {
    expect(failure({ ...base, NODE_ENV: "test", SESSION_SECRET: "" }).key).toBe("SESSION_SECRET");
    expect(failure({ ...base, NODE_ENV: "test", SESSION_SECRET: "too-short" }).message).toMatch(/at least 32 characters/);
    const development = loadConfig({ ...base, NODE_ENV: "development", SESSION_SECRET: "" });
    expect(development.social.sessionSecret.length).toBeGreaterThanOrEqual(32);
    expect(development.social.secureCookies).toBe(false);
  });

  it("in production needs a provider and an explicit https (or loopback) callback URL, and Secure cookies", () => {
    expect(failure(production).key).toBe("OAUTH_GITHUB_CLIENT_ID");
    expect(failure({ ...production, ...github }).key).toBe("OAUTH_GITHUB_CALLBACK_URL");
    expect(
      failure({ ...production, ...github, OAUTH_GITHUB_CALLBACK_URL: "http://api.example.com/api/v1/auth/social/github/callback" }).message,
    ).toMatch(/https/);
    const config = loadConfig({
      ...production,
      ...github,
      OAUTH_GITHUB_CALLBACK_URL: "https://api.example.com/api/v1/auth/social/github/callback",
    });
    expect(config.social.secureCookies).toBe(true);
    // The local Compose stack runs in production mode on localhost.
    expect(() =>
      loadConfig({ ...production, ...github, OAUTH_GITHUB_CALLBACK_URL: "http://localhost:4000/api/v1/auth/social/github/callback" }),
    ).not.toThrow();
  });
});
