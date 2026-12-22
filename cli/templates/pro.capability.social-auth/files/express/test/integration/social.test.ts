import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Router } from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SocialProviderName } from "../../src/config/social.js";
import { createSocialRouter, STATE_COOKIE } from "../../src/modules/social/index.js";
import { createOAuthProviders, type ProviderEndpoints } from "../../src/platform/oauth.js";
import { buildApp, readError, withServer } from "../support/app.js";

/*
 * The whole sign-in over real HTTP: the API's redirect, the browser's return
 * with the state cookie, and the code exchange and profile reads, through
 * oauth4webapi and fetch, against a local server that speaks GitHub's and
 * Google's OAuth and APIs (neither can be driven from a test).
 */

const GITHUB_CLIENT_ID = "integration-github-client";
const GITHUB_CLIENT_SECRET = "integration-github-client-secret-0123456789";
const GITHUB_CALLBACK = "http://localhost:4000/api/v1/auth/social/github/callback";
// Google client IDs carry "-" and "."; with HTTP Basic they are form-encoded (RFC 6749 section 2.3.1).
const GOOGLE_CLIENT_ID = "1234-integration.apps.googleusercontent.com";
const GOOGLE_CLIENT_SECRET = "GOCSPX-integration_google+secret~0123456789";
const GOOGLE_CALLBACK = "http://localhost:4000/api/v1/auth/social/google/callback";

let provider: Server;
let providerUrl: string;
/** A server that accepts connections and never answers. */
let silent: Server;
let silentUrl: string;
/** code -> the PKCE challenge it was issued for. */
const issued = new Map<string, string>();

const body = async (request: IncomingMessage) => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
};

/** The client ID and secret of an HTTP Basic header, decoded as RFC 6749 section 2.3.1 asks. */
function basicCredentials(header: string | undefined): [string, string] | undefined {
  if (!header?.startsWith("Basic ")) return undefined;
  const [id, secret] = Buffer.from(header.slice(6), "base64").toString("utf8").split(":");
  if (id === undefined || secret === undefined) return undefined;
  const decode = (value: string) => decodeURIComponent(value.replace(/\+/g, " "));
  return [decode(id), decode(secret)];
}

/** Whether the code was issued for this verifier's challenge; a code is good once. */
function spendCode(form: URLSearchParams): boolean {
  const code = form.get("code") ?? "";
  const challenge = issued.get(code);
  const verifier = form.get("code_verifier") ?? "";
  const pkce = challenge !== undefined && createHash("sha256").update(verifier).digest("base64url") === challenge;
  if (pkce) issued.delete(code);
  return pkce;
}

const listen = async (server: Server) => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
};

beforeAll(async () => {
  provider = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://provider.test");
    const json = (status: number, value: unknown) =>
      response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));

    // GitHub: client_secret_post, and a refused code is 200 with an error.
    if (request.method === "POST" && url.pathname === "/login/oauth/access_token") {
      const form = await body(request);
      const client = form.get("client_id") === GITHUB_CLIENT_ID && form.get("client_secret") === GITHUB_CLIENT_SECRET;
      if (
        !client ||
        request.headers.authorization !== undefined ||
        form.get("redirect_uri") !== GITHUB_CALLBACK ||
        form.get("grant_type") !== "authorization_code" ||
        !spendCode(form)
      ) {
        return json(200, { error: "bad_verification_code" });
      }
      return json(200, { access_token: "github-access-token", token_type: "bearer", scope: "read:user,user:email" });
    }
    // Google: client_secret_basic, and a refused code is 400 invalid_grant.
    if (request.method === "POST" && url.pathname === "/token") {
      const form = await body(request);
      const [id, secret] = basicCredentials(request.headers.authorization) ?? [];
      if (id !== GOOGLE_CLIENT_ID || secret !== GOOGLE_CLIENT_SECRET || form.has("client_secret")) {
        return json(401, { error: "invalid_client" });
      }
      if (form.get("redirect_uri") !== GOOGLE_CALLBACK || form.get("grant_type") !== "authorization_code" || !spendCode(form)) {
        return json(400, { error: "invalid_grant", error_description: "Bad Request" });
      }
      return json(200, { access_token: "google-access-token", token_type: "Bearer", expires_in: 3599, scope: "openid email profile" });
    }

    if (url.pathname === "/userinfo") {
      if (request.headers.authorization !== "Bearer google-access-token") return json(401, { error: "invalid_token" });
      return json(200, { sub: "1098765", email: "grace@example.com", email_verified: true });
    }
    if (request.headers.authorization !== "Bearer github-access-token") return json(401, { message: "Bad credentials" });
    if (url.pathname === "/user") return json(200, { id: 4242, login: "ada", email: null });
    if (url.pathname === "/user/emails") {
      return json(200, [
        { email: "old@example.com", primary: false, verified: true },
        { email: "ada@example.com", primary: true, verified: true },
      ]);
    }
    return json(404, {});
  });
  providerUrl = await listen(provider);
  silent = createServer(() => {});
  silentUrl = await listen(silent);
});

afterAll(async () => {
  for (const server of [provider, silent]) {
    server?.closeAllConnections();
    await new Promise((resolve) => server?.close(resolve));
  }
});

