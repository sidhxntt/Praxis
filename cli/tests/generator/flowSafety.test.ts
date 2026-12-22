import { access, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import {
  FrontendFramework,
  Language,
  LegacyPraxisConfig,
  PackageManager,
  validateConfig,
} from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";

// F18, F23, F25 (Flow) and F29: what every generated Flow project must carry.

const templatesRoot = path.resolve(__dirname, "../../templates");
const roots: string[] = [];
afterAll(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function generate(
  input: Partial<LegacyPraxisConfig> & Pick<LegacyPraxisConfig, "projectType" | "language">,
  packageManager: PackageManager = "npm",
): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-flow-safety-"));
  roots.push(root);
  const config = validateConfig({
    schemaVersion: 1,
    name: "flow-app",
    deployment: [],
    packageManager,
    installDependencies: false,
    initializeGit: false,
    ...input,
  });
  return generateProject(config, { cwd: root, templatesRoot });
}

const frontend = (framework: FrontendFramework) => ({
  framework,
  styling: "tailwind-shadcn" as const,
  ui: { mode: "starter" as const },
});
const backend = {
  framework: "express" as const,
  database: "none" as const,
  auth: "none" as const,
  cache: "none" as const,
};

const frontendTargets: Array<{ framework: FrontendFramework; language: Language; test: string }> = [
  { framework: "next", language: "typescript", test: "test/home.test.tsx" },
  { framework: "next", language: "javascript", test: "test/home.test.jsx" },
  { framework: "vite", language: "typescript", test: "test/app.test.tsx" },
  { framework: "vite", language: "javascript", test: "test/app.test.jsx" },
  { framework: "vue", language: "typescript", test: "test/app.test.ts" },
  { framework: "vue", language: "javascript", test: "test/app.test.js" },
  { framework: "astro", language: "typescript", test: "test/index.test.ts" },
  { framework: "astro", language: "javascript", test: "test/index.test.js" },
  { framework: "angular", language: "typescript", test: "src/app/app.spec.ts" },
];

async function exists(file: string): Promise<boolean> {
  return access(file).then(() => true, () => false);
}

async function readJson(file: string): Promise<Record<string, any>> {
  return JSON.parse(await readFile(file, "utf8"));
}

async function eslintConfig(directory: string): Promise<string | undefined> {
  const entries = await readdir(directory);
  return entries.find((entry) => /^eslint\.config\.(js|mjs)$/.test(entry));
}

const FROZEN_INSTALL: Record<PackageManager, string> = {
  npm: "npm ci",
  pnpm: "pnpm install --frozen-lockfile",
  yarn: "yarn install --frozen-lockfile",
  bun: "bun install --frozen-lockfile",
};
const LOCKFILE: Record<PackageManager, string> = {
  npm: "package-lock.json",
  pnpm: "pnpm-lock.yaml",
  yarn: "yarn.lock",
  bun: "bun.lock",
};

const SHA_PINNED = /^\s*(?:-\s*)?uses:\s*[\w.-]+\/[\w.-]+@[0-9a-f]{40}\s+#\s*v\d/;

function assertWorkflow(workflow: string, packageManager: PackageManager): void {
  expect(workflow).not.toMatch(/\{\{\w+\}\}/);
  // CI installs from the committed lockfile and fails instead of changing it.
  expect(workflow).toContain(`run: ${FROZEN_INSTALL[packageManager]}\n`);
  expect(workflow).not.toMatch(/run: \w+ install\n/);
  expect(workflow).toContain(`if [ ! -f ${LOCKFILE[packageManager]} ]; then`);
  for (const step of ["run lint", "run test", "run build"]) {
    expect(workflow).toContain(`run: ${packageManager} ${step}`);
  }
  const uses = workflow.split("\n").filter((line) => /^\s*(-\s*)?uses:/.test(line));
  expect(uses.length).toBeGreaterThan(0);
  for (const line of uses) expect(line).toMatch(SHA_PINNED);
}

async function assertDependabot(output: string): Promise<void> {
  const dependabot = await readFile(path.join(output, ".github/dependabot.yml"), "utf8");
  expect(dependabot).toContain("version: 2");
  expect(dependabot).toContain("package-ecosystem: npm");
  expect(dependabot).toContain("package-ecosystem: github-actions");
}

describe("Flow safety net (F23, F25)", () => {
  it.each(frontendTargets)(
    "gives a $language $framework starter a test, a lint config, CI and Dependabot",
    async ({ framework, language, test }) => {
      const output = await generate({ projectType: "frontend", language, frontend: frontend(framework) });
      const packageJson = await readJson(path.join(output, "package.json"));

      expect(packageJson.scripts.lint).toBeDefined();
      expect(packageJson.scripts.test).toBeDefined();
      expect(packageJson.devDependencies.vitest).toMatch(/^\d+\.\d+\.\d+$/);
      expect(packageJson.devDependencies.eslint).toMatch(/^\d+\.\d+\.\d+$/);
      expect(await exists(path.join(output, test))).toBe(true);
      expect(await eslintConfig(output)).toBeDefined();
      assertWorkflow(await readFile(path.join(output, ".github/workflows/ci.yml"), "utf8"), "npm");
      await assertDependabot(output);
    },
  );

  // Server backends are TypeScript only (F1). The 2.0 Express backend (server.express)
  // has its own CI with the full baseline (lint, type check, architecture, tests).
  it("gives the Express backend health and contract tests, a lint config, CI and Dependabot", async () => {
    const output = await generate({ projectType: "backend", language: "typescript", backend });
    const packageJson = await readJson(path.join(output, "package.json"));
    expect(packageJson.scripts).toMatchObject({
      lint: "eslint .",
      typecheck: "tsc --noEmit",
      test: "vitest run --project unit",
      "test:integration": "vitest run --project integration",
      "lint:architecture": "depcruise src test --config .dependency-cruiser.cjs --output-type err-long",
    });
    const health = await readFile(path.join(output, "test/health/health.test.ts"), "utf8");
    expect(health).toContain("/api/v1/health/live");
    expect(await exists(path.join(output, "test/contract/openapi.test.ts"))).toBe(true);
    const server = await readFile(path.join(output, "src/server.ts"), "utf8");
    expect(server).toContain('process.env.START_SERVER !== "false"');
    // Health checks answer before auth or any capability middleware (src/app.ts mounts them first).
    const app = await readFile(path.join(output, "src/app.ts"), "utf8");
    expect(app.indexOf("createHealthRouter(")).toBeLessThan(app.indexOf("requestId(logger)"));
    expect(await eslintConfig(output)).toBeDefined();
    const workflow = await readFile(path.join(output, ".github/workflows/ci.yml"), "utf8");
    expect(workflow).not.toMatch(/\{\{\w+\}\}/);
    expect(workflow).toContain("run: npm ci\n");
    for (const step of ["run lint", "run typecheck", "run lint:architecture", "run test", "run test:integration", "run build"]) {
      expect(workflow).toContain(`run: npm ${step}`);
    }
    for (const line of workflow.split("\n").filter((item) => /^\s*(-\s*)?uses:/.test(item))) expect(line).toMatch(SHA_PINNED);
    await assertDependabot(output);
  });

  it("runs a full-stack workspace's checks from the root with its package manager", async () => {
    const output = await generate(
      { projectType: "fullstack", language: "typescript", frontend: frontend("vue"), backend },
      "pnpm",
    );
    const root = await readJson(path.join(output, "package.json"));

    for (const script of ["lint", "test", "build"]) {
      expect(root.scripts[script]).toBe(
        `cd frontend && pnpm run ${script} && cd ../backend && pnpm run ${script}`,
      );
    }
    assertWorkflow(await readFile(path.join(output, ".github/workflows/ci.yml"), "utf8"), "pnpm");
    expect(await readFile(path.join(output, ".github/workflows/ci.yml"), "utf8"))
      .toContain("PACKAGE_MANAGER: pnpm");
    await assertDependabot(output);
    expect(await exists(path.join(output, "frontend/.github"))).toBe(false);
    expect(await exists(path.join(output, "backend/.github"))).toBe(false);
  });

  it.each(["npm", "pnpm", "yarn", "bun"] as const)(
    "installs a %s workspace in CI with a frozen lockfile",
    async (packageManager) => {
      const output = await generate(
        { projectType: "fullstack", language: "typescript", frontend: frontend("vite"), backend },
        packageManager,
      );
      assertWorkflow(await readFile(path.join(output, ".github/workflows/ci.yml"), "utf8"), packageManager);
    },
  );

  it.each(["javascript", "typescript"] as const)(
    "gives a %s Astro frontend's src/ modules browser globals for the API client",
    async (language) => {
      const output = await generate({ projectType: "fullstack", language, frontend: frontend("astro"), backend });
      const extension = language === "typescript" ? "ts" : "js";
      // The API client calls fetch and Headers, which ESLint's no-undef only
      // knows about with browser globals.
      const api = await readFile(path.join(output, `frontend/src/lib/api.${extension}`), "utf8");
      expect(api).toMatch(/\bfetch\(/);
      expect(api).toMatch(/new Headers\(/);
      const config = await readFile(path.join(output, "frontend/eslint.config.mjs"), "utf8");
      const block = /files: \["src\/\*\*\/\*\.\{([^}]+)\}"\],\s*languageOptions: \{ globals: globals\.browser \}/.exec(config);
      expect(block, config).not.toBeNull();
      expect(block![1].split(",")).toContain(extension);
    },
  );

  it("keeps every module's copy of the CI workflow and Dependabot config identical", async () => {
    const modules = [
      "frontend.next", "frontend.vite", "frontend.vue", "frontend.astro", "frontend.angular",
      "base.workspace",
    ];
    for (const file of [".github/workflows/ci.yml", ".github/dependabot.yml"]) {
      const copies = await Promise.all(
        modules.map((id) => readFile(path.join(templatesRoot, id, "files/ci", file), "utf8")),
      );
      for (const copy of copies) expect(copy).toBe(copies[0]);
    }
  });
});

describe("shadcn aliases resolve to one component tree (F18)", () => {
  const targets = [
    { framework: "next", language: "typescript", config: "tsconfig.json", root: "", ext: "tsx" },
    { framework: "next", language: "javascript", config: "jsconfig.json", root: "", ext: "jsx" },
    { framework: "vite", language: "typescript", config: "tsconfig.json", root: "src", ext: "tsx" },
    { framework: "vite", language: "javascript", config: "jsconfig.json", root: "src", ext: "jsx" },
  ] as const;

  it.each(targets)("$language $framework", async ({ framework, language, config, root, ext }) => {
    const output = await generate({ projectType: "frontend", language, frontend: frontend(framework) });
    const components = await readJson(path.join(output, "components.json"));
    const compiler = (await readJson(path.join(output, config))).compilerOptions;
    const [target] = compiler.paths["@/*"] as string[];

    expect(path.normalize(target)).toBe(path.normalize(`./${root ? `${root}/` : ""}*`));
    const aliasRoot = path.join(output, root);
    for (const alias of ["components", "utils", "ui", "lib"]) {
      expect(components.aliases[alias]).toMatch(/^@\//);
    }
    const button = path.join(aliasRoot, `components/ui/button.${ext}`);
    expect(await readFile(button, "utf8")).toContain('from "@/lib/utils"');
    expect(await exists(path.join(aliasRoot, `lib/utils.${ext.slice(0, 2)}`))).toBe(true);
    expect(components.tsx).toBe(language === "typescript");

    // Exactly one components/ui tree.
    const other = root ? path.join(output, "components") : path.join(output, "src/components");
    expect(await exists(other)).toBe(false);
    const otherLib = root ? path.join(output, "lib") : path.join(output, "src/lib");
    expect(await exists(otherLib)).toBe(false);
  });
});

describe("framework pins clear npm audit (F29)", () => {
  // The first releases that cleared `npm audit` of every critical and high advisory
  // on fresh output (2026-12-20). The Flow Output workflow audits the live registry.
  const floors: Record<string, Record<string, string>> = {
    "frontend.next": { next: "16.5.2" },
    "frontend.vite": { vite: "8.4.2" },
    "frontend.vue": { vue: "3.5.47", vite: "8.4.2" },
    "frontend.astro": { astro: "7.5.1" },
    "frontend.angular": {
      "@angular/core": "22.3.3",
      "@angular/build": "22.3.1",
      "@angular/cli": "22.3.1",
    },
  };

  const compare = (left: string, right: string) => {
    const a = left.split(".").map(Number);
    const b = right.split(".").map(Number);
    for (let index = 0; index < 3; index += 1) {
      if (a[index] !== b[index]) return a[index] - b[index];
    }
    return 0;
  };

  it.each(Object.entries(floors))("%s pins patched framework releases", async (id, minimums) => {
    const manifest = await readJson(path.join(templatesRoot, id, "manifest.json"));
    const pins: Record<string, string> = Object.assign(
      {},
      ...manifest.packages.flatMap((item: Record<string, any>) => [item.dependencies, item.devDependencies]),
    );
    for (const [name, minimum] of Object.entries(minimums)) {
      expect(pins[name], name).toMatch(/^\d+\.\d+\.\d+$/);
      expect(compare(pins[name], minimum), `${name} ${pins[name]} < ${minimum}`).toBeGreaterThanOrEqual(0);
    }
  });

  it("keeps Angular packages on one release line", async () => {
    const manifest = await readJson(path.join(templatesRoot, "frontend.angular/manifest.json"));
    const pins: Record<string, string> = {
      ...manifest.packages[0].dependencies,
      ...manifest.packages[0].devDependencies,
    };
    const lines = new Set(
      Object.entries(pins)
        .filter(([name]) => name.startsWith("@angular/"))
        .map(([, version]) => version.split(".").slice(0, 2).join(".")),
    );
    expect([...lines]).toEqual(["22.3"]);
  });
});

describe("Flow output audit script", () => {
  it("covers every Flow framework and language, and both Express languages", async () => {
    const { TARGETS } = await import("../../scripts/flow/verify.mjs");
    const ids = (TARGETS as Array<{ id: string }>).map(({ id }) => id);
    for (const { framework, language } of frontendTargets) {
      expect(ids).toContain(`${framework}-${language === "typescript" ? "ts" : "js"}`);
    }
    expect(ids).toEqual(expect.arrayContaining(["express-ts", "express-js", "fullstack-ts"]));
  });

  it("treats a missing or broken audit report as a failure, not as zero findings", async () => {
    const { parseAudit } = await import("../../scripts/flow/verify.mjs");
    expect(parseAudit("")).toBeUndefined();
    expect(parseAudit('{"error":{"code":"ENOLOCK"}}')).toBeUndefined();
    expect(parseAudit('{"metadata":{"vulnerabilities":{"critical":1}}}')).toEqual({ critical: 1 });
  });
});
