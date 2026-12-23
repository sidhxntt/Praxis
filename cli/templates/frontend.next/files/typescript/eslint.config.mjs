import eslintReact from "@eslint-react/eslint-plugin";
import js from "@eslint/js";
import nextPlugin from "@next/eslint-plugin-next";
import { defineConfig, globalIgnores } from "eslint/config";
import importX from "eslint-plugin-import-x";
import jsxA11y from "eslint-plugin-jsx-a11y-x";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";
import tseslint from "typescript-eslint";

// Next.js's own rules (@next/next, Core Web Vitals set), React, React Hooks and
// typescript-eslint, plus the import and jsx-a11y rules eslint-config-next turns
// on, all on ESLint 10. eslint-config-next is not used: eslint-plugin-react,
// eslint-plugin-import and eslint-plugin-jsx-a11y accept ESLint up to 9, so their
// ESLint 10 successors take their place (@eslint-react, import-x, jsx-a11y-x).

/** @eslint-react's copies of the rules eslint-plugin-react-hooks already runs. */
const REACT_HOOKS_DUPLICATES = Object.fromEntries(
  ["error-boundaries", "exhaustive-deps", "purity", "rules-of-hooks", "set-state-in-effect", "set-state-in-render",
    "static-components", "unsupported-syntax", "use-memo"].map((rule) => [`@eslint-react/${rule}`, "off"]),
);

export default defineConfig([
  // .claude/ holds the agent skills Praxis adds (foundation.design), not project code.
  globalIgnores([".claude/**", ".next/**", "out/**", "build/**", "coverage/**", "next-env.d.ts"]),
  {
    files: ["**/*.{js,jsx,mjs,ts,tsx,mts,cts}"],
    extends: [
      js.configs.recommended,
      tseslint.configs.recommended,
      eslintReact.configs["recommended-typescript"],
      eslintReact.configs["disable-naming-convention"],
      reactHooks.configs.flat.recommended,
      nextPlugin.configs["core-web-vitals"],
    ],
    plugins: { "import-x": importX, "jsx-a11y-x": jsxA11y },
    languageOptions: { globals: { ...globals.browser, ...globals.node } },
    rules: {
      "@typescript-eslint/no-unused-vars": "warn",
      "@typescript-eslint/no-unused-expressions": "warn",
      "no-useless-assignment": "warn",
      // React Hooks' own plugin runs these.
      ...REACT_HOOKS_DUPLICATES,
      // eslint-config-next's import and accessibility selection.
      "import-x/no-anonymous-default-export": "warn",
      "jsx-a11y-x/alt-text": ["warn", { elements: ["img"], img: ["Image"] }],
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
    // shadcn/ui primitives keep forwardRef, which React 19 still supports.
    files: ["components/ui/**"],
    rules: { "@eslint-react/no-forward-ref": "off" },
  },
]);
