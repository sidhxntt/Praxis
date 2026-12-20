import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // templates/ holds the tests Praxis writes into generated projects; they run
    // there (see scripts/flow/verify.mjs), not against the CLI.
    exclude: [...configDefaults.exclude, "templates/**"],
  },
});
