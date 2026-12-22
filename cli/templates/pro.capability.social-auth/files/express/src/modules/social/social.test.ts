import { Router } from "express";
import { describe, expect, it } from "vitest";
import type { SocialProviderName } from "../../config/social.js";
import { OAuthRejectedError, OAuthUnavailableError, type OAuthProvider } from "../../platform/oauth.js";
import { buildApp, readError, withServer } from "../../../test/support/app.js";
import { createSocialRouter, STATE_COOKIE } from "./index.js";
import { createSocialService } from "./service.js";

const GITHUB = {
  OAUTH_GITHUB_CLIENT_ID: "test-github-client",
  OAUTH_GITHUB_CLIENT_SECRET: "test-github-client-secret-0123456789abcdef",
  OAUTH_GITHUB_CALLBACK_URL: "http://localhost:4000/api/v1/auth/social/github/callback",
};

/** The state cookie a response set, as a Cookie header value. */
function stateCookie(response: Response): string {
  const header = response.headers.getSetCookie().find((value) => value.startsWith(`${STATE_COOKIE}=`));
  if (!header) throw new Error("no state cookie was set");
  return header.split(";")[0]!;
}

/** A provider that hands out a fixed identity for one code, as a stand-in for GitHub. */
function standIn(outcome: "ok" | "rejected" | "unavailable" = "ok"): OAuthProvider {
  return {
    name: "github",
    authorizationUrl: (state) => new URL(`https://provider.test/authorize?state=${state}`),
    async identify(code) {
      if (outcome === "rejected" || code !== "good-code") throw new OAuthRejectedError("bad code");
      if (outcome === "unavailable") throw new OAuthUnavailableError("down");
      return { provider: "github", subject: "42", email: "ada@example.com" };
    },
  };
}

/** The app with the social routes served by a stand-in provider. */
function appWith(provider: OAuthProvider) {
  const { config } = buildApp({ env: GITHUB });
  const providers = new Map<SocialProviderName, OAuthProvider>([["github", provider]]);
  const social = Router().use("/api/v1", createSocialRouter({ config, providers }));
  return buildApp({ env: GITHUB, middleware: [social] }).app;
}

/** Starts a sign-in and returns the state the redirect carries and the cookie it set. */
async function start(base: string) {
  const response = await fetch(`${base}/api/v1/auth/social/github`, { redirect: "manual" });
  const location = new URL(response.headers.get("location")!);
  return { state: location.searchParams.get("state")!, cookie: stateCookie(response), response, location };
}

describe("social sign-in", () => {
  it("redirects to GitHub with a server-generated state and PKCE, and sets the state cookie", async () => {
    const { app } = buildApp({ env: GITHUB });
    await withServer(app, async (base) => {
      const response = await fetch(`${base}/api/v1/auth/social/github?state=attacker-chosen`, { redirect: "manual" });
      expect(response.status).toBe(302);
      expect(response.headers.get("cache-control")).toBe("no-store");
      const location = new URL(response.headers.get("location")!);
      expect(location.origin + location.pathname).toBe("https://github.com/login/oauth/authorize");
      expect(location.searchParams.get("client_id")).toBe("test-github-client");
      expect(location.searchParams.get("state")).toMatch(/^[A-Za-z0-9_-]{43}$/);
      expect(location.searchParams.get("code_challenge_method")).toBe("S256");
      expect(location.searchParams.get("redirect_uri")).toBe("http://localhost:4000/api/v1/auth/social/github/callback");
      const cookie = response.headers.getSetCookie().find((value) => value.startsWith(`${STATE_COOKIE}=`))!;
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Lax/i);
      expect(cookie).toMatch(/Path=\/api\/v1\/auth\/social\//);
      // Not Secure outside production, where the API is plain HTTP on localhost.
      expect(cookie).not.toMatch(/Secure/i);
    });
  });

  it("refuses a callback without the state cookie, with another state, or with a tampered cookie", async () => {
    const app = appWith(standIn());
    await withServer(app, async (base) => {
      const callback = (query: string, cookie?: string) =>
        fetch(`${base}/api/v1/auth/social/github/callback?${query}`, cookie ? { headers: { cookie } } : {});

      const missing = await callback("code=good-code&state=forged-state");
      expect(missing.status).toBe(401);
      expect((await readError(missing)).code).toBe("social_sign_in_failed");
      expect(missing.headers.getSetCookie().some((value) => value.startsWith(`${STATE_COOKIE}=;`))).toBe(true);

      const { cookie } = await start(base);
      expect((await callback("code=good-code&state=another-state", cookie)).status).toBe(401);
      const tampered = cookie.replace(/.$/, (last) => (last === "A" ? "B" : "A"));
      const { state } = await start(base);
      expect((await callback(`code=good-code&state=${state}`, tampered)).status).toBe(401);
    });
  });

  it("returns the provider's identity for a callback that matches the sign-in it started", async () => {
    const app = appWith(standIn());
    await withServer(app, async (base) => {
      const { state, cookie } = await start(base);
      const response = await fetch(`${base}/api/v1/auth/social/github/callback?code=good-code&state=${state}`, { headers: { cookie } });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ provider: "github", subject: "42", email: "ada@example.com" });
    });
  });

  it("maps a declined consent and a refused code to 401, and an unreachable provider to 502", async () => {
    for (const [outcome, query, status, code] of [
      ["ok", "error=access_denied", 401, "social_sign_in_failed"],
      ["rejected", "code=good-code", 401, "social_sign_in_failed"],
      ["unavailable", "code=good-code", 502, "provider_unavailable"],
    ] as const) {
      const app = appWith(standIn(outcome));
      await withServer(app, async (base) => {
        const { state, cookie } = await start(base);
        const response = await fetch(`${base}/api/v1/auth/social/github/callback?${query}&state=${state}`, { headers: { cookie } });
        expect(response.status, `${outcome} ${query}`).toBe(status);
        expect((await readError(response)).code).toBe(code);
      });
    }
  });

  it("answers 404 for an unknown provider and for one without credentials", async () => {
    const { app } = buildApp({ env: GITHUB });
    await withServer(app, async (base) => {
      for (const provider of ["facebook", "google"]) {
        const response = await fetch(`${base}/api/v1/auth/social/${provider}`, { redirect: "manual" });
        expect(response.status).toBe(404);
        expect((await readError(response)).code).toBe("unknown_provider");
      }
    });
  });

  it("refuses a sealed state once it has expired", async () => {
    let now = 1_000_000;
    const providers = new Map<SocialProviderName, OAuthProvider>([["github", standIn()]]);
    const service = createSocialService({ providers, sessionSecret: "s".repeat(32), now: () => now });
    const { location, sealedState } = service.start("github");
    const state = new URL(location).searchParams.get("state")!;
    now += 601_000;
    await expect(service.finish("github", { code: "good-code", state }, sealedState)).rejects.toMatchObject({ status: 401 });
  });
});
