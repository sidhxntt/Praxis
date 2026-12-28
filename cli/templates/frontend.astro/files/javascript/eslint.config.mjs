import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import astro from "eslint-plugin-astro";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig([
  // .claude/ holds the agent skills Praxis adds (foundation.design), not project code.
  globalIgnores([".claude/**", "dist", ".astro", "coverage"]),
  js.configs.recommended,
  astro.configs.recommended,
  {
    // Astro frontmatter accepts TypeScript even in JavaScript projects.
    files: ["**/*.astro"],
    languageOptions: { parserOptions: { parser: tseslint.parser } },
  },
  {
    files: ["*.{js,mjs}", "scripts/**/*.{js,mjs}"],
    languageOptions: { globals: globals.node },
  },
  {
    // Modules under src/ run in the browser too (the API client calls fetch
    // and Headers).
    files: ["src/**/*.{js,mjs}"],
    languageOptions: { globals: globals.browser },
  },
]);
