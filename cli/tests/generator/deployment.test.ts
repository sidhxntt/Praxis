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

  it.each([
    { database: "postgres" as const, image: "postgres:16-alpine", url: "postgresql://app:app@postgres:5432/app", apply: "prisma migrate deploy" },
    { database: "mongo" as const, image: "mongo:7", url: "mongodb://mongo:27017/app", apply: "prisma db push" },
  ])("adds a healthy $database service and an internal DATABASE_URL (F8)", async ({ database, image, url, apply }) => {
    const output = await generate({
      name: `docker-${database}`,
      projectType: "fullstack",
      language: "typescript",
      frontend: { framework: "vue", styling: "tailwind-shadcn" },
      backend: { framework: "express", database, auth: "none", cache: "none" },
      deployment: ["docker"],
    });
    const compose = await readFile(path.join(output, "docker-compose.yml"), "utf8");
    expect(compose).toContain(`  ${database}:\n    image: ${image}`);
    expect(compose).toMatch(new RegExp(`  ${database}:[\\s\\S]*?healthcheck:`));
    expect(compose).toContain(`DATABASE_URL: ${url}`);
    expect(compose).toContain(`      ${database}:\n        condition: service_healthy`);
    expect(compose).toContain(`volumes:\n  ${database}-data:`);
    expect(compose).toContain(apply);
    const dockerfile = await readFile(path.join(output, "backend/Dockerfile.backend"), "utf8");
    expect(dockerfile).toContain("prisma generate");
    expect(dockerfile).toContain("apk add --no-cache openssl");
  });

  it("puts the database and the cache under one depends_on mapping", async () => {
    const output = await generate({
      name: "docker-db-cache",
      projectType: "backend",
      language: "javascript",
      backend: { framework: "express", database: "postgres", auth: "none", cache: "redis" },
      deployment: ["docker"],
    });
    const compose = await readFile(path.join(output, "docker-compose.yml"), "utf8");
    expect(compose.match(/^ {4}depends_on:$/gm)).toHaveLength(1);
    expect(compose).toContain(
      "    depends_on:\n      cache:\n        condition: service_healthy\n      postgres:\n        condition: service_healthy\n",
    );
    expect(compose).toContain("exec node src/server.js");
  });

  it("writes no database wiring when no database is chosen", async () => {
    const output = await generate({
      name: "docker-no-db",
      projectType: "backend",
      language: "typescript",
      backend: { framework: "express", database: "none", auth: "none", cache: "none" },
      deployment: ["docker"],
    });
    const compose = await readFile(path.join(output, "docker-compose.yml"), "utf8");
    expect(compose).not.toMatch(/postgres|mongo|DATABASE_URL|depends_on/);
    expect(await readFile(path.join(output, "Dockerfile.backend"), "utf8"))
      .not.toContain("prisma");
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
    expect(ports.length).toBeGreaterThan(0);
    for (const port of ports) expect(port).toMatch(/^127\.0\.0\.1:/);
    expect(compose).toContain("local-development default");
    expect(compose).toMatch(/Local-development credentials[^\n]*\n\s+POSTGRES_USER: app\n\s+POSTGRES_PASSWORD: app/);
    expect(await exists(path.join(output, "frontend/.dockerignore"))).toBe(true);
    expect(await exists(path.join(output, "backend/.dockerignore"))).toBe(true);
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
      "backend/Dockerfile.backend",
      "frontend/vercel.json",
      "backend/railway.json",
      "render.yaml",
    ];
    for (const file of files) {
      const text = await readFile(path.join(output, file), "utf8");
      // The only npm left is the one that bootstraps Bun inside the image.
      const withoutBootstrap = text
        .replace(/case "\$PACKAGE_MANAGER" in npm\) ;; bun\) npm install -g bun@1 ;;/g, "")
        .replace(/npm ships with Node|Bun is installed from npm/g, "");
      expect(withoutBootstrap, file).not.toMatch(/\bnpm\b/);
      expect(text, file).toContain(`${packageManager} run`);
      expect(text, file).not.toContain("{{");
    }
    const vercel = JSON.parse(await readFile(path.join(output, "frontend/vercel.json"), "utf8"));
    expect(vercel.installCommand).toBe(`${packageManager} install`);
    const render = await readFile(path.join(output, "render.yaml"), "utf8");
    expect(render).toContain("rootDir: backend");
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
    expect(render).toContain("buildCommand: npm install && npm run build");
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
    { projectType: "backend" as const, database: "none" as const, expected: ["none.txt"] },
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
