import { readdir, readFile, rm, mkdtemp, access } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  LegacyPraxisConfig,
  PackageManager,
  validateConfig,
} from "../../src/config/schema";
import { installFrozen, lockfileName } from "../../src/composer/packageManagers";
import { generateProject } from "../../src/generator/generate";
import { unsupportedYarn } from "../../src/generator/environment";

const templatesRoot = path.resolve(__dirname, "../../templates");
const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

type Input = Omit<
  LegacyPraxisConfig,
  "schemaVersion" | "installDependencies" | "initializeGit" | "packageManager"
> & { packageManager?: PackageManager };

async function generate(input: Input): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-pm-"));
  roots.push(root);
  const config = validateConfig({
    schemaVersion: 3,
    packageManager: "npm",
    ...input,
    installDependencies: false,
    initializeGit: false,
  });
  return generateProject(config, { cwd: root });
}

async function json(file: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>;
}

async function exists(file: string): Promise<boolean> {
  return access(file).then(() => true, () => false);
}

const backend = (database: "postgres" | "mongo" | "none", auth: "self-hosted" | "clerk" | "none" = "none") =>
  ({ framework: "express", database, auth, cache: "none" }) as const;

// Prisma 7 in server.express: effect is pinned past GHSA-7589-6fvf-x4pw and mysql2 past
// GHSA-f763-mv98-7rv9, each only where Prisma pins it, in each package manager's spelling.
const PRISMA_OVERRIDES = { "@prisma/config": { effect: "3.22.6" }, prisma: { mysql2: "3.26.1" } };
const PRISMA_OVERRIDES_FOR: Record<"npm" | "bun" | "yarn", Record<string, unknown>> = {
  npm: PRISMA_OVERRIDES,
  // Bun reads top-level overrides only.
  bun: { effect: "3.22.6", mysql2: "3.26.1" },
  yarn: { "**/@prisma/config/effect": "3.22.6", "**/prisma/mysql2": "3.26.1" },
};

/** Every version an overrides object holds, npm's nested scopes included. */
function overrideVersions(record: Record<string, unknown>, prefix = ""): Array<[string, string]> {
  return Object.entries(record).flatMap(([name, value]) => (typeof value === "string"
    ? [[`${prefix}${name}`, value] as [string, string]]
    : overrideVersions(value as Record<string, unknown>, `${prefix}${name}>`)));
}
const EXACT = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

describe("exact pins (F21)", () => {
  async function flowPackageSources(): Promise<Array<{ file: string; record: Record<string, string> }>> {
    const sources: Array<{ file: string; record: Record<string, string> }> = [];
    for (const module of await readdir(templatesRoot)) {
      // Pro stacks pin Python and Go dependencies in their own files.
      if (module.startsWith("pro.")) continue;
      const manifest = await json(path.join(templatesRoot, module, "manifest.json")).catch(() => undefined);
      for (const contribution of (manifest?.packages as Array<Record<string, unknown>> | undefined) ?? []) {
        for (const field of ["dependencies", "devDependencies", "overrides"]) {
          if (contribution[field]) sources.push({ file: `${module}/manifest.json ${field}`, record: contribution[field] as Record<string, string> });
        }
      }
      const pending = [path.join(templatesRoot, module)];
      while (pending.length > 0) {
        const directory = pending.pop()!;
        for (const entry of await readdir(directory, { withFileTypes: true })) {
          const full = path.join(directory, entry.name);
          if (entry.isDirectory()) pending.push(full);
          else if (entry.name === "package.json") {
            const packageJson = await json(full);
            for (const field of ["dependencies", "devDependencies"]) {
              if (packageJson[field]) sources.push({ file: path.relative(templatesRoot, full), record: packageJson[field] as Record<string, string> });
            }
          }
        }
      }
    }
    return sources;
  }

  it("pins every direct dependency a Flow template writes to an exact version", async () => {
    const ranges: string[] = [];
    for (const { file, record } of await flowPackageSources()) {
      for (const [name, version] of Object.entries(record)) {
        if (!EXACT.test(version)) ranges.push(`${file}: ${name}@${version}`);
      }
    }
    expect(ranges).toEqual([]);
  });

  it("writes only exact versions into a generated fullstack project", async () => {
    const output = await generate({
      name: "pins",
      projectType: "fullstack",
      language: "typescript",
      frontend: { framework: "next", styling: "tailwind-shadcn" },
      backend: backend("postgres", "self-hosted"),
      deployment: [],
    });
    for (const file of ["package.json", "frontend/package.json", "backend/package.json"]) {
      const packageJson = await json(path.join(output, file));
      for (const field of ["dependencies", "devDependencies", "overrides"]) {
        for (const [name, version] of overrideVersions((packageJson[field] ?? {}) as Record<string, unknown>)) {
          expect(version, `${file} ${name}`).toMatch(EXACT);
        }
      }
    }
    const readme = await readFile(path.join(output, "README.md"), "utf8");
    expect(readme).toContain("## Dependencies");
    expect(readme).toContain("pinned to an exact version");
    expect(readme).toContain("package-lock.json");
  });
});

