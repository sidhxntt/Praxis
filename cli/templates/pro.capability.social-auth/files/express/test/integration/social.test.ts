import { createHash } from "node:crypto";
import { once } from "node:events";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { Router } from "express";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createSocialRouter, STATE_COOKIE } from "../../src/modules/social/index.js";
import { createOAuthProviders } from "../../src/platform/oauth.js";
import { buildApp, readError, withServer } from "../support/app.js";

/*
 * The whole sign-in over real HTTP: the API's redirect, the browser's return
 * with the state cookie, and the code exchange and profile reads, through
 * arctic and fetch, against a local server that speaks GitHub's OAuth and API
 * (GitHub itself cannot be driven from a test).
 */

const CLIENT_ID = "integration-github-client";
const CLIENT_SECRET = "integration-github-client-secret-0123456789";
const CALLBACK = "http://localhost:4000/api/v1/auth/social/github/callback";

let provider: Server;
let providerUrl: string;
/** code -> the PKCE challenge it was issued for. */
const issued = new Map<string, string>();

const body = async (request: IncomingMessage) => {
  const chunks: Buffer[] = [];
  for await (const chunk of request) chunks.push(chunk as Buffer);
  return new URLSearchParams(Buffer.concat(chunks).toString("utf8"));
};

beforeAll(async () => {
  provider = createServer(async (request, response) => {
    const url = new URL(request.url ?? "/", "http://provider.test");
    const json = (status: number, value: unknown) => response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));
    if (request.method === "POST" && url.pathname === "/login/oauth/access_token") {
      const form = await body(request);
      const credentials = Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString("base64");
      const challenge = issued.get(form.get("code") ?? "");
      const verifier = form.get("code_verifier") ?? "";
      const pkce = challenge !== undefined && createHash("sha256").update(verifier).digest("base64url") === challenge;
      if (request.headers.authorization !== `Basic ${credentials}` || form.get("redirect_uri") !== CALLBACK || !pkce) {
        // What GitHub does for a bad, reused or mismatched code: 200 with an error.
        return json(200, { error: "bad_verification_code" });
      }
      issued.delete(form.get("code")!);
      return json(200, { access_token: "provider-access-token", token_type: "bearer", scope: "read:user,user:email" });
    }
    if (request.headers.authorization !== "Bearer provider-access-token") return json(401, { message: "Bad credentials" });
    if (url.pathname === "/user") return json(200, { id: 4242, login: "ada", email: null });
    if (url.pathname === "/user/emails") {
      return json(200, [
        { email: "old@example.com", primary: false, verified: true },
        { email: "ada@example.com", primary: true, verified: true },
      ]);
    }
    return json(404, {});
  });
  provider.listen(0, "127.0.0.1");
  await once(provider, "listening");
  providerUrl = `http://127.0.0.1:${(provider.address() as AddressInfo).port}`;
});

afterAll(async () => {
  provider?.closeAllConnections();
  await new Promise((resolve) => provider?.close(resolve));
});

/** The app with GitHub's endpoints at `origin` (the stand-in, or an address nothing listens on). */
function appAgainst(origin: string) {
  const env = { OAUTH_GITHUB_CLIENT_ID: CLIENT_ID, OAUTH_GITHUB_CLIENT_SECRET: CLIENT_SECRET, OAUTH_GITHUB_CALLBACK_URL: CALLBACK };
  const { config } = buildApp({ env });
  const providers = createOAuthProviders(config.social.providers, {
    endpoints: {
      github: {
        authorization: `${origin}/login/oauth/authorize`,
        token: `${origin}/login/oauth/access_token`,
        profile: `${origin}/user`,
        emails: `${origin}/user/emails`,
      },
    },
    timeoutMs: 5_000,
  });
  return buildApp({ env, middleware: [Router().use("/api/v1", createSocialRouter({ config, providers }))] }).app;
}

/** What a browser does: follow the API's redirect to the provider, which issues a code for the PKCE challenge. */
async function signIn(base: string) {
  const started = await fetch(`${base}/api/v1/auth/social/github`, { redirect: "manual" });
  expect(started.status).toBe(302);
  const authorize = new URL(started.headers.get("location")!);
  expect(authorize.pathname).toBe("/login/oauth/authorize");
  const code = `code-${Math.random().toString(36).slice(2)}`;
  issued.set(code, authorize.searchParams.get("code_challenge")!);
  const cookie = started.headers.getSetCookie().find((value) => value.startsWith(`${STATE_COOKIE}=`))!.split(";")[0]!;
  return { code, state: authorize.searchParams.get("state")!, cookie };
}

describe("social sign-in against an OAuth provider over HTTP", () => {
  it("exchanges the code with PKCE and returns the provider's subject and primary verified email", async () => {
    await withServer(appAgainst(providerUrl), async (base) => {
      const { code, state, cookie } = await signIn(base);
      const callback = `${base}/api/v1/auth/social/github/callback?code=${code}&state=${state}`;
      const response = await fetch(callback, { headers: { cookie } });
      expect(response.status).toBe(200);
      expect(await response.json()).toEqual({ provider: "github", subject: "4242", email: "ada@example.com" });

      // The code is spent: replaying the same callback is refused by the provider.
      const replay = await fetch(callback, { headers: { cookie } });
      expect(replay.status).toBe(401);
      expect((await readError(replay)).code).toBe("social_sign_in_failed");
    });
  });

  it("is refused when the code was issued for another sign-in (PKCE)", async () => {
    await withServer(appAgainst(providerUrl), async (base) => {
      const first = await signIn(base);
      const second = await signIn(base);
      // The first sign-in's code with the second sign-in's state and cookie (so its verifier).
      const response = await fetch(`${base}/api/v1/auth/social/github/callback?code=${first.code}&state=${second.state}`, { headers: { cookie: second.cookie } });
      expect(response.status).toBe(401);
    });
  });

  it("answers 502 when the provider cannot be reached", async () => {
    const closed = createServer();
    closed.listen(0, "127.0.0.1");
    await once(closed, "listening");
    const origin = `http://127.0.0.1:${(closed.address() as AddressInfo).port}`;
    await new Promise((resolve) => closed.close(resolve));
    await withServer(appAgainst(origin), async (base) => {
      const { code, state, cookie } = await signIn(base);
      const response = await fetch(`${base}/api/v1/auth/social/github/callback?code=${code}&state=${state}`, { headers: { cookie } });
      expect(response.status).toBe(502);
      expect((await readError(response)).code).toBe("provider_unavailable");
    });
  });
});
