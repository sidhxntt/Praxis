import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { afterEach, describe, expect, it } from "vitest";
import {
  FrontendFramework,
  LegacyPraxisConfig,
  quickConfig,
  validateConfig,
} from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";
import { flowSteps } from "../../src/workflow/runCreate";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function generate(config: LegacyPraxisConfig): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-flow-backend-"));
  roots.push(root);
  return generateProject(
    validateConfig({ ...config, installDependencies: false, initializeGit: false }),
    { cwd: root },
  );
}

function fullstack(
  framework: FrontendFramework,
  backend: Partial<NonNullable<LegacyPraxisConfig["backend"]>> = {},
  language: LegacyPraxisConfig["language"] = "typescript",
): LegacyPraxisConfig {
  const config = quickConfig("app");
  config.language = language;
  config.frontend = { framework, styling: "tailwind-shadcn", ui: { mode: "starter" } };
  config.backend = { ...config.backend!, ...backend };
  return config;
}

const read = (directory: string, file: string) => readFile(path.join(directory, file), "utf8");
const readJson = async (directory: string, file: string) => JSON.parse(await read(directory, file));
const exists = async (directory: string, file: string) =>
  access(path.join(directory, file)).then(() => true, () => false);
const envValue = (contents: string, key: string) =>
  contents.split("\n").find((line) => line.startsWith(`${key}=`))?.slice(key.length + 1);