describe("Prisma advisories are overridden for every package manager", () => {
  const cases: Array<{ packageManager: "npm" | "bun" | "yarn"; field: string }> = [
    { packageManager: "npm", field: "overrides" },
    { packageManager: "bun", field: "overrides" },
    { packageManager: "yarn", field: "resolutions" },
  ];

  it.each(cases)("$packageManager reads $field from the install root", async ({ packageManager, field }) => {
    for (const database of ["postgres", "mongo"] as const) {
      const output = await generate({
        name: `prisma-${packageManager}-${database}`,
        projectType: "backend",
        language: "typescript",
        backend: backend(database),
        deployment: [],
        packageManager,
      });
      const packageJson = await json(path.join(output, "package.json"));
      expect(packageJson[field]).toEqual(PRISMA_OVERRIDES_FOR[packageManager]);
      expect(await exists(path.join(output, "pnpm-workspace.yaml"))).toBe(false);
    }
  });

  it("pnpm reads overrides from pnpm-workspace.yaml, at the workspace root of a fullstack project", async () => {
    const output = await generate({
      name: "prisma-pnpm",
      projectType: "fullstack",
      language: "typescript",
      frontend: { framework: "next", styling: "tailwind-shadcn" },
      backend: backend("postgres", "self-hosted"),
      deployment: [],
      packageManager: "pnpm",
    });
    const workspace = await readFile(path.join(output, "pnpm-workspace.yaml"), "utf8");
    expect(workspace).toMatch(/^packages:\n {2}- frontend\n {2}- backend\n/);
    expect(workspace).toContain('overrides:\n  "@prisma/config>effect": "3.22.6"\n  "prisma>mysql2": "3.26.1"\n');
    for (const file of ["package.json", "backend/package.json"]) {
      const packageJson = await json(path.join(output, file));
      expect(packageJson.overrides, file).toBeUndefined();
      expect(packageJson.pnpm, file).toBeUndefined();
    }
  });

  it("puts npm overrides on the workspace root, where npm reads them", async () => {
    const output = await generate({
      name: "prisma-npm-workspace",
      projectType: "fullstack",
      language: "typescript",
      frontend: { framework: "vite", styling: "tailwind-shadcn" },
      backend: backend("mongo"),
      deployment: [],
    });
    expect((await json(path.join(output, "package.json"))).overrides).toEqual(PRISMA_OVERRIDES);
    expect((await json(path.join(output, "backend/package.json"))).overrides).toBeUndefined();
  });

  // Every server backend has Prisma in 2.0, so a frontend is the project without the Prisma overrides.
  it("writes no overrides when no module needs them", async () => {
    const output = await generate({
      name: "no-overrides",
      projectType: "frontend",
      language: "typescript",
      frontend: { framework: "vite", styling: "tailwind-shadcn" },
      deployment: [],
    });
    expect((await json(path.join(output, "package.json"))).overrides).toBeUndefined();
  });
});

