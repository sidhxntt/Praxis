import { configDefaults, defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    // templates/ holds the tests Praxis writes into generated projects; they run
    // there (see scripts/flow/verify.mjs), not against the CLI.
    // The adopt fixtures are somebody else's repositories, with tests of their own.
    exclude: [...configDefaults.exclude, "templates/**", "tests/adopt/**/fixtures/**"],
    // Many tests compose whole projects (dozens for the Pro matrix and doctor
    // checks). They take 1 to 2 s alone, but pass the 5 s default when the
    // suite runs in parallel on a busy machine.
    testTimeout: 30_000,
    // What view and verify remember goes to the person's own state folder:
    // a test that wants it passes a History of its own.
    env: { PRAXIS_HISTORY: "off" },
  },
});
