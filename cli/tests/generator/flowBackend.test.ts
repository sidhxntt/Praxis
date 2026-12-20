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

describe("Flow backend: Prisma (F1)", () => {
  it.each(["postgres", "mongo"] as const)(
    "keeps the %s Prisma schema, config and pinned version in agreement",
    async (database) => {
      const output = await generate(fullstack("next", { database }));
      // Prisma 6 reads the URL from the schema; a prisma.config.ts importing `env`
      // from "prisma/config" only works on Prisma 7, which has no MongoDB support.
      expect(await exists(output, "backend/prisma.config.ts")).toBe(false);
      expect(await read(output, "backend/prisma/schema.prisma"))
        .toMatch(/datasource db \{[^}]*url\s*=\s*env\("DATABASE_URL"\)/);
      const backend = await readJson(output, "backend/package.json");
      expect(backend.dependencies.prisma).toMatch(/^6\.\d+\.\d+$/);
      expect(backend.dependencies["@prisma/client"]).toBe(backend.dependencies.prisma);
      expect(backend.devDependencies?.prisma).toBeUndefined();
      expect(backend.scripts.postinstall).toBe("prisma generate");
      expect(envValue(await read(output, "backend/.env.example"), "DATABASE_URL"))
        .toMatch(database === "postgres" ? /^postgresql:\/\// : /^mongodb:\/\//);
    },
  );

  it("ships a first PostgreSQL migration that matches the self-hosted User model", async () => {
    const output = await generate(fullstack("next", { database: "postgres", auth: "self-hosted" }));
    const schema = await read(output, "backend/prisma/schema.prisma");
    expect(schema).toContain("model User {");
    expect(schema).not.toContain('@map("_id")');
    expect(await read(output, "backend/prisma/migrations/migration_lock.toml"))
      .toContain('provider = "postgresql"');
    const migration = await read(output, "backend/prisma/migrations/20261220000000_init/migration.sql");
    expect(migration).toContain('CREATE TABLE "User"');
    for (const column of ["id", "email", "passwordHash", "createdAt"]) {
      expect(schema).toMatch(new RegExp(`^\\s+${column}\\s`, "m"));
      expect(migration).toContain(`"${column}"`);
    }
    expect(migration).toContain('CREATE UNIQUE INDEX "User_email_key"');
    expect((await readJson(output, "backend/package.json")).scripts["db:migrate"]).toBe("prisma migrate dev");
  });

  it("keeps the MongoDB _id mapping off PostgreSQL and on MongoDB", async () => {
    const mongo = await generate(fullstack("next", { database: "mongo", auth: "self-hosted" }));
    expect(await read(mongo, "backend/prisma/schema.prisma")).toContain('@map("_id")');
    expect(await exists(mongo, "backend/prisma/migrations")).toBe(false);
    expect((await readJson(mongo, "backend/package.json")).scripts["db:push"]).toBe("prisma db push");
  });

  it("documents the migrate step in the backend README", async () => {
    const output = await generate(fullstack("next"));
    const readme = await read(output, "backend/README.md");
    expect(readme.indexOf("npm run db:migrate")).toBeGreaterThan(readme.indexOf("npm install"));
    expect(readme.indexOf("npm run db:migrate")).toBeLessThan(readme.indexOf("npm run dev"));
    expect(readme).toContain("`DATABASE_URL`");
    expect(readme).toContain("`JWT_SECRET`");
    expect(readme).toContain("`/api/me`");
  });
});

describe("Flow backend: PORT (F13)", () => {
  it("writes a usable PORT into .env.example", async () => {
    const output = await generate(fullstack("next"));
    expect(envValue(await read(output, "backend/.env.example"), "PORT")).toBe("4000");
  });

  it.each([
    ["typescript", "backend.express/files/typescript/src/lib/env.ts"],
    ["javascript", "backend.express/files/javascript/src/lib/env.js"],
  ])("treats an empty PORT as unset in the %s server", async (_language, file) => {
    const env = (await import(pathToFileURL(path.resolve("templates", file)).href)) as {
      readPort: (value: string | undefined) => number;
      readList: (value: string | undefined) => string[];
    };
    expect(env.readPort(undefined)).toBe(4000);
    expect(env.readPort("")).toBe(4000);
    expect(env.readPort("  ")).toBe(4000);
    expect(env.readPort("5050")).toBe(5050);
    expect(() => env.readPort("abc")).toThrow("PORT must be an integer");
    expect(() => env.readPort("70000")).toThrow("PORT must be an integer");
    expect(env.readList(" http://a.test, ,http://b.test ")).toEqual(["http://a.test", "http://b.test"]);
    expect(env.readList("")).toEqual([]);
  });

  it("reads PORT through the helper in both server templates", async () => {
    for (const file of ["typescript/src/server.ts", "javascript/src/server.js"]) {
      const server = await read(path.resolve("templates/backend.express/files"), file);
      expect(server).toContain("readPort(process.env.PORT)");
      expect(server).not.toContain("Number(process.env.PORT");
    }
  });
});

describe("Flow backend: self-hosted auth (F16)", () => {
  it.each(["typescript", "javascript"] as const)(
    "wires requireAuth, a protected route, a rate limit and a startup secret check (%s)",
    async (language) => {
      const output = await generate(fullstack("next", { auth: "self-hosted" }, language));
      const extension = language === "typescript" ? "ts" : "js";
      const server = await read(output, `backend/src/server.${extension}`);
      expect(server).toContain('app.get("/api/me", requireAuth, meHandler)');
      const check = server.indexOf("assertAuthConfig();");
      expect(check).toBeGreaterThan(server.indexOf("// @praxis:startup"));
      expect(check).toBeLessThan(server.indexOf("await prisma.$connect()"));
      expect(check).toBeLessThan(server.indexOf("app.listen("));
      const routes = await read(output, `backend/src/auth/routes.${extension}`);
      expect(routes).toContain("rateLimit(");
      expect(routes).toContain("parseCredentials(");
      expect(await exists(output, `backend/src/auth/require-auth.${extension}`)).toBe(true);
      expect((await readJson(output, "backend/package.json")).dependencies["express-rate-limit"])
        .toBeDefined();
    },
  );

  it.each([
    ["typescript", "auth.self-hosted/files/typescript/src/auth/validation.ts"],
    ["javascript", "auth.self-hosted/files/javascript/src/auth/validation.js"],
  ])("normalises emails and validates credentials and secrets (%s)", async (_language, file) => {
    const validation = (await import(pathToFileURL(path.resolve("templates", file)).href)) as {
      normalizeEmail: (value: unknown) => string | undefined;
      parseCredentials: (body: unknown, options: { registering: boolean }) =>
        { ok: true; email: string; password: string } | { ok: false; error: string };
      validateJwtSecret: (value: string | undefined) => string;
    };
    expect(validation.normalizeEmail("  Ada@Example.COM ")).toBe("ada@example.com");
    expect(validation.normalizeEmail("not-an-email")).toBeUndefined();
    expect(validation.normalizeEmail(42)).toBeUndefined();
    expect(validation.parseCredentials(undefined, { registering: true }).ok).toBe(false);
    expect(validation.parseCredentials({ email: "a@b.co", password: 12345678 }, { registering: false }).ok)
      .toBe(false);
    expect(validation.parseCredentials({ email: "a@b.co", password: "short" }, { registering: true }).ok)
      .toBe(false);
    expect(validation.parseCredentials({ email: "a@b.co", password: "short" }, { registering: false }))
      .toEqual({ ok: true, email: "a@b.co", password: "short" });
    expect(validation.parseCredentials({ email: "A@B.co", password: "x".repeat(73) }, { registering: true }).ok)
      .toBe(false);
    expect(validation.parseCredentials({ email: " A@B.co", password: "long-enough" }, { registering: true }))
      .toEqual({ ok: true, email: "a@b.co", password: "long-enough" });
    expect(() => validation.validateJwtSecret(undefined)).toThrow("JWT_SECRET must be set");
    expect(() => validation.validateJwtSecret("")).toThrow("JWT_SECRET must be set");
    expect(() => validation.validateJwtSecret("too-short")).toThrow("JWT_SECRET must be set");
    expect(validation.validateJwtSecret("x".repeat(32))).toBe("x".repeat(32));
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
      if (apiKey) expect(api).toContain(apiKey);
      const server = await read(output, "backend/src/server.ts");
      expect(server).toContain("cors({ origin:");
      expect(server).toContain("process.env.CORS_ORIGIN");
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
      "# set JWT_SECRET in backend/.env (32+ random characters)",
      "npm install",
      "cd backend && npm run db:migrate && cd ..",
      "npm run dev",
    ]);
    expect(steps).not.toContain("npm run dev:frontend");
  });

  it("prints backend-only and MongoDB steps without workspace paths", () => {
    const config = quickConfig("api");
    config.projectType = "backend";
    config.frontend = undefined;
    config.backend!.database = "mongo";
    config.packageManager = "pnpm";
    expect(flowSteps(config, "/work/api", () => true)).toEqual([
      "cp .env.example .env",
      "# set JWT_SECRET in .env (32+ random characters)",
      "pnpm run db:push",
      "pnpm run dev",
    ]);
  });
});