describe("dependency build scripts are approved for the packages a project uses", () => {
  it("writes allowBuilds and the pnpm 10 lists for a pnpm Prisma backend", async () => {
    const output = await generate({
      name: "builds-pnpm",
      projectType: "backend",
      language: "typescript",
      backend: backend("postgres", "self-hosted"),
      deployment: [],
      packageManager: "pnpm",
    });
    const workspace = await readFile(path.join(output, "pnpm-workspace.yaml"), "utf8");
    expect(workspace).toContain(
      'allowBuilds:\n  "@prisma/engines": true\n  "esbuild": true\n  "fsevents": false\n  "prisma": true\n',
    );
    expect(workspace).toContain('onlyBuiltDependencies:\n  - "@prisma/engines"\n  - "esbuild"\n  - "prisma"\n');
    expect(workspace).toContain('ignoredBuiltDependencies:\n  - "fsevents"\n');
    expect(workspace).not.toContain("packages:");
  });

  it("approves esbuild, lmdb and @parcel/watcher for an Angular pnpm frontend", async () => {
    const output = await generate({
      name: "builds-angular",
      projectType: "frontend",
      language: "typescript",
      frontend: { framework: "angular", styling: "tailwind-shadcn" },
      deployment: [],
      packageManager: "pnpm",
    });
    const workspace = await readFile(path.join(output, "pnpm-workspace.yaml"), "utf8");
    for (const name of ["@parcel/watcher", "esbuild", "lmdb", "msgpackr-extract"]) {
      expect(workspace).toContain(`  ${JSON.stringify(name)}: true\n`);
    }
    expect(workspace).not.toContain("prisma");
  });

  // The JavaScript backend (and its esbuild-free approval list) is gone in 2.0 (F1).
  it("refuses Clerk's telemetry notice and approves Prisma for a Clerk backend", async () => {
    const output = await generate({
      name: "builds-clerk",
      projectType: "backend",
      language: "typescript",
      backend: backend("postgres", "clerk"),
      deployment: [],
      packageManager: "pnpm",
    });
    const workspace = await readFile(path.join(output, "pnpm-workspace.yaml"), "utf8");
    expect(workspace).toContain('  "@clerk/shared": false\n');
    expect(workspace).toContain('  "prisma": true\n');
  });

  it("writes allowScripts for npm and trustedDependencies for Bun; nothing for Yarn 1", async () => {
    const input = {
      projectType: "backend" as const,
      language: "typescript" as const,
      backend: backend("postgres", "self-hosted"),
      deployment: [],
    };
    const npm = await json(path.join(await generate({ ...input, name: "builds-npm" }), "package.json"));
    expect(npm.allowScripts).toEqual({
      "@prisma/engines": true,
      esbuild: true,
      fsevents: false,
      prisma: true,
    });
    const bun = await json(path.join(await generate({ ...input, name: "builds-bun", packageManager: "bun" }), "package.json"));
    expect(bun.trustedDependencies).toEqual(["@prisma/engines", "esbuild", "prisma"]);
    expect(bun.allowScripts).toBeUndefined();
    const yarn = await json(path.join(await generate({ ...input, name: "builds-yarn", packageManager: "yarn" }), "package.json"));
    expect(yarn.allowScripts).toBeUndefined();
    expect(yarn.trustedDependencies).toBeUndefined();
  });
});

