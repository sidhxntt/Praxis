import { access, mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import Ajv from "ajv";
import { parse as parseToml } from "smol-toml";
import { afterAll, describe, expect, it } from "vitest";
import { installFrozen, lockfileName } from "../../src/composer/packageManagers";
import { resolveModules } from "../../src/config/resolver";
import {
  FrontendFramework,
  FRONTEND_FRAMEWORKS,
  Language,
  LegacyPraxisConfig,
  PackageManager,
  PACKAGE_MANAGERS,
  validateConfig,
} from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";

/*
 * deployment.netlify writes netlify.toml at the repository root for every
 * frontend framework, language, package manager and layout. Each file is
 * checked against Netlify's published JSON Schema for netlify.toml
 * (fixtures/netlify.schema.json, see NOTICE) and against what the rest of the
 * project says: the publish directory the framework builds to, the frozen
 * install CI and the Docker images run, the pinned package manager release
 * and the Node.js major of CI.
 */

const roots: string[] = [];
afterAll(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

const schema = JSON.parse(await readFile(path.join(__dirname, "fixtures/netlify.schema.json"), "utf8"));
// Netlify's schema uses draft-07 and a few keywords Ajv's strict mode does not know.
const validateNetlify = new Ajv({ strict: false, allErrors: true }).compile(schema);

/** A release per manager that differs from every default, so the test sees the pin win. */
const INSTALLED: Record<PackageManager, string> = { npm: "10.9.4", pnpm: "10.34.10", yarn: "1.22.19", bun: "1.2.23" };

type Layout = "frontend" | "fullstack";

interface Case {
  framework: FrontendFramework;
  language: Language;
  packageManager: PackageManager;
  layout: Layout;
}

const cases: Case[] = [];
for (const framework of FRONTEND_FRAMEWORKS) {
  for (const language of framework === "angular" ? ["typescript" as const] : (["typescript", "javascript"] as const)) {
    for (const packageManager of PACKAGE_MANAGERS) {
      for (const layout of ["frontend", "fullstack"] as const) cases.push({ framework, language, packageManager, layout });
    }
  }
}

function configFor({ framework, language, packageManager, layout }: Case, deployment: string[] = ["netlify"]): LegacyPraxisConfig {
  return validateConfig({
    schemaVersion: 3,
    name: `site-${framework}`,
    projectType: layout,
    language,
    frontend: { framework, styling: "tailwind-shadcn" },
    ...(layout === "fullstack" ? { backend: { framework: "express", database: "none", auth: "none", cache: "none" } } : {}),
    deployment,
    packageManager,
    installDependencies: false,
    initializeGit: false,
  }) as LegacyPraxisConfig;
}

async function generate(config: LegacyPraxisConfig): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-netlify-"));
  roots.push(root);
  return generateProject(config, {
    cwd: root,
    findExecutable: (name) => `/usr/bin/${name}`,
    readToolVersion: (name) => INSTALLED[name as PackageManager],
  });
}

async function exists(file: string): Promise<boolean> {
  return access(file).then(() => true, () => false);
}

interface NetlifyToml {
  build: { base?: string; command: string; publish: string; environment: Record<string, string> };
  redirects?: Array<{ from: string; to: string; status: number; force?: boolean }>;
  plugins?: unknown[];
}

/** Where each framework's production build lands, relative to the frontend package. */
async function expectedPublish(framework: FrontendFramework, frontendDir: string): Promise<string> {
  if (framework === "next") return ".next";
  if (framework !== "angular") return "dist";
  // The Angular application builder writes dist/<project>/browser unless
  // angular.json sets outputPath.
  const angular = JSON.parse(await readFile(path.join(frontendDir, "angular.json"), "utf8"));
  const [name] = Object.keys(angular.projects);
  const outputPath = angular.projects[name].architect.build.options.outputPath;
  expect(outputPath, "angular.json outputPath").toBeUndefined();
  return `dist/${name}/browser`;
}

describe("deployment.netlify", () => {
  it.each(cases)(
    "writes a valid netlify.toml for $framework ($language, $packageManager, $layout)",
    async (testCase) => {
      const { framework, packageManager, layout } = testCase;
      const output = await generate(configFor(testCase));
      const frontendDir = layout === "fullstack" ? path.join(output, "frontend") : output;
      const text = await readFile(path.join(output, "netlify.toml"), "utf8");
      expect(text).not.toMatch(/\{\{|@praxis:/);
      expect(await exists(path.join(output, "frontend/netlify.toml"))).toBe(false);

      const parsed = parseToml(text) as unknown as NetlifyToml & Record<string, unknown>;
      const valid = validateNetlify(parsed);
      expect(validateNetlify.errors ?? [], "netlify.toml against Netlify's schema").toEqual([]);
      expect(valid).toBe(true);
      expect(parsed.$schema).toBe("https://open-api.netlify.com/netlify.schema.json");

      const { build } = parsed;
      // Full-stack: Netlify installs and builds in frontend/, which installs
      // the workspace from the root lockfile; publish is relative to it.
      if (layout === "fullstack") expect(build.base).toBe("frontend");
      else expect(build).not.toHaveProperty("base");
      expect(build.publish).toBe(await expectedPublish(framework, frontendDir));

      // The build command runs the frontend package's own build script.
      const frontendPackage = JSON.parse(await readFile(path.join(frontendDir, "package.json"), "utf8"));
      expect(frontendPackage.scripts.build).toBeTruthy();

      // The pinned release and the frozen install CI and the images use.
      const rootPackage = JSON.parse(await readFile(path.join(output, "package.json"), "utf8"));
      const [pinnedManager, pinnedRelease] = String(rootPackage.packageManager).split("@");
      expect(pinnedManager).toBe(packageManager);
      const environment = build.environment;
      const expectedEnvironment: Record<string, string> = { NODE_VERSION: "24" };
      switch (packageManager) {
        case "npm":
          // Netlify's own `npm install` writes nothing; the command runs npm ci.
          expect(build.command).toBe(`${installFrozen("npm")} && npm run build`);
          Object.assign(expectedEnvironment, { NPM_VERSION: pinnedRelease, NPM_FLAGS: "--dry-run" });
          break;
        case "pnpm":
          expect(build.command).toBe("pnpm run build");
          Object.assign(expectedEnvironment, { PNPM_FLAGS: "--frozen-lockfile" });
          expect(`pnpm install ${environment.PNPM_FLAGS}`).toBe(installFrozen("pnpm"));
          break;
        case "yarn":
          // Netlify documents --ignore-optional among its default Yarn flags,
          // which a later --no-ignore-optional does not undo in Yarn 1, so the
          // command restores missing files (native bindings) from yarn.lock.
          expect(build.command).toBe(`${installFrozen("yarn")} --check-files && yarn run build`);
          Object.assign(expectedEnvironment, { YARN_FLAGS: "--frozen-lockfile --no-ignore-optional" });
          expect(`yarn install ${environment.YARN_FLAGS}`.startsWith(installFrozen("yarn"))).toBe(true);
          break;
        case "bun":
          expect(build.command).toBe("bun run build");
          Object.assign(expectedEnvironment, { BUN_VERSION: pinnedRelease, BUN_FLAGS: "--frozen-lockfile" });
          expect(`bun install ${environment.BUN_FLAGS}`).toBe(installFrozen("bun"));
          break;
      }
      expect(environment).toEqual(expectedEnvironment);
      expect(text).toContain(lockfileName(packageManager));

      // NODE_VERSION is the Node.js major the generated CI builds with.
      const ci = await readFile(path.join(output, ".github/workflows/ci.yml"), "utf8");
      expect(ci).toContain(`node-version: ${environment.NODE_VERSION}\n`);

      // Single-page apps fall back to index.html; Next.js (routed by the
      // OpenNext adapter) and Astro's static pages need no rule.
      if (framework === "vite" || framework === "vue" || framework === "angular") {
        expect(parsed.redirects).toEqual([{ from: "/*", to: "/index.html", status: 200 }]);
      } else {
        expect(parsed).not.toHaveProperty("redirects");
      }
      // Next.js declares the OpenNext adapter, unpinned: Netlify adds it by
      // itself only to sites created in its UI, and a real deploy of a site
      // created through the API served .next/ as static files (404, no
      // functions) until netlify.toml declared it. Nothing else has plugins.
      if (framework === "next") {
        expect(parsed.plugins).toEqual([{ package: "@netlify/plugin-nextjs" }]);
        expect(frontendPackage.dependencies?.["@netlify/plugin-nextjs"]).toBeUndefined();
        expect(frontendPackage.devDependencies?.["@netlify/plugin-nextjs"]).toBeUndefined();
      } else {
        expect(parsed).not.toHaveProperty("plugins");
      }
      // Security headers (spec 9.2) on every path; Next.js sends them from
      // next.config.mjs, which the OpenNext adapter applies.
      if (framework === "next") {
        expect(parsed).not.toHaveProperty("headers");
      } else {
        expect(parsed.headers).toHaveLength(1);
        expect(parsed.headers[0].for).toBe("/*");
        expect(Object.keys(parsed.headers[0].values).sort()).toEqual([
          "Content-Security-Policy",
          "Cross-Origin-Opener-Policy",
          "Permissions-Policy",
          "Referrer-Policy",
          "X-Content-Type-Options",
          "X-Frame-Options",
        ]);
      }
      expect(Object.keys(parsed).sort()).toEqual(
        ["$schema", "build", ...(parsed.redirects ? ["redirects"] : []), ...(parsed.plugins ? ["plugins"] : []), ...(parsed.headers ? ["headers"] : [])].sort(),
      );

      // The README says how Netlify installs; the record lists the module.
      expect(await readFile(path.join(output, "README.md"), "utf8")).toContain("`netlify.toml` at the repository root");
      const record = JSON.parse(await readFile(path.join(output, "praxis.config.json"), "utf8"));
      // Schema version 4 records the frontend's targets under frontend.deployment.
      expect(record.frontend.deployment).toEqual(["netlify"]);
      expect(record.modules).toContain("deployment.netlify");
      // netlify build writes .netlify/ locally; it stays out of Git.
      expect(await readFile(path.join(output, ".gitignore"), "utf8")).toMatch(/^\.netlify$/m);
    },
  );

  it("is refused for a backend-only project, as Vercel is", () => {
    expect(() => validateConfig({
      schemaVersion: 3,
      name: "api",
      projectType: "backend",
      language: "typescript",
      backend: { framework: "express", database: "postgres", auth: "none", cache: "none" },
      deployment: ["netlify"],
      packageManager: "npm",
    })).toThrow("netlify requires a frontend project");
  });

  it("combines with every other target in a full-stack workspace", async () => {
    const config = configFor(
      { framework: "next", language: "typescript", packageManager: "pnpm", layout: "fullstack" },
      ["vercel", "netlify", "railway", "render", "docker"],
    );
    expect(resolveModules(config).filter((module) => module.startsWith("deployment."))).toEqual([
      "deployment.vercel", "deployment.netlify", "deployment.railway", "deployment.render", "deployment.docker",
    ]);
    const output = await generate(config);
    for (const file of ["netlify.toml", "frontend/vercel.json", "render.yaml", ".railway/railway.ts", "docker-compose.yml"]) {
      expect(await exists(path.join(output, file)), file).toBe(true);
    }
    const parsed = parseToml(await readFile(path.join(output, "netlify.toml"), "utf8")) as unknown as NetlifyToml;
    expect(parsed.build).toMatchObject({ base: "frontend", command: "pnpm run build", publish: ".next" });
    expect(parsed.plugins).toEqual([{ package: "@netlify/plugin-nextjs" }]);
    expect(validateNetlify({ ...parsed, plugins: [{ package: 1 }] })).toBe(false);
    // The schema check has teeth: wrong types are refused.
    expect(validateNetlify({ ...parsed, build: { ...parsed.build, publish: 1 } })).toBe(false);
    expect(validateNetlify({ ...parsed, redirects: [{ from: "/*", to: "/index.html", status: "200" }] })).toBe(false);
    // Express projects get the foundation's agent files; the decision record names every target.
    const decision = await readFile(path.join(output, "docs/decisions/0001-architecture.md"), "utf8");
    for (const target of ["vercel", "netlify", "railway", "render", "docker"]) expect(decision).toContain(`Deploy target ${target}`);
  });
});
