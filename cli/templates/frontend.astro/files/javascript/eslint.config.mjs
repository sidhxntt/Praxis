import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import astro from "eslint-plugin-astro";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores(["dist", ".astro", "coverage"]),
  js.configs.recommended,
  astro.configs.recommended,
  {
    // Astro frontmatter accepts TypeScript even in JavaScript projects.
    files: ["**/*.astro"],
    languageOptions: { parserOptions: { parser: tseslint.parser } },
  },
  {
    files: ["*.{js,mjs}"],
    languageOptions: { globals: globals.node },
  },
]);