describe("workspace members are installable by every package manager", () => {
  it("gives frontend/ and backend/ a name and a version, which Yarn 1 requires", async () => {
    const output = await generate({
      name: "yarn-workspace",
      projectType: "fullstack",
      language: "typescript",
      frontend: { framework: "next", styling: "tailwind-shadcn" },
      backend: backend("postgres", "self-hosted"),
      deployment: [],
      packageManager: "yarn",
    });
    for (const scope of ["frontend", "backend"]) {
      const packageJson = await json(path.join(output, scope, "package.json"));
      expect(Object.keys(packageJson).slice(0, 2)).toEqual(["name", "version"]);
      expect(packageJson).toMatchObject({ name: `yarn-workspace-${scope}`, version: "0.1.0" });
    }
    const root = await json(path.join(output, "package.json"));
    expect(root.version).toBeUndefined();
    expect(root.workspaces).toEqual(["frontend", "backend"]);
  });

  it("declares vitest's required vite peer, which Yarn 1 does not install on its own", async () => {
    const output = await generate({
      name: "yarn-peers",
      projectType: "fullstack",
      language: "typescript",
      frontend: { framework: "next", styling: "tailwind-shadcn" },
      backend: backend("none"),
      deployment: [],
      packageManager: "yarn",
    });
    for (const scope of ["frontend", "backend"]) {
      const packageJson = await json(path.join(output, scope, "package.json"));
      const devDependencies = packageJson.devDependencies as Record<string, string>;
      expect(devDependencies.vitest, scope).toBeDefined();
      expect(devDependencies.vite, scope).toMatch(EXACT);
    }
  });
});

describe("Dependabot", () => {
  it.each([
    { packageManager: "npm" as const, ecosystem: "npm" },
    { packageManager: "pnpm" as const, ecosystem: "npm" },
    { packageManager: "yarn" as const, ecosystem: "npm" },
    { packageManager: "bun" as const, ecosystem: "bun" },
  ])("uses the $ecosystem ecosystem for $packageManager", async ({ packageManager, ecosystem }) => {
    for (const projectType of ["frontend", "fullstack"] as const) {
      const output = await generate({
        name: `dependabot-${packageManager}-${projectType}`,
        projectType,
        language: "typescript",
        frontend: { framework: "astro", styling: "tailwind-shadcn" },
        ...(projectType === "fullstack" ? { backend: backend("none") } : {}),
        deployment: [],
        packageManager,
      });
      const dependabot = await readFile(path.join(output, ".github", "dependabot.yml"), "utf8");
      expect(dependabot).toContain(`  - package-ecosystem: ${ecosystem}\n`);
      expect(dependabot).not.toContain("{{");
    }
  });

  it("explains the bun.lock requirement in a Bun project's README", async () => {
    const output = await generate({
      name: "bun-readme",
      projectType: "frontend",
      language: "typescript",
      frontend: { framework: "vite", styling: "tailwind-shadcn" },
      deployment: [],
      packageManager: "bun",
    });
    const readme = await readFile(path.join(output, "README.md"), "utf8");
    expect(readme).toContain("bun.lockb");
    expect(readme).toContain("bun install --save-text-lockfile");
    expect(readme).toContain("trustedDependencies");
  });
});

