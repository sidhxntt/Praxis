import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { createOAuthProviders, pkceChallenge, PROVIDER_ENDPOINTS } from "../../src/platform/oauth.js";

const providers = createOAuthProviders({
  github: {
    clientId: "Iv1.github-client",
    clientSecret: "github-secret",
    callbackUrl: "https://api.example.com/api/v1/auth/social/github/callback",
  },
  google: {
    clientId: "1234-abc.apps.googleusercontent.com",
    clientSecret: "google-secret",
    callbackUrl: "https://api.example.com/api/v1/auth/social/google/callback",
  },
});
const verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk";

describe("OAuth providers", () => {
  it("computes the PKCE S256 challenge of RFC 7636 appendix B", () => {
    expect(pkceChallenge(verifier)).toBe("E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    expect(pkceChallenge(verifier)).toBe(createHash("sha256").update(verifier).digest("base64url"));
  });

  it("builds each provider's authorization URL with the code flow, its scopes, the state and the PKCE challenge", () => {
    for (const [name, scope] of [
      ["github", "read:user user:email"],
      ["google", "openid email profile"],
    ] as const) {
      const url = providers.get(name)!.authorizationUrl("the-state", verifier);
      expect(url.origin + url.pathname).toBe(PROVIDER_ENDPOINTS[name].authorization);
      expect(url.protocol).toBe("https:");
      expect(Object.fromEntries(url.searchParams)).toEqual({
        response_type: "code",
        client_id: name === "github" ? "Iv1.github-client" : "1234-abc.apps.googleusercontent.com",
        redirect_uri: `https://api.example.com/api/v1/auth/social/${name}/callback`,
        scope,
        state: "the-state",
        code_challenge: "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM",
        code_challenge_method: "S256",
      });
    }
  });

  it("enables only the configured providers", () => {
    expect([
      ...createOAuthProviders({ google: { clientId: "id", clientSecret: "secret", callbackUrl: "https://a.test/cb" } }).keys(),
    ]).toEqual(["google"]);
  });
});
