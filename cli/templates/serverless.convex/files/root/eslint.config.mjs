// ESLint for the Convex backend: TypeScript rules, Convex's own plugin and the
// Praxis architecture rules (eslint-rules/praxis-convex.mjs). A violation
// names the rule and the fix.
import js from "@eslint/js";
import convexPlugin from "@convex-dev/eslint-plugin";
import { defineConfig } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";
import praxis from "./eslint-rules/praxis-convex.mjs";

export default defineConfig([
  {
    ignores: ["convex/_generated/**", "node_modules/**", ".convex/**", "frontend/**", "coverage/**", "dist/**"],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ["**/*.ts", "**/*.mts"],
    languageOptions: {
      parserOptions: { projectService: true, tsconfigRootDir: import.meta.dirname },
    },
  },
  ...convexPlugin.configs.recommended,
  {
    files: ["convex/**/*.ts"],
    plugins: { praxis },
    rules: {
      // No unindexed scans or unbounded reads: query through an index, then
      // .take(n), .first(), .unique() or .paginate().
      "@convex-dev/no-filter-in-query": "error",
      "@convex-dev/no-collect-in-query": "error",
      "@convex-dev/no-time-or-random-in-queries": "error",
      "@convex-dev/no-top-of-hour-crons": "error",
      "praxis/function-contract": "error",
      "praxis/no-db-outside-handler": "error",
      "praxis/no-db-in-actions": "error",
      "praxis/no-cross-feature-imports": "error",
    },
  },
  {
    // Where ctx.db is allowed: each feature's handler.ts, the two foundation
    // stores, and tests (convex-test's t.run).
    files: [
      "convex/**/handler.ts",
      "convex/_shared/rateLimit.ts",
      "convex/_shared/idempotency.ts",
      "convex/**/*.test.ts",
    ],
    rules: { "praxis/no-db-outside-handler": "off" },
  },
  {
    // Convex evaluates auth.config.ts on its own, before the typed `env`
    // object exists; it is the one deployed file that reads process.env.
    // Tests read the placeholders vitest.config.mts sets.
    files: ["convex/auth.config.ts", "convex/**/*.test.ts"],
    rules: { "@convex-dev/no-process-env": "off" },
  },
  {
    files: ["**/*.mjs", "scripts/**/*.mjs"],
    languageOptions: { globals: globals.node },
  },
]);
