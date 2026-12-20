import { execFile } from "node:child_process";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, describe, expect, it } from "vitest";
import { resolveProCapabilities } from "../../src/config/pro";
import { PraxisConfig, validateConfig } from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";

// F3: every generated project keeps secrets, dependencies and build output out
// of Git. Checked with Git itself rather than by reading the file.

const run = promisify(execFile);
const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
});

async function generate(input: Record<string, unknown>): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-dotfiles-"));
  roots.push(root);
  const config = validateConfig({
    installDependencies: false,
    initializeGit: false,
    ...input,
  } as unknown as PraxisConfig);
  const output = await generateProject(config, { cwd: root });
  await git(output, "init", "-q");
  return output;
}

function git(cwd: string, ...args: string[]) {
  return run("git", ["-c", "core.excludesFile=/dev/null", ...args], { cwd });
}

async function ignored(cwd: string, file: string): Promise<boolean> {
  try {
    await git(cwd, "check-ignore", "-q", "--no-index", file);
    return true;
  } catch (error) {
    if ((error as { code?: number }).code === 1) return false;
    throw error;
  }
}

async function expectIgnored(cwd: string, files: string[], expected: boolean) {
  for (const file of files) {
    expect(await ignored(cwd, file), `${file} ignored`).toBe(expected);
  }
}

async function generatedFilesIgnored(cwd: string): Promise<string[]> {
  const { stdout } = await git(cwd, "ls-files", "--others", "--ignored", "--exclude-standard");
  return stdout.split("\n").filter(Boolean);
}

const flowBase = { schemaVersion: 1, packageManager: "npm", deployment: [] };
const buildOutput: Record<string, string[]> = {
  next: [".next/server/app.js", "out/index.html"],
  vite: ["dist/index.html"],
  vue: ["dist/index.html"],
  astro: ["dist/index.html", ".astro/types.d.ts"],
  angular: ["dist/app/index.html", ".angular/cache/x"],
};

describe("generated .gitignore and .gitattributes", () => {
  it.each(Object.keys(buildOutput))("covers a standalone %s frontend", async (framework) => {
    const output = await generate({
      ...flowBase,
      name: `${framework}-app`,
      projectType: "frontend",
      language: "typescript",
      frontend: { framework, styling: "tailwind-shadcn" },
      deployment: ["vercel", "docker"],
    });
    await expectIgnored(output, [
      ".env",
      ".env.local",
      ".env.production",
      "node_modules/react/index.js",
      "coverage/index.html",
      ".vercel/project.json",
      ...buildOutput[framework],
    ], true);
    await expectIgnored(output, [".env.example", "package.json", "src/main.ts"], false);
    expect(await generatedFilesIgnored(output)).toEqual([]);
    expect(await readFile(path.join(output, ".gitattributes"), "utf8")).toContain("* text=auto eol=lf");
  });

  it.each(["typescript", "javascript"])("covers a %s Express backend", async (language) => {
    const output = await generate({
      ...flowBase,
      name: "api",
      projectType: "backend",
      language,
      backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "redis" },
      deployment: ["docker", "railway"],
    });
    await expectIgnored(output, [".env", ".env.test", "node_modules/express/index.js", "dist/server.js", "npm-debug.log"], true);
    await expectIgnored(output, [".env.example", "prisma/schema.prisma"], false);
    expect(await generatedFilesIgnored(output)).toEqual([]);
  });

  it("covers the workspace root and both apps of a fullstack project", async () => {
    const output = await generate({
      ...flowBase,
      name: "saas",
      projectType: "fullstack",
      language: "typescript",
      frontend: { framework: "next", styling: "tailwind-shadcn", ui: { mode: "starter" } },
      backend: { framework: "express", database: "mongo", auth: "clerk", cache: "none" },
      deployment: ["docker", "vercel", "render"],
    });
    for (const file of [".gitignore", "frontend/.gitignore", "backend/.gitignore"]) {
      await expect(stat(path.join(output, file)), file).resolves.toBeDefined();
    }
    await expectIgnored(output, [
      ".env",
      "node_modules/x/index.js",
      "frontend/.env",
      "frontend/.next/build-manifest.json",
      "backend/.env",
      "backend/dist/server.js",
      "backend/node_modules/x/index.js",
    ], true);
    await expectIgnored(output, ["frontend/.env.example", "backend/.env.example"], false);
    expect(await generatedFilesIgnored(output)).toEqual([]);
  });

  it("covers a Django Pro backend and keeps manage.py executable", async () => {
    const requested = ["terraform", "background-jobs"] as const;
    const output = await generate({
      schemaVersion: 2,
      name: "platform",
      projectType: "pro-backend",
      pro: {
        stack: "python-django",
        requestedCapabilities: [...requested],
        resolvedCapabilities: resolveProCapabilities([...requested]),
        cloud: "aws",
      },
    });
    await expectIgnored(output, [
      ".env",
      ".venv/bin/python",
      ".pdm-python",
      "core/__pycache__/views.cpython-313.pyc",
      ".pytest_cache/v/cache",
      "htmlcov/index.html",
      "staticfiles/admin/base.css",
      "infra/terraform/.terraform/providers/x",
      "infra/terraform/terraform.tfstate",
      "infra/terraform/prod.tfvars",
    ], true);
    await expectIgnored(output, [".env.example", "manage.py", "infra/terraform/.terraform.lock.hcl"], false);
    expect(await generatedFilesIgnored(output)).toEqual([]);
    expect((await stat(path.join(output, "manage.py"))).mode & 0o777).toBe(0o755);
  });

  it("covers a Go Pro backend", async () => {
    const requested = ["kubernetes", "terraform"] as const;
    const output = await generate({
      schemaVersion: 2,
      name: "platform",
      projectType: "pro-backend",
      pro: {
        stack: "go-gin",
        requestedCapabilities: [...requested],
        resolvedCapabilities: resolveProCapabilities([...requested]),
        cloud: "gcp",
      },
    });
    await expectIgnored(output, [".env", "bin/api", "coverage.txt", "infra/terraform/.terraform/x", "infra/terraform/terraform.tfstate"], true);
    await expectIgnored(output, [".env.example", "go.mod", "cmd/api/main.go"], false);
    expect(await generatedFilesIgnored(output)).toEqual([]);
  });

  it("gives a frontend-only Docker project no backend Dockerfile (F19)", async () => {
    const output = await generate({
      ...flowBase,
      name: "site",
      projectType: "frontend",
      language: "typescript",
      frontend: { framework: "next", styling: "tailwind-shadcn" },
      deployment: ["docker"],
    });
    await expect(stat(path.join(output, "Dockerfile.backend"))).rejects.toThrow();
    await expect(stat(path.join(output, "Dockerfile.frontend"))).resolves.toBeDefined();
  });
});
