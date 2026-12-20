import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";

export default defineConfig([
  globalIgnores(["dist", "coverage"]),
  js.configs.recommended,
  {
    languageOptions: { globals: globals.node },
    // Express error handlers need all four parameters; prefix unused ones with _.
    rules: { "no-unused-vars": ["error", { argsIgnorePattern: "^_" }] },
  },
]);
