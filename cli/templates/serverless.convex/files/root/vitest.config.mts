// Vitest runs the Convex function tests (convex/**/*.test.ts) and the
// foundation suite (tests/) in the edge runtime, which matches the Convex
// runtime more closely than Node. Tests that need Node (the ESLint rule tests)
// say so with a `// @vitest-environment node` comment.
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["convex/**/*.test.ts", "tests/**/*.test.ts"],
    environment: "edge-runtime",
    server: { deps: { inline: ["convex-test"] } },
    // Test-only placeholders for the variables convex/convex.config.ts
    // declares. Real values live in your Convex deployments, never here.
    env: {
      AUTH_ISSUER_URL: "https://issuer.example.test",
      AUTH_APPLICATION_ID: "test-application",
      RATE_LIMIT_SECRET: "test-only-rate-limit-secret-not-for-deployments",
      WEBHOOK_SECRET: "test-only-webhook-secret-not-for-deployments",
    },
  },
});
