import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      {
        extends: true,
        test: {
          // Unit, health and contract tests: no database, no network. `test` runs these.
          name: "unit",
          include: ["test/unit/**/*.test.ts", "test/health/**/*.test.ts", "test/contract/**/*.test.ts", "src/**/*.test.ts"],
          env: { START_SERVER: "false" },
        },
      },
      {
        extends: true,
        test: {
          // Integration tests against the PostgreSQL at DATABASE_URL, migrated first
          // (`migrate`). `test:integration` runs these; CI runs both.
          name: "integration",
          include: ["test/integration/**/*.test.ts"],
          setupFiles: ["test/integration/setup.ts"],
          fileParallelism: false,
          testTimeout: 30_000,
          hookTimeout: 60_000,
        },
      },
    ],
  },
});
