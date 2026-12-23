// The auth provider Convex trusts. Convex verifies each client's JWT against
// this issuer and audience; functions then read the caller with requireUser()
// (convex/_shared/auth.ts). Both values are deployment environment variables
// declared in convex/convex.config.ts, so a deployment without them fails to
// deploy with the variable's name.
//
// Clerk: AUTH_ISSUER_URL is the Clerk Frontend API URL (the JWT template's
// issuer) and AUTH_APPLICATION_ID is "convex" (the template's audience).
// Any OIDC provider works the same way. See docs/operations/manual-setup.md.
import type { AuthConfig } from "convex/server";

export default {
  providers: [
    {
      domain: process.env.AUTH_ISSUER_URL ?? "",
      applicationID: process.env.AUTH_APPLICATION_ID ?? "",
    },
  ],
} satisfies AuthConfig;
