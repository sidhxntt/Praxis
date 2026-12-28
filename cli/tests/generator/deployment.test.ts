import { execFileSync } from "node:child_process";
import { access, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { composeProject } from "../../src/composer/compose";
import {
  FrontendFramework,
  LegacyPraxisConfig,
  PackageManager,
  validateConfig,
} from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

type Input = Omit<
  LegacyPraxisConfig,
  "schemaVersion" | "installDependencies" | "initializeGit" | "packageManager"
> & { packageManager?: PackageManager };

async function generate(input: Input): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-deploy-"));
  roots.push(root);
  const config = validateConfig({
    schemaVersion: 1,
    packageManager: "npm",
    ...input,
    installDependencies: false,
    initializeGit: false,
  });
  return generateProject(config, { cwd: root });
}

async function exists(file: string): Promise<boolean> {
  return access(file).then(() => true, () => false);
}

function dockerAvailable(): boolean {
  try {
    execFileSync("docker", ["compose", "version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

const frameworks: FrontendFramework[] = ["next", "vite", "vue", "astro", "angular"];
const staticFrameworks: FrontendFramework[] = ["vite", "vue", "astro", "angular"];

describe("Docker deployment output", () => {
  it.each(frameworks)("writes the Dockerfile the compose file names for %s (F7)", async (framework) => {
    const output = await generate({
      name: `docker-${framework}`,
      projectType: "frontend",
      language: "typescript",
      frontend: { framework, styling: "tailwind-shadcn" },
      deployment: ["docker"],
    });
    const compose = await readFile(path.join(output, "docker-compose.yml"), "utf8");
    expect(compose).toContain("dockerfile: Dockerfile.frontend");
    expect(await exists(path.join(output, "Dockerfile.frontend"))).toBe(true);
    expect(await exists(path.join(output, ".dockerignore"))).toBe(true);
    const isStatic = staticFrameworks.includes(framework);
    expect(await exists(path.join(output, "nginx.conf"))).toBe(isStatic);
    expect(compose).toContain(isStatic ? '"127.0.0.1:3000:80"' : '"127.0.0.1:3000:3000"');
  });

  it("serves the Angular browser bundle", async () => {
    const output = await generate({
      name: "docker-angular-bundle",
      projectType: "frontend",
      language: "typescript",
      frontend: { framework: "angular", styling: "tailwind-shadcn" },
      deployment: ["docker"],
    });
    expect(await readFile(path.join(output, "Dockerfile.frontend"), "utf8"))
      .toContain("COPY --from=build /app/dist/app/browser /usr/share/nginx/html");
  });

  it("does not write a backend image into a frontend-only project (F19)", async () => {
    const output = await generate({
      name: "frontend-only",
      projectType: "frontend",
      language: "typescript",
      frontend: { framework: "next", styling: "tailwind-shadcn" },
      deployment: ["docker"],
    });
    expect(await exists(path.join(output, "Dockerfile.backend"))).toBe(false);
    expect(await readFile(path.join(output, "docker-compose.yml"), "utf8"))
      .not.toContain("backend");
  });

  it("copies public/ into the Next.js runtime image (F19)", async () => {
    const output = await generate({
      name: "next-public",
      projectType: "frontend",
      language: "typescript",
      frontend: { framework: "next", styling: "tailwind-shadcn" },
      deployment: ["docker"],
    });
    const dockerfile = await readFile(path.join(output, "Dockerfile.frontend"), "utf8");
    expect(dockerfile).toContain("mkdir -p public");
    expect(dockerfile).toContain("COPY --from=build /app/public ./public");
  });

  it("adds a healthy PostgreSQL service, an internal DATABASE_URL and a one-shot migrate service (F8)", async () => {
    const output = await generate({
      name: "docker-postgres",
      projectType: "fullstack",
      language: "typescript",
      frontend: { framework: "vue", styling: "tailwind-shadcn" },
      backend: { framework: "express", database: "postgres", auth: "none", cache: "none" },
      deployment: ["docker"],
    });
    const compose = await readFile(path.join(output, "docker-compose.yml"), "utf8");
    expect(compose).toContain("  postgres:\n    image: postgres:17.12-alpine");
    expect(compose).toMatch(/ {2}postgres:[\s\S]*?healthcheck:/);
    expect(compose).toContain("DATABASE_URL: postgresql://app:app@postgres:5432/app");
    expect(compose).toContain("      postgres:\n        condition: service_healthy");
    expect(compose).toContain("      migrate:\n        condition: service_completed_successfully");
    expect(compose).toContain("volumes:\n  postgres-data:");
    // Migrations run in the image's migrate target, never when the API starts.
    expect(compose).toContain("      dockerfile: backend/Dockerfile\n      target: migrate\n");
    expect(compose).not.toContain("command:");
    const dockerfile = await readFile(path.join(output, "backend/Dockerfile"), "utf8");
    expect(dockerfile).toContain("FROM build AS migrate");
    expect(dockerfile).toContain('CMD ["prisma", "migrate", "deploy"]');
  });

  it("puts the database, the migration and the cache under one depends_on mapping", async () => {
    const output = await generate({
      name: "docker-db-cache",
      projectType: "backend",
      language: "typescript",
      backend: { framework: "express", database: "postgres", auth: "none", cache: "redis" },
      deployment: ["docker"],
    });
    const compose = await readFile(path.join(output, "docker-compose.yml"), "utf8");
    const api = compose.slice(compose.indexOf("\n  api:\n"));
    expect(api.match(/^ {4}depends_on:$/gm)).toHaveLength(1);
    expect(api).toContain(
      // PostgreSQL is reached through the migrate job, which waits for it to be healthy.
      "    depends_on:\n      migrate:\n        condition: service_completed_successfully\n      redis:\n        condition: service_healthy\n",
    );
    expect(compose).toContain("      REDIS_URL: redis://redis:6379/0\n");
    expect(compose).toContain("volumes:\n  postgres-data:\n  redis-data:\n");
  });

  it("gives a 1.x backend without a database PostgreSQL, since every server backend has it in 2.0", async () => {
    const output = await generate({
      name: "docker-no-db",
      projectType: "backend",
      language: "typescript",
      backend: { framework: "express", database: "none", auth: "none", cache: "none" },
      deployment: ["docker"],
    });
    const compose = await readFile(path.join(output, "docker-compose.yml"), "utf8");
    expect(compose).toContain("DATABASE_URL: postgresql://app:app@postgres:5432/app");
    expect(await readFile(path.join(output, "Dockerfile"), "utf8")).toContain("COPY prisma ./prisma");
  });

  it("binds published ports to loopback and labels local defaults", async () => {
    const output = await generate({
      name: "docker-labels",
      projectType: "fullstack",
      language: "typescript",
      frontend: { framework: "next", styling: "tailwind-shadcn" },
      backend: { framework: "express", database: "postgres", auth: "none", cache: "none" },
      deployment: ["docker"],
    });
    const compose = await readFile(path.join(output, "docker-compose.yml"), "utf8");
    const ports = [...compose.matchAll(/^\s+- "([^"]+)"$/gm)].map((match) => match[1]);
    expect(ports.length).toBeGreaterThan(1);
    for (const port of ports) expect(port).toMatch(/^127\.0\.0\.1:/);
    expect(compose).toContain("local-development defaults");
    expect(compose).toMatch(/POSTGRES_USER: app\n\s+POSTGRES_PASSWORD: app/);
    // Both images build from the repository root, so one .dockerignore there
    // applies to both.
    expect(await exists(path.join(output, ".dockerignore"))).toBe(true);
    expect(await exists(path.join(output, "frontend/.dockerignore"))).toBe(false);
    expect(await exists(path.join(output, "backend/.dockerignore"))).toBe(false);
  });

  it("passes a frontend's public build-time variables to its image as build args", async () => {
    const output = await generate({
      name: "docker-build-args",
      projectType: "fullstack",
      language: "typescript",
      frontend: { framework: "next", styling: "tailwind-shadcn" },
      backend: { framework: "express", database: "postgres", auth: "clerk", cache: "none" },
      deployment: ["docker"],
    });
    const compose = await readFile(path.join(output, "docker-compose.yml"), "utf8");
    // A key with a local value in .env.example defaults to it; a blank one is
    // passed only when set, and the frontend's build check names it if not.
    expect(compose).toContain("      dockerfile: frontend/Dockerfile.frontend\n      args:\n        - NEXT_PUBLIC_API_URL=${NEXT_PUBLIC_API_URL:-http://localhost:4000}\n");
    expect(compose).toContain("        - NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY\n");
    const dockerfile = await readFile(path.join(output, "frontend/Dockerfile.frontend"), "utf8");
    expect(dockerfile).toContain("ARG NEXT_PUBLIC_API_URL\nARG NEXT_PUBLIC_APP_URL\nARG NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY\nRUN mkdir -p public");
    expect(dockerfile).not.toContain("@praxis:build-args");
    expect(compose).not.toContain("@praxis:build-args");
    // Nothing secret is a build arg: only the browser-visible prefixes.
    expect(compose).not.toContain("CLERK_SECRET_KEY");
    // An Angular build reads one public setting, the site's address (seo.mjs).
    const angular = await generate({
      name: "docker-angular-args",
      projectType: "frontend",
      language: "typescript",
      frontend: { framework: "angular", styling: "tailwind-shadcn" },
      deployment: ["docker"],
    });
    expect(await readFile(path.join(angular, "docker-compose.yml"), "utf8")).toContain("      args:\n        - PUBLIC_APP_URL\n");
    const angularDockerfile = await readFile(path.join(angular, "Dockerfile.frontend"), "utf8");
    expect(angularDockerfile).toContain("ARG PUBLIC_APP_URL\n");
    expect(angularDockerfile).not.toContain("@praxis");
  });

  it.runIf(dockerAvailable())("produces compose files that docker compose accepts", async () => {
    const cases: Input[] = [
      {
        name: "valid-fullstack",
        projectType: "fullstack",
        language: "typescript",
        frontend: { framework: "angular", styling: "tailwind-shadcn" },
        backend: { framework: "express", database: "mongo", auth: "none", cache: "memcached" },
        deployment: ["docker"],
      },
      {
        name: "valid-backend",
        projectType: "backend",
        language: "javascript",
        backend: { framework: "express", database: "postgres", auth: "none", cache: "redis" },
        deployment: ["docker"],
      },
      {
        name: "valid-frontend",
        projectType: "frontend",
        language: "javascript",
        frontend: { framework: "astro", styling: "tailwind-shadcn" },
        deployment: ["docker"],
      },
    ];
    for (const input of cases) {
      const output = await generate(input);
      expect(() => execFileSync("docker", ["compose", "config", "--quiet"], { cwd: output, stdio: "pipe" }))
        .not.toThrow();
    }
  }, 30_000);
});

describe("full-stack images build from the workspace root (F19)", () => {
  const fullstack = (
    packageManager: PackageManager,
    database: "none" | "postgres" = "postgres",
    framework: FrontendFramework = "next",
  ): Input => ({
    name: `ws-${packageManager}-${database}-${framework}`,
    projectType: "fullstack",
    language: "typescript",
    frontend: { framework, styling: "tailwind-shadcn" },
    backend: { framework: "express", database, auth: "none", cache: "none" },
    deployment: ["docker"],
    packageManager,
  });

  it("points both compose services at the root context and their Dockerfiles", async () => {
    const output = await generate(fullstack("pnpm"));
    const compose = await readFile(path.join(output, "docker-compose.yml"), "utf8");
    expect(compose).toContain("  api:\n    build:\n      context: .\n      dockerfile: backend/Dockerfile\n");
    expect(compose).toContain("    build:\n      context: .\n      dockerfile: frontend/Dockerfile.frontend\n");
    expect(compose).not.toMatch(/context: \.\/(backend|frontend)/);
    const ignore = (await readFile(path.join(output, ".dockerignore"), "utf8")).split("\n");
    for (const pattern of ["**/node_modules", "**/.env", "**/.env.*", "!**/.env.example", "**/.next", "**/.npmrc"]) {
      expect(ignore, pattern).toContain(pattern);
    }
  });

  it.each([
    {
      packageManager: "npm" as const,
      lockfile: "package-lock.json",
      backend: "npm ci --workspace backend",
      backendProd: "npm ci --omit=dev --workspace backend",
      frontend: "npm ci --workspace frontend",
      frontendProd: "npm ci --omit=dev --workspace frontend",
    },
    {
      packageManager: "pnpm" as const,
      lockfile: "pnpm-lock.yaml",
      backend: "pnpm install --frozen-lockfile --filter ./backend",
      backendProd: "pnpm install --frozen-lockfile --prod --filter ./backend",
      frontend: "pnpm install --frozen-lockfile --filter ./frontend",
      frontendProd: "pnpm install --frozen-lockfile --prod --filter ./frontend",
    },
    {
      // Yarn 1 has no filtered install: it installs every workspace.
      packageManager: "yarn" as const,
      lockfile: "yarn.lock",
      backend: "yarn install --frozen-lockfile",
      backendProd: "yarn install --frozen-lockfile --production",
      frontend: "yarn install --frozen-lockfile",
      frontendProd: "yarn install --frozen-lockfile --production",
    },
    {
      packageManager: "bun" as const,
      lockfile: "bun.lock",
      backend: "bun install --frozen-lockfile --filter ./backend",
      backendProd: "bun install --frozen-lockfile --production --filter ./backend",
      frontend: "bun install --frozen-lockfile --filter ./frontend",
      frontendProd: "bun install --frozen-lockfile --production --filter ./frontend",
    },
  ])("installs each $packageManager package from the root lockfile and install policy", async (expected) => {
    // Every server backend has PostgreSQL in 2.0: the backend image installs the workspace, whose install generates the Prisma client.
    const output = await generate(fullstack(expected.packageManager, "postgres"));
    const backend = await readFile(path.join(output, "backend/Dockerfile"), "utf8");
    const frontend = await readFile(path.join(output, "frontend/Dockerfile.frontend"), "utf8");
    for (const [name, dockerfile] of [["backend", backend], ["frontend", frontend]] as const) {
      expect(dockerfile, name).not.toMatch(/\{\{\w+\}\}/);
      // The root manifest, the lockfile, pnpm-workspace.yaml (allowBuilds and
      // overrides) and every workspace manifest the lockfile describes.
      expect(dockerfile, name).toContain(`COPY package.json ${expected.lockfile}* pnpm-workspace.yaml* ./\n`);
      if (expected.packageManager === "yarn") {
        // Yarn 1 installs every workspace whose package.json is present, so
        // each image gets only its own workspace's manifest.
        expect(dockerfile, name).toContain(`COPY ${name}/package.json ./${name}/\n`);
        const other = name === "backend" ? "frontend" : "backend";
        expect(dockerfile, name).not.toContain(`COPY ${other}/package.json`);
      } else {
        expect(dockerfile, name).toContain("COPY backend/package.json ./backend/\n");
        expect(dockerfile, name).toContain("COPY frontend/package.json ./frontend/\n");
      }
      expect(dockerfile, name).toContain(`RUN test -f ${expected.lockfile} || {`);
      expect(dockerfile, name).toMatch(/RUN --mount=type=cache,target=\S+ /);
      expect(dockerfile, name).not.toMatch(new RegExp(`\\b${expected.packageManager} install\\s*$`, "m"));
    }
    expect(backend).toContain(` ${expected.backend}\n`);
    expect(backend).toContain(` ${expected.backendProd} --ignore-scripts\n`);
    expect(backend).toContain(`RUN ${expected.packageManager} run build\n`);
    expect(backend).toContain("COPY backend ./backend\nWORKDIR /app/backend\n");
    expect(frontend).toContain(` ${expected.frontend}\n`);
    expect(frontend).toContain(` ${expected.frontendProd}\n`);
    expect(frontend).toContain("COPY frontend ./frontend\nWORKDIR /app/frontend\n");
  });

  it("generates the Prisma client in the backend folder and runs prisma from PATH", async () => {
    const output = await generate(fullstack("pnpm", "postgres", "vue"));
    const backend = await readFile(path.join(output, "backend/Dockerfile"), "utf8");
    expect(backend).toContain("COPY backend/prisma ./backend/prisma\n");
    expect(backend).toContain("ENV PATH=/app/backend/node_modules/.bin:/app/node_modules/.bin:$PATH");
    // `build` is `prisma generate && tsc`; the migrate target runs `prisma migrate deploy` from PATH.
    expect(backend).toContain("RUN pnpm run build\n");
    expect(backend).toContain('CMD ["prisma", "migrate", "deploy"]');
    const compose = await readFile(path.join(output, "docker-compose.yml"), "utf8");
    expect(compose).not.toContain("prisma migrate deploy &&");
    const frontend = await readFile(path.join(output, "frontend/Dockerfile.frontend"), "utf8");
    expect(frontend).toContain("COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf");
    expect(frontend).toContain("COPY --from=build /app/frontend/dist /usr/share/nginx/html");
  });

  it.each(["npm", "pnpm", "yarn", "bun"] as const)(
    "keeps the backend's Prisma schema out of the %s frontend image",
    async (packageManager) => {
      // No install in the frontend image covers the backend: npm, pnpm and Bun
      // filter to the frontend, and Yarn 1 sees only the frontend's manifest,
      // so the backend's postinstall (prisma generate) never runs there.
      const output = await generate(fullstack(packageManager, "postgres"));
      const frontend = await readFile(path.join(output, "frontend/Dockerfile.frontend"), "utf8");
      expect(frontend).not.toContain("backend/prisma");
      expect(await readFile(path.join(output, "backend/Dockerfile"), "utf8"))
        .toContain("COPY backend/prisma ./backend/prisma\n");
    },
  );

  it("keeps single-package images on their own folder with a frozen install", async () => {
    const backendOnly = await generate({
      name: "single-backend",
      projectType: "backend",
      language: "typescript",
      backend: { framework: "express", database: "postgres", auth: "none", cache: "none" },
      deployment: ["docker"],
      packageManager: "pnpm",
    });
    const backend = await readFile(path.join(backendOnly, "Dockerfile"), "utf8");
    expect(backend).not.toMatch(/backend\/|frontend\//);
    expect(backend).toContain("COPY package.json pnpm-lock.yaml* pnpm-workspace.yaml* ./\n");
    expect(backend).toMatch(/RUN (--mount=type=cache,target=\S+ )+pnpm install --frozen-lockfile\n/);
    expect(backend).toContain("ENV PATH=/app/node_modules/.bin:$PATH");
    expect(await readFile(path.join(backendOnly, "docker-compose.yml"), "utf8"))
      .toContain("  api:\n    build:\n      context: .\n    env_file:\n");

    const frontendOnly = await generate({
      name: "single-frontend",
      projectType: "frontend",
      language: "typescript",
      frontend: { framework: "vue", styling: "tailwind-shadcn" },
      deployment: ["docker"],
    });
    const frontend = await readFile(path.join(frontendOnly, "Dockerfile.frontend"), "utf8");
    expect(frontend).toContain("COPY package.json package-lock.json* pnpm-workspace.yaml* ./\n");
    expect(frontend).toMatch(/RUN --mount=type=cache,target=\S+ npm ci\n/);
    expect(frontend).not.toContain("frontend/");
  });
});

describe("deployment files use the chosen package manager (F19)", () => {
  it.each(["pnpm", "yarn", "bun"] as const)("uses %s everywhere", async (packageManager) => {
    const output = await generate({
      name: `pm-${packageManager}`,
      projectType: "fullstack",
      language: "typescript",
      frontend: { framework: "next", styling: "tailwind-shadcn" },
      backend: { framework: "express", database: "none", auth: "none", cache: "none" },
      deployment: ["docker", "vercel", "railway", "render"],
      packageManager,
    });
    const files = [
      "frontend/Dockerfile.frontend",
      "backend/Dockerfile",
      "frontend/vercel.json",
      ".railway/railway.ts",
      "render.yaml",
    ];
    for (const file of files) {
      const text = await readFile(path.join(output, file), "utf8");
      // The only npm left is the one that installs Bun inside the image.
      const withoutBootstrap = text
        .replace(/npm install --global bun@\S+/g, "")
        .replace(/# npm and Bun are installed at it/g, "");
      expect(withoutBootstrap, file).not.toMatch(/\bnpm\b/);
      // A script run, filtered to the backend workspace where it applies.
      expect(text, file).toMatch(new RegExp(`\\b${packageManager}\\b[^\\n]*\\brun\\b`));
      expect(text, file).not.toContain("{{");
    }
    const vercel = JSON.parse(await readFile(path.join(output, "frontend/vercel.json"), "utf8"));
    expect(vercel.installCommand).toBe(`${packageManager} install --frozen-lockfile`);
    const render = await readFile(path.join(output, "render.yaml"), "utf8");
    expect(render).not.toContain("rootDir");
    expect(render).not.toMatch(/key: NODE_ENV/);
  });

  it("does not point a backend-only Render service at a workspace folder", async () => {
    const output = await generate({
      name: "render-backend",
      projectType: "backend",
      language: "typescript",
      backend: { framework: "express", database: "none", auth: "none", cache: "none" },
      deployment: ["render"],
    });
    const render = await readFile(path.join(output, "render.yaml"), "utf8");
    expect(render).not.toContain("rootDir");
    expect(render).not.toContain("buildFilter");
    expect(render).toContain("buildCommand: npm ci && npm run build");
  });
});

describe("database selector", () => {
  async function fixture(): Promise<string> {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-db-selector-"));
    roots.push(root);
    const moduleRoot = path.join(root, "templates", "probe");
    for (const name of ["none", "postgres"]) {
      await mkdir(path.join(moduleRoot, "files", name), { recursive: true });
      await writeFile(path.join(moduleRoot, "files", name, `${name}.txt`), name);
    }
    await writeFile(path.join(moduleRoot, "manifest.json"), JSON.stringify({
      id: "probe",
      overlays: [
        { scope: "root", source: "files/none", database: "none" },
        { scope: "root", source: "files/postgres", database: "postgres" },
      ],
    }));
    return root;
  }

  it.each([
    { projectType: "frontend" as const, database: undefined, expected: [] },
    // A 1.x database "none" is read as PostgreSQL in 2.0.
    { projectType: "backend" as const, database: "none" as const, expected: ["postgres.txt"] },
    { projectType: "backend" as const, database: "postgres" as const, expected: ["postgres.txt"] },
  ])("matches $projectType projects with database $database", async ({ projectType, database, expected }) => {
    const root = await fixture();
    const config = validateConfig({
      schemaVersion: 1,
      name: "probe-app",
      projectType,
      language: "typescript",
      ...(projectType === "frontend"
        ? { frontend: { framework: "vite", styling: "tailwind-shadcn" } }
        : { backend: { framework: "express", database, auth: "none", cache: "none" } }),
      deployment: [],
      packageManager: "npm",
      installDependencies: false,
      initializeGit: false,
    });
    const destination = path.join(root, "out");
    await composeProject(config, ["probe"], { templatesRoot: path.join(root, "templates"), destination });
    for (const name of ["none.txt", "postgres.txt"]) {
      expect(await exists(path.join(destination, name)), name).toBe(expected.includes(name));
    }
  });
});
