import { existsSync } from "node:fs";
import { defineConfig } from "prisma/config";

// The Prisma CLI (generate, migrate) reads DATABASE_URL from the environment or a local .env.
// `prisma generate` does not need it; the migrate commands do.
if (existsSync(".env")) process.loadEnvFile(".env");

export default defineConfig({
  schema: "prisma/schema.prisma",
  migrations: {
    path: "prisma/migrations",
  },
  datasource: {
    url: process.env.DATABASE_URL,
  },
});