const ENV = {
  OAUTH_GITHUB_CLIENT_ID: GITHUB_CLIENT_ID,
  OAUTH_GITHUB_CLIENT_SECRET: GITHUB_CLIENT_SECRET,
  OAUTH_GITHUB_CALLBACK_URL: GITHUB_CALLBACK,
  OAUTH_GOOGLE_CLIENT_ID: GOOGLE_CLIENT_ID,
  OAUTH_GOOGLE_CLIENT_SECRET: GOOGLE_CLIENT_SECRET,
  OAUTH_GOOGLE_CALLBACK_URL: GOOGLE_CALLBACK,
};

/** The providers' endpoints at `origin` (the stand-in, a silent server, or an address nothing listens on). */
function endpointsAt(origin: string): Record<SocialProviderName, ProviderEndpoints> {
  return {
    github: {
      authorization: `${origin}/login/oauth/authorize`,
      token: `${origin}/login/oauth/access_token`,
      profile: `${origin}/user`,
      emails: `${origin}/user/emails`,
    },
    google: { authorization: `${origin}/o/oauth2/v2/auth`, token: `${origin}/token`, profile: `${origin}/userinfo` },
  };
}

function appAgainst(origin: string, timeoutMs = 5_000) {
  const { config } = buildApp({ env: ENV });
  const providers = createOAuthProviders(config.social.providers, { endpoints: endpointsAt(origin), timeoutMs });
  return buildApp({ env: ENV, middleware: [Router().use("/api/v1", createSocialRouter({ config, providers }))] }).app;
}

/** What a browser does: follow the API's redirect to the provider, which issues a code for the PKCE challenge. */
async function signIn(base: string, name: SocialProviderName = "github") {
  const started = await fetch(`${base}/api/v1/auth/social/${name}`, { redirect: "manual" });
  expect(started.status).toBe(302);
  const authorize = new URL(started.headers.get("location")!);
  expect(authorize.pathname).toBe(new URL(endpointsAt("http://x")[name].authorization).pathname);
  expect(authorize.searchParams.get("code_challenge_method")).toBe("S256");
  const code = `code-${Math.random().toString(36).slice(2)}`;
  issued.set(code, authorize.searchParams.get("code_challenge")!);
  const cookie = started.headers
    .getSetCookie()
    .find((value) => value.startsWith(`${STATE_COOKIE}=`))!
    .split(";")[0]!;
  return { code, state: authorize.searchParams.get("state")!, cookie };
}

const callback = (base: string, name: SocialProviderName, code: string, state: string, cookie: string) =>
  fetch(`${base}/api/v1/auth/social/${name}/callback?code=${code}&state=${state}`, { headers: { cookie } });

describe("social sign-in against an OAuth provider over HTTP", () => {
  it("GitHub: exchanges the code with PKCE (client_secret_post) and returns the subject and primary verified email", async () => {
    await withServer(appAgainst(providerUrl), async (base) => {
      const { code, state, cookie } = await signIn(base);
      const response = await callback(base, "github", code, state, cookie);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ provider: "github", subject: "4242", email: "ada@example.com" });

      // The code is spent: replaying the same callback is refused by the provider (200 with an error).
      const replay = await callback(base, "github", code, state, cookie);
      expect(replay.status).toBe(401);
      expect((await readError(replay)).code).toBe("social_sign_in_failed");
    });
  });

  it("Google: exchanges the code with PKCE (form-encoded client_secret_basic) and returns the verified email", async () => {
    await withServer(appAgainst(providerUrl), async (base) => {
      const { code, state, cookie } = await signIn(base, "google");
      const response = await callback(base, "google", code, state, cookie);
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ provider: "google", subject: "1098765", email: "grace@example.com" });

      // The code is spent: Google answers 400 invalid_grant.
      const replay = await callback(base, "google", code, state, cookie);
      expect(replay.status).toBe(401);
      expect((await readError(replay)).code).toBe("social_sign_in_failed");
    });
  });

  it("is refused when the code was issued for another sign-in (PKCE)", async () => {
    await withServer(appAgainst(providerUrl), async (base) => {
      for (const name of ["github", "google"] as const) {
        const first = await signIn(base, name);
        const second = await signIn(base, name);
        // The first sign-in's code with the second sign-in's state and cookie (so its verifier).
        const response = await callback(base, name, first.code, second.state, second.cookie);
        expect(response.status, name).toBe(401);
      }
    });
  });

  it("answers 502 when the provider cannot be reached", async () => {
    const closed = createServer();
    const origin = await listen(closed);
    await new Promise((resolve) => closed.close(resolve));
    await withServer(appAgainst(origin), async (base) => {
      const { code, state, cookie } = await signIn(base);
      const response = await callback(base, "github", code, state, cookie);
      expect(response.status).toBe(502);
      expect((await readError(response)).code).toBe("provider_unavailable");
    });
  });

  it("answers 502 within the timeout when the token endpoint never answers", async () => {
    await withServer(appAgainst(silentUrl, 300), async (base) => {
      const { code, state, cookie } = await signIn(base, "google");
      const started = Date.now();
      const response = await callback(base, "google", code, state, cookie);
      expect(response.status).toBe(502);
      expect((await readError(response)).code).toBe("provider_unavailable");
      expect(Date.now() - started).toBeLessThan(3_000);
    });
  });
});