describe("Railway and Render provision the database and migrate before deploy", () => {
  const deploy = (name: string, database: "postgres" | "mongo" | "none", projectType: "backend" | "fullstack" = "backend") =>
    generate({
      name,
      projectType,
      language: "typescript",
      ...(projectType === "fullstack" ? { frontend: { framework: "next", styling: "tailwind-shadcn" } } : {}),
      backend: backend(database, database === "none" ? "none" : "self-hosted"),
      deployment: ["railway", "render"],
      packageManager: "pnpm",
    });

  it("declares managed PostgreSQL, wires DATABASE_URL and runs migrations on both platforms", async () => {
    const output = await deploy("deploy-pg", "postgres", "fullstack");
    expect(await exists(path.join(output, "backend", "railway.json"))).toBe(false);
    const railway = await readFile(path.join(output, ".railway", "railway.ts"), "utf8");
    expect(railway).toContain('import { defineRailway, postgres, preserve, project, service } from "railway/iac";');
    expect(railway).toContain('const db = postgres("postgres");');
    // Full-stack: built from the workspace root, scripts filtered to the backend.
    expect(railway).not.toContain("rootDirectory");
    expect(railway).toContain('preDeploy: "pnpm --filter ./backend run migrate",');
    // Railway sends traffic once the API is ready, which includes the database check.
    expect(railway).toContain('healthcheck: "/api/v1/health/ready",');
    expect(railway).toContain("DATABASE_URL: db.env.DATABASE_URL,");
    expect(railway).toContain("JWT_SIGNING_KEY: preserve(),");
    expect(railway).toContain("CORS_ORIGIN: preserve(),");
    expect(railway).not.toMatch(/PORT: preserve/);
    // No capability needs Redis, a worker or a scheduler here (deploymentServices.test.ts covers those).
    expect(railway).toContain("    resources: [\n      db,\n      backend,\n    ],");
    expect(railway).not.toContain("@praxis:");

    const render = await readFile(path.join(output, "render.yaml"), "utf8");
    expect(render).toContain("databases:\n  # Managed PostgreSQL. The backend's DATABASE_URL references it.\n  - name: deploy-pg-db\n");
    expect(render).toContain("    preDeployCommand: pnpm --filter ./backend run migrate\n");
    expect(render).toContain("    healthCheckPath: /api/v1/health/ready\n");
    // NODE_ENV=production is set in the start command only, so the build keeps its dev dependencies.
    expect(render).not.toMatch(/key: NODE_ENV/);
    expect(render).toContain("      - key: DATABASE_URL\n        fromDatabase:\n          name: deploy-pg-db\n          property: connectionString\n");
    expect(render).toContain("      - key: JWT_SIGNING_KEY\n        sync: false\n");
    expect(render.match(/key: DATABASE_URL/g)).toHaveLength(1);
    expect(render).not.toContain("@praxis:");
  });

  // The MongoDB (db push) and database-less variants are gone in 2.0 (F2; every server backend has PostgreSQL).
});

describe("Docker Compose database ports", () => {
  it.each(["postgres"] as const)("lets a busy host port be overridden for %s", async (database) => {
    const output = await generate({
      name: `ports-${database}`,
      projectType: "backend",
      language: "typescript",
      backend: backend(database),
      deployment: ["docker"],
    });
    const compose = await readFile(path.join(output, "docker-compose.yml"), "utf8");
    expect(compose).toContain(
      database === "postgres"
        ? '"127.0.0.1:${POSTGRES_PORT:-5432}:5432"'
        : '"127.0.0.1:${MONGO_PORT:-27017}:27017"',
    );
  });
});

describe("frozen installs", () => {
  it.each([
    ["npm", "package-lock.json", "npm ci", "npm ci --omit=dev --workspace backend"],
    ["pnpm", "pnpm-lock.yaml", "pnpm install --frozen-lockfile", "pnpm install --frozen-lockfile --prod --filter ./backend"],
    ["yarn", "yarn.lock", "yarn install --frozen-lockfile", "yarn install --frozen-lockfile --production"],
    ["bun", "bun.lock", "bun install --frozen-lockfile", "bun install --frozen-lockfile --production --filter ./backend"],
  ] as const)("%s reproduces %s", (packageManager, lockfile, whole, filtered) => {
    expect(lockfileName(packageManager)).toBe(lockfile);
    expect(installFrozen(packageManager)).toBe(whole);
    expect(installFrozen(packageManager, { production: true, workspace: "backend" })).toBe(filtered);
  });
});

describe("Yarn Berry", () => {
  it.each(["2.4.3", "3.8.7", "4.5.1"])("rejects Yarn %s with a way forward", (version) => {
    expect(unsupportedYarn(version)).toMatch(/Yarn 1 \(classic\)[\s\S]*Plug'n'Play[\s\S]*yarn@1/);
  });

  it.each(["1.22.22", "1.22.19", undefined, "not a version"])("accepts Yarn 1 and unknown versions (%s)", (version) => {
    expect(unsupportedYarn(version)).toBeUndefined();
  });
});
