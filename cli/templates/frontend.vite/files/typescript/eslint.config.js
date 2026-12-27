import eslintReact from "@eslint-react/eslint-plugin";
import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import importX from "eslint-plugin-import-x";
import jsxA11y from "eslint-plugin-jsx-a11y-x";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import globals from "globals";
import tseslint from "typescript-eslint";

// Hero components are shared with Next.js and keep its `@next/next` disable
// comments; registering the rule name lets those comments resolve here.
const nextDirectives = {
  rules: { "no-img-element": { meta: { type: "suggestion", schema: [] }, create: () => ({}) } },
};

/** @eslint-react's copies of the rules eslint-plugin-react-hooks already runs. */
const REACT_HOOKS_DUPLICATES = Object.fromEntries(
  ["error-boundaries", "exhaustive-deps", "purity", "rules-of-hooks", "set-state-in-effect", "set-state-in-render",
    "static-components", "unsupported-syntax", "use-memo"].map((rule) => [`@eslint-react/${rule}`, "off"]),
);

export default defineConfig([
  // .claude/ holds the agent skills Praxis adds (foundation.design), not project code.
  globalIgnores([".claude/**", "dist", "coverage"]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      eslintReact.configs["recommended-typescript"],
      eslintReact.configs["disable-naming-convention"],
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: { ecmaVersion: 2022, globals: globals.browser },
    plugins: { "@next/next": nextDirectives, "import-x": importX, "jsx-a11y-x": jsxA11y },
    rules: {
      "no-useless-assignment": "warn",
      // React Hooks' own plugin runs these.
      ...REACT_HOOKS_DUPLICATES,
      // The import and accessibility rules the Next.js frontend runs (eslint-config-next's
      // selection), on the ESLint 10 successors of eslint-plugin-import and -jsx-a11y.
      "import-x/no-anonymous-default-export": "warn",
      "jsx-a11y-x/alt-text": ["warn", { elements: ["img"] }],
      "jsx-a11y-x/aria-props": "warn",
      "jsx-a11y-x/aria-proptypes": "warn",
      "jsx-a11y-x/aria-unsupported-elements": "warn",
      "jsx-a11y-x/role-has-required-aria-props": "warn",
      "jsx-a11y-x/role-supports-aria-props": "warn",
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
    files: ["*.{js,mjs}", "scripts/**/*.{js,mjs}"],
    extends: [js.configs.recommended],
    languageOptions: { globals: globals.node },
  },
  {
    // shadcn/ui primitives export their variants next to the component and keep
    // forwardRef, which React 19 still supports.
    files: ["src/components/ui/**"],
    rules: { "react-refresh/only-export-components": "off", "@eslint-react/no-forward-ref": "off" },
  },
]);
