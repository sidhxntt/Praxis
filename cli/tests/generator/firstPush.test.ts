import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { resolveProCapabilities, ProStack } from "../../src/config/pro";
import { PackageManager, validateConfig } from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";

// Found by pushing generated projects to GitHub and deploying them to Railway:
// gitleaks read praxis.fingerprints.json as API keys, and `railway config plan`
// needs the railway package that .railway/railway.ts imports.

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function tempRoot(): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-first-push-"));
  roots.push(root);
  return root;
}

describe("generated Pro CI on its first push", () => {
  it.each<ProStack>(["go-gin", "python-django"])("%s allows praxis.fingerprints.json in gitleaks and nothing else", async (stack) => {
    const requested = ["jwt-auth", "kubernetes"] as const;
    const project = await generateProject(
      {
        schemaVersion: 3,
        name: "first-push",
        projectType: "pro-backend",
        pro: { stack, requestedCapabilities: [...requested], resolvedCapabilities: resolveProCapabilities([...requested]) },
        installDependencies: false,
        initializeGit: false,
      },
      { cwd: await tempRoot() },
    );
    const config = await readFile(path.join(project, ".gitleaks.toml"), "utf8");
    expect(config).toMatch(/^\[extend\]\nuseDefault = true$/m);
    expect(config).toContain("paths = ['''^praxis\\.fingerprints\\.json$''']");
    expect(config.match(/'''/g)).toHaveLength(2);
    const workflow = await readFile(path.join(project, ".github/workflows/ci.yml"), "utf8");
    expect(workflow).toContain("gitleaks/gitleaks-action@");
    const fingerprints = JSON.parse(await readFile(path.join(project, "praxis.fingerprints.json"), "utf8"));
    expect(JSON.stringify(fingerprints)).toContain(".gitleaks.toml");
  });
});

describe("Railway infrastructure as code", () => {
  it.each<[string, "fullstack" | "backend", PackageManager]>([
    ["full-stack pnpm", "fullstack", "pnpm"],
    ["full-stack npm", "fullstack", "npm"],
    ["backend-only yarn", "backend", "yarn"],
    ["backend-only bun", "backend", "bun"],
  ])("%s installs the railway SDK that .railway/railway.ts imports", async (_label, projectType, packageManager) => {
    const config = validateConfig({
      schemaVersion: 1,
      name: "railway-sdk",
      projectType,
      language: "typescript",
      packageManager,
      ...(projectType === "fullstack" ? { frontend: { framework: "vite", styling: "tailwind-shadcn" } } : {}),
      backend: { framework: "express", database: "none", auth: "none", cache: "none" },
      deployment: ["railway"],
      installDependencies: false,
      initializeGit: false,
    });
    const project = await generateProject(config, { cwd: await tempRoot() });
    const railway = await readFile(path.join(project, ".railway/railway.ts"), "utf8");
    expect(railway).toContain('from "railway/iac"');
    const root = JSON.parse(await readFile(path.join(project, "package.json"), "utf8"));
    expect(root.devDependencies?.railway).toBe("3.26.0");
  });

  it("projects without Railway do not get the SDK", async () => {
    const config = validateConfig({
      schemaVersion: 1,
      name: "no-railway",
      projectType: "backend",
      language: "typescript",
      packageManager: "npm",
      backend: { framework: "express", database: "none", auth: "none", cache: "none" },
      deployment: ["render"],
      installDependencies: false,
      initializeGit: false,
    });
    const project = await generateProject(config, { cwd: await tempRoot() });
    const root = JSON.parse(await readFile(path.join(project, "package.json"), "utf8"));
    expect(root.devDependencies?.railway).toBeUndefined();
  });
});