describe("Express backend: Prisma (F1)", () => {
  it("keeps the Prisma schema, config and pinned version in agreement", async () => {
    const output = await generate(fullstack("next"));
    // Prisma 7: prisma.config.ts names the datasource URL; the schema has none.
    const config = await read(output, "backend/prisma.config.ts");
    expect(config).toContain('import { defineConfig } from "prisma/config";');
    expect(config).toContain("url: process.env.DATABASE_URL");
    expect(await read(output, "backend/prisma/schema.prisma")).toMatch(/datasource db \{\s*provider = "postgresql"\s*\}/);
    const backend = await readJson(output, "backend/package.json");
    expect(backend.devDependencies.prisma).toMatch(/^7\.\d+\.\d+$/);
    expect(backend.dependencies["@prisma/client"]).toBe(backend.devDependencies.prisma);
    expect(backend.dependencies["@prisma/adapter-pg"]).toBe(backend.devDependencies.prisma);
    expect(backend.scripts.postinstall).toBe("prisma generate");
    expect(backend.scripts.migrate).toBe("prisma migrate deploy");
    expect(envValue(await read(output, "backend/.env.example"), "DATABASE_URL")).toMatch(/^postgresql:\/\//);
  });

  it("ships a migration that matches the JWT auth User model", async () => {
    const output = await generate(fullstack("next", { database: "postgres", auth: "self-hosted" }));
    const schema = await read(output, "backend/prisma/schema.prisma");
    expect(schema).toContain("model User {");
    expect(schema).toContain('@@map("users")');
    expect(await read(output, "backend/prisma/migrations/migration_lock.toml")).toContain('provider = "postgresql"');
    const migration = await read(output, "backend/prisma/migrations/20261222000000_users/migration.sql");
    expect(migration).toContain('CREATE TABLE "users"');
    for (const [field, column] of [["id", "id"], ["email", "email"], ["passwordHash", "password_hash"], ["createdAt", "created_at"]]) {
      expect(schema).toMatch(new RegExp(`^\\s+${field}\\s`, "m"));
      expect(migration).toContain(`"${column}"`);
    }
    expect(migration).toContain('CREATE UNIQUE INDEX "users_email_key"');
    // Migrations sort after server.express's own (idempotency keys).
    expect(await exists(output, "backend/prisma/migrations/20261221000000_idempotency_keys/migration.sql")).toBe(true);
  });

  it("documents the migrate step and the auth settings in the backend README", async () => {
    const output = await generate(fullstack("next"));
    const readme = await read(output, "backend/README.md");
    expect(readme.indexOf("npm run migrate")).toBeGreaterThan(readme.indexOf("npm install"));
    expect(readme.indexOf("npm run migrate")).toBeLessThan(readme.indexOf("npm run dev"));
    expect(readme).toContain("`DATABASE_URL`");
    expect(readme).toContain("`JWT_SIGNING_KEY`");
    expect(readme).toContain("`/api/v1/me`");
  });
});

describe("Express backend: PORT (F13)", () => {
  it("writes a usable PORT into .env.example", async () => {
    const output = await generate(fullstack("next"));
    expect(envValue(await read(output, "backend/.env.example"), "PORT")).toBe("4000");
  });

  it("treats an empty PORT as unset and refuses a bad one, naming the variable", async () => {
    const config = (await import(pathToFileURL(path.resolve("templates/server.express/files/typescript/src/config/index.ts")).href)) as {
      loadConfig: (env: Record<string, string | undefined>) => { http: { port: number } };
      readList: (value: string | undefined) => string[];
    };
    const base = { DATABASE_URL: "postgresql://app:app@localhost:5432/app" };
    expect(config.loadConfig(base).http.port).toBe(4000);
    expect(config.loadConfig({ ...base, PORT: "" }).http.port).toBe(4000);
    expect(config.loadConfig({ ...base, PORT: "  " }).http.port).toBe(4000);
    expect(config.loadConfig({ ...base, PORT: "5050" }).http.port).toBe(5050);
    expect(() => config.loadConfig({ ...base, PORT: "abc" })).toThrow("Invalid configuration: PORT");
    expect(() => config.loadConfig({ ...base, PORT: "70000" })).toThrow("Invalid configuration: PORT");
    expect(config.readList(" http://a.test, ,http://b.test ")).toEqual(["http://a.test", "http://b.test"]);
    expect(config.readList("")).toEqual([]);
  });

  it("reads the environment only in the composition root", async () => {
    const output = await generate(fullstack("next"));
    expect(await read(output, "backend/src/server.ts")).toContain("loadConfig(process.env)");
  });
});

describe("Express backend: JWT auth (F16)", () => {
  // The language is the frontend's: the Express backend is TypeScript either way (F1).
  it.each(["typescript", "javascript"] as const)(
    "mounts the auth module under /api/v1, rate-limits it and requires its signing key (%s frontend)",
    async (language) => {
      const output = await generate(fullstack("next", { auth: "self-hosted" }, language));
      expect(await read(output, "backend/src/http/router.ts")).toContain("router.use(createAuthRouter(deps));");
      const routes = await read(output, "backend/src/modules/auth/routes.ts");
      for (const route of ['router.post("/auth/register"', 'router.post("/auth/login"', 'router.post("/auth/token/refresh"', 'router.post("/auth/token/revoke"', 'router.get("/me", requireAuth(config)']) {
        expect(routes).toContain(route);
      }
      // /api/v1/auth gets the stricter AUTH_RATE_LIMIT_* limit in src/app.ts.
      expect(await read(output, "backend/src/app.ts")).toContain("app.use(AUTH_PREFIX, rateLimiter(");
      const config = await read(output, "backend/src/config/index.ts");
      expect(config).toContain("JWT_SIGNING_KEY: z.preprocess(");
      expect(config).toContain("auth: { signingKey: env.JWT_SIGNING_KEY, tokenTtlSeconds: env.JWT_TTL_SECONDS, refreshTtlSeconds: env.JWT_REFRESH_TTL_SECONDS },");
      // Access tokens last 15 minutes and refresh tokens 7 days, as on Gin.
      expect(config).toContain("JWT_TTL_SECONDS: withDefault(integer(60, 24 * 3_600), 900),");
      expect(config).toContain("JWT_REFRESH_TTL_SECONDS: withDefault(integer(300, 90 * 24 * 3_600), 604_800),");
      expect(await read(output, "backend/src/server.ts")).toMatch(/authenticate: identify\(config\.auth\),\n {4}idempotency: idempotencyStore,/);
      for (const file of ["index.ts", "routes.ts", "service.ts", "repository.ts", "schemas.ts", "errors.ts", "auth.test.ts"]) {
        expect(await exists(output, `backend/src/modules/auth/${file}`), file).toBe(true);
      }
      const backend = await readJson(output, "backend/package.json");
      expect(backend.dependencies).toMatchObject({ bcryptjs: expect.any(String), jsonwebtoken: expect.any(String) });
    },
  );

  it("normalises emails and validates credentials", async () => {
    const schemas = (await import(pathToFileURL(path.resolve("templates/auth.self-hosted/files/express/src/modules/auth/schemas.ts")).href)) as {
      registerSchema: { safeParse: (value: unknown) => { success: boolean; data?: { email: string; password: string } } };
      loginSchema: { safeParse: (value: unknown) => { success: boolean; data?: { email: string; password: string } } };
    };
    expect(schemas.registerSchema.safeParse({ email: "  Ada@Example.COM ", password: "long-enough" }).data)
      .toEqual({ email: "ada@example.com", password: "long-enough" });
    expect(schemas.registerSchema.safeParse({ email: "not-an-email", password: "long-enough" }).success).toBe(false);
    expect(schemas.registerSchema.safeParse({ email: 42, password: "long-enough" }).success).toBe(false);
    expect(schemas.registerSchema.safeParse(undefined).success).toBe(false);
    expect(schemas.registerSchema.safeParse({ email: "a@b.co", password: "short" }).success).toBe(false);
    expect(schemas.registerSchema.safeParse({ email: "a@b.co", password: "x".repeat(73) }).success).toBe(false);
    expect(schemas.loginSchema.safeParse({ email: "a@b.co", password: 12345678 }).success).toBe(false);
    expect(schemas.loginSchema.safeParse({ email: " A@B.co", password: "short" }).data).toEqual({ email: "a@b.co", password: "short" });
  });

  it("refuses a short signing key in production", async () => {
    const output = await generate(fullstack("next", { auth: "self-hosted" }));
    const env = await read(output, "backend/.env.example");
    expect(env).toMatch(/^JWT_SIGNING_KEY="" # required: 32\+ random characters/m);
    // Names ending in _SIGNING_KEY get the production length check from src/config.
    expect(await read(output, "backend/src/config/index.ts")).toContain("const SECRET_NAME = /(_SECRET|_SECRET_KEY|_SIGNING_KEY|_PRIVATE_KEY)$/;");
  });
});

describe("Flow fullstack link (F17)", () => {
  const cases: Array<[FrontendFramework, string | undefined, string, string, number]> = [
    ["next", "NEXT_PUBLIC_API_URL", "lib/api.ts", "http://localhost:3000", 3000],
    ["vite", "VITE_API_URL", "src/lib/api.ts", "http://localhost:5173", 5173],
    ["vue", "VITE_API_URL", "src/lib/api.ts", "http://localhost:5173", 5173],
    ["astro", "PUBLIC_API_URL", "src/lib/api.ts", "http://localhost:4321", 4321],
    ["angular", undefined, "src/app/api.ts", "http://localhost:4200", 4200],
  ];

  it.each(cases)(
    "links a %s frontend to the API",
    async (framework, apiKey, client, origin, frontendPort) => {
      const output = await generate(fullstack(framework));
      const backendEnv = await read(output, "backend/.env.example");
      expect(envValue(backendEnv, "CORS_ORIGIN")).toBe(origin);
      expect(Number(envValue(backendEnv, "PORT"))).not.toBe(frontendPort);
      if (apiKey) {
        expect(envValue(await read(output, "frontend/.env.example"), apiKey)).toBe("http://localhost:4000");
      }
      const api = await read(output, `frontend/${client}`);
      expect(api).toContain("export function getHealth(");
      expect(api).toContain("Promise<HealthResponse>");
      expect(api).toContain('"/api/v1/health/live"');
      if (apiKey) expect(api).toContain(apiKey);
      // CORS_ORIGIN reaches the cors middleware through the typed config.
      expect(await read(output, "backend/src/config/index.ts")).toContain("CORS_ORIGIN: optional(z.string()),");
      expect(await read(output, "backend/src/app.ts")).toContain("app.use(corsPolicy(config.cors.origins));");
    },
  );

  it("starts both apps from one root dev script", async () => {
    const output = await generate(fullstack("next"));
    const root = await readJson(output, "package.json");
    expect(root.scripts.dev).toContain("concurrently");
    expect(root.scripts.dev).toContain("npm:dev:backend");
    expect(root.scripts.dev).toContain("npm:dev:frontend");
    expect(root.devDependencies.concurrently).toBeDefined();
    expect(await exists(output, "frontend/app/status/page.tsx")).toBe(true);
  });

  it("keeps API files and CORS origins out of single-app projects", async () => {
    const frontendOnly = quickConfig("web");
    frontendOnly.projectType = "frontend";
    frontendOnly.backend = undefined;
    const web = await generate(frontendOnly);
    expect(await exists(web, "lib/api.ts")).toBe(false);
    expect(await read(web, ".env.example")).not.toContain("NEXT_PUBLIC_API_URL");

    const backendOnly = quickConfig("api");
    backendOnly.projectType = "backend";
    backendOnly.frontend = undefined;
    const api = await generate(backendOnly);
    const env = await read(api, ".env.example");
    expect(envValue(env, "CORS_ORIGIN")).toBe("");
    expect(envValue(env, "PORT")).toBe("4000");
  });
});

describe("Flow quick mode and next steps", () => {
  it("adds no deployment targets in quick mode", () => {
    expect(quickConfig("app").deployment).toEqual([]);
  });

  it("prints steps that set up the database and start both apps", () => {
    const config = quickConfig("app");
    config.installDependencies = false;
    const steps = flowSteps(config, "/work/app", () => true);
    expect(steps).toEqual([
      "cp frontend/.env.example frontend/.env",
      "cp backend/.env.example backend/.env",
      "# in backend/.env, set DATABASE_URL=postgresql://app:app@localhost:5432/app",
      "# in backend/.env, set JWT_SIGNING_KEY to 32+ random characters",
      "npm install",
      "cd backend && npm run migrate && cd ..",
      "npm run dev",
    ]);
    expect(steps).not.toContain("npm run dev:frontend");
  });

  it("prints backend-only steps without workspace paths; MongoDB is PostgreSQL in 2.0", () => {
    const config = quickConfig("api");
    config.projectType = "backend";
    config.frontend = undefined;
    config.backend!.database = "mongo";
    config.packageManager = "pnpm";
    expect(flowSteps(config, "/work/api", () => true)).toEqual([
      "cp .env.example .env",
      "# in .env, set DATABASE_URL=postgresql://app:app@localhost:5432/app",
      "# in .env, set JWT_SIGNING_KEY to 32+ random characters",
      "pnpm run migrate",
      "pnpm run dev",
    ]);
  });
});
