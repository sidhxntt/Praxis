import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig([
  globalIgnores(["dist", "coverage", "src/generated"]),
  js.configs.recommended,
  tseslint.configs.recommended,
  {
    languageOptions: { globals: globals.node },
    // Express error handlers need all four parameters; prefix unused ones with _.
    rules: { "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }] },
  },
  {
    // Architecture rule 4: only the composition root reads the environment.
    // Everything else receives the typed configuration from src/config.
    files: ["src/**/*.ts"],
    ignores: ["src/server.ts"],
    rules: {
      "no-restricted-properties": [
        "error",
        {
          object: "process",
          property: "env",
          message: "Only src/server.ts reads process.env. Add the variable to src/config/index.ts and pass the typed value in.",
        },
      ],
    },
  },
]);
