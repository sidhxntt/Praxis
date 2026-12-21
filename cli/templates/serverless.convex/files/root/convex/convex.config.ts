// The environment contract. Convex validates these names at deploy time: a
// push to a deployment that lacks a required variable fails with the variable's
// name and the `npx convex env set` command that fixes it. Code reads them only
// through convex/_shared/config.ts (ESLint rejects process.env elsewhere).
//
// Every name here is documented in .env.example. scripts/verify-secrets.sh
// compares this list with `npx convex env list --names-only` (names only).
import { defineApp } from "convex/server";
import { v } from "convex/values";

const app = defineApp({
  env: {
    // Auth provider (convex/auth.config.ts): the OIDC issuer and the audience
    // its tokens carry. Clerk: the Clerk issuer domain and "convex".
    AUTH_ISSUER_URL: v.string(),
    AUTH_APPLICATION_ID: v.string(),

    // Server secret mixed into every rate-limit subject hash (32+ characters).
    RATE_LIMIT_SECRET: v.string(),

    // Shared secret the example webhook (POST /webhooks/review) requires in its
    // X-Webhook-Secret header.
    WEBHOOK_SECRET: v.string(),

    // Comma-separated browser origins allowed to call the HTTP routes. Empty or
    // unset: no cross-origin access.
    CORS_ALLOWED_ORIGINS: v.optional(v.string()),

    // Feature gate for the example review provider. Live only when exactly
    // "true" and both REVIEW_PROVIDER_URL and REVIEW_PROVIDER_KEY are set;
    // otherwise the action logs what it would have sent and sends nothing.
    REVIEW_PROVIDER_ENABLED: v.optional(v.union(v.literal("true"), v.literal("false"))),
    REVIEW_PROVIDER_URL: v.optional(v.string()),
    REVIEW_PROVIDER_KEY: v.optional(v.string()),
    // @praxis:env
  },
});

export default app;
