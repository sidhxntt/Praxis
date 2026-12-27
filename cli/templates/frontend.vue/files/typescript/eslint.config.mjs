import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import pluginVue from "eslint-plugin-vue";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig([
  // .claude/ holds the agent skills Praxis adds (foundation.design), not project code.
  globalIgnores([".claude/**", "dist", "coverage"]),
  js.configs.recommended,
  tseslint.configs.recommended,
  pluginVue.configs["flat/essential"],
  {
    files: ["**/*.vue"],
    languageOptions: { parserOptions: { parser: tseslint.parser } },
  },
  {
    files: ["src/**"],
    languageOptions: { globals: globals.browser },
  },
  {
    files: ["*.{js,mjs}", "scripts/**/*.{js,mjs}"],
    languageOptions: { globals: globals.node },
  },
  {
    // shadcn-style primitives keep single-word names such as Button.
    files: ["src/components/ui/**"],
    rules: { "vue/multi-word-component-names": "off" },
  },
]);
