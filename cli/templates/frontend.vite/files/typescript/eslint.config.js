import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import globals from "globals";
import tseslint from "typescript-eslint";

// Hero components are shared with Next.js and keep its `@next/next` disable
// comments; registering the rule name lets those comments resolve here.
const nextDirectives = {
  rules: { "no-img-element": { meta: { type: "suggestion", schema: [] }, create: () => ({}) } },
};

export default defineConfig([
  // .claude/ holds the agent skills Praxis adds (foundation.design), not project code.
  globalIgnores([".claude/**", "dist", "coverage"]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: { ecmaVersion: 2022, globals: globals.browser },
    plugins: { "@next/next": nextDirectives },
    rules: {
      "no-useless-assignment": "warn",
      // React Compiler readiness checks. The compiler is not enabled, so these
      // report as warnings; rules-of-hooks and the render-loop checks stay errors.
      "react-hooks/globals": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
      "react-hooks/purity": "warn",
      "react-hooks/refs": "warn",
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/static-components": "warn",
      "react-hooks/use-memo": "warn",
    },
  },
  {
    files: ["*.{js,mjs}"],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  {
    // shadcn/ui primitives export their variants next to the component.
    files: ["src/components/ui/**"],
    rules: { "react-refresh/only-export-components": "off" },
  },
]);
