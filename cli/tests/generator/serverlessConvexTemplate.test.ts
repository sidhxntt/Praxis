import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { mkdtemp, readFile, rm, stat } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { validateConfig } from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";

// Static checks of the serverless.convex template. Its own suites (convex-test,
// the foundation suite, the ESLint rule tests) run inside a generated project;
// these keep the template's contract from drifting in this repository.

const templatesRoot = path.resolve(__dirname, "../../templates");
const moduleRoot = path.join(templatesRoot, "serverless.convex");
const root = path.join(moduleRoot, "files/root");
const convexDir = path.join(root, "convex");
const manifest = JSON.parse(readFileSync(path.join(moduleRoot, "manifest.json"), "utf8"));

type Entry = { scope: string; platform?: string; [key: string]: unknown };
const allEntries = (): Entry[] => [
  ...manifest.overlays,
  ...manifest.packages,
  ...manifest.env,
  ...manifest.rewrites,
];

function walk(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const full = path.join(directory, name);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}

/** Files Convex deploys: .ts under convex/, outside _generated, with one dot in the name. */
const deployedModules = () =>
  walk(convexDir)
    .map((file) => path.relative(convexDir, file).split(path.sep).join("/"))
    .filter((file) => !file.startsWith("_generated/") && file.endsWith(".ts"))
    .filter((file) => (path.basename(file).match(/\./g) ?? []).length === 1);

const AUTH_MARKER = /^\s*\/\/ @praxis:auth (user|webhook|operator|public \S.*)$/;

function precedingMarker(lines: string[], index: number): string | undefined {
  let previous = index - 1;
  while (previous >= 0 && /^\s*\/\/ /.test(lines[previous]) && !AUTH_MARKER.test(lines[previous])) previous -= 1;
  return previous >= 0 && AUTH_MARKER.test(lines[previous]) ? lines[previous] : undefined;
}

describe("serverless.convex manifest", () => {
  it("is the serverless.convex module and selects on platform: convex everywhere", () => {
    expect(manifest.id).toBe("serverless.convex");
    for (const entry of allEntries()) {
      expect(entry.platform, JSON.stringify(entry)).toBe("convex");
      expect(["root", "frontend", "backend"]).toContain(entry.scope);
    }
  });

  it("points every overlay at an existing folder", () => {
    for (const overlay of manifest.overlays) {
      expect(existsSync(path.join(moduleRoot, overlay.source)), overlay.source).toBe(true);
    }
  });

  it("ships a frontend connector for each of the five frameworks", () => {
    const frameworks = new Set(
      manifest.overlays.filter((overlay: Entry) => overlay.scope === "frontend").map((overlay: Entry) => overlay.framework),
    );
    expect([...frameworks].sort()).toEqual(["angular", "astro", "next", "vite", "vue"]);
  });

  it("pins every dependency and override to an exact version", () => {
    for (const contribution of manifest.packages) {
      for (const field of ["dependencies", "devDependencies", "overrides"]) {
        for (const [name, version] of Object.entries(contribution[field] ?? {})) {
          expect(version, `${name}@${String(version)}`).toMatch(/^\d+\.\d+\.\d+$/);
        }
      }
    }
  });

  it("pins the Convex packages the template is verified against, frontend and backend alike", () => {
    const versions = manifest.packages.flatMap((contribution: Record<string, Record<string, string>>) => [
      contribution.dependencies?.convex,
    ]).filter(Boolean);
    expect(new Set(versions)).toEqual(new Set(["1.52.0"]));
    const rootDev = manifest.packages[0].devDependencies;
    expect(rootDev).toMatchObject({ "convex-test": "0.0.76", vitest: "5.1.2", "@edge-runtime/vm": "5.0.0" });
  });

  it("declares the root command surface for a backend-only project", () => {
    const scripts = manifest.packages.find((contribution: Entry) => contribution.projectType === "backend").scripts;
    for (const name of ["dev", "test", "lint", "types", "verify", "deploy:check", "deploy"]) {
      expect(scripts[name], name).toBeTruthy();
    }
  });

  it("marks the Convex-owned files as owned rewrites", () => {
    expect(manifest.rewrites.map((rewrite: Entry) => [rewrite.path, rewrite.rule])).toEqual([
      ["convex/_generated/", "owned"],
      [".convex/", "owned"],
      [".env.local", "owned"],
    ]);
  });
});

describe("serverless.convex functions", () => {
  it("has the layout of the reference patterns (section 3.2)", () => {
    for (const file of [
      "schema.ts",
      "http.ts",
      "crons.ts",
      "auth.config.ts",
      "convex.config.ts",
      "CHANGES.md",
      ...["config", "http", "auth", "errors", "observability", "rateLimit", "idempotency"].map((name) => `_shared/${name}.ts`),
      ...["queries", "mutations", "actions", "internal", "handler"].map((name) => `notes/${name}.ts`),
      "notes/handler.test.ts",
    ]) {
      expect(existsSync(path.join(convexDir, file)), file).toBe(true);
    }
    for (const file of ["tests/foundation.test.ts", "tests/README.md", "scripts/verify-secrets.sh", "scripts/deploy-check.sh", "docs/operations/manual-setup.md", ".env.example", "eslint.config.mjs"]) {
      expect(existsSync(path.join(root, file)), file).toBe(true);
    }
  });

  it("puts a @praxis:auth marker directly above every exported public function", () => {
    let checked = 0;
    for (const file of deployedModules()) {
      const lines = readFileSync(path.join(convexDir, file), "utf8").split("\n");
      lines.forEach((line, index) => {
        const match = /^export const (\w+) = (query|mutation|action|httpAction)\(/.exec(line);
        if (!match) return;
        checked += 1;
        expect(precedingMarker(lines, index), `${file}: ${match[1]} has no // @praxis:auth <mode> marker`).toBeDefined();
      });
    }
    expect(checked).toBeGreaterThan(0);
  });

  it("puts a @praxis:auth marker directly above every HTTP route", () => {
    const lines = readFileSync(path.join(convexDir, "http.ts"), "utf8").split("\n");
    const routes = lines.flatMap((line, index) => (/^http\.route\(/.test(line) ? [index] : []));
    expect(routes.length).toBeGreaterThan(0);
    for (const index of routes) expect(precedingMarker(lines, index), `route at http.ts:${index + 1}`).toBeDefined();
  });

  it("declares args and returns validators on every registered function", () => {
    for (const file of deployedModules()) {
      const source = readFileSync(path.join(convexDir, file), "utf8");
      const definitions = source.split(/\bexport const \w+ = (?:query|mutation|action|internalQuery|internalMutation|internalAction)\(\{/).slice(1);
      for (const definition of definitions) {
        const head = definition.slice(0, definition.indexOf("handler:"));
        expect(head, file).toMatch(/\bargs:/);
        expect(head, file).toMatch(/\breturns:/);
      }
    }
  });

  it("reaches the database only in handler.ts files and the two foundation stores", () => {
    const allowed = /(^|\/)handler\.ts$|^_shared\/(rateLimit|idempotency)\.ts$/;
    // Any `.db` / `?.db` / `["db"]` member, whatever the context is called,
    // and any `db` in a destructuring (`({ db }) =>`, `const { db: d } = ctx`).
    const databaseAccess = /\.\s*db\b|\[\s*["'`]db["'`]\s*\]|[{,]\s*db\s*[,}:=]/;
    for (const file of deployedModules()) {
      if (allowed.test(file)) continue;
      const code = readFileSync(path.join(convexDir, file), "utf8")
        .replace(/\/\*[\s\S]*?\*\//g, "")
        .replace(/^\s*\/\/.*$/gm, "");
      expect(code, file).not.toMatch(databaseAccess);
    }
  });

  it("recognises every form of database access the architecture forbids outside handler.ts", () => {
    const databaseAccess = /\.\s*db\b|\[\s*["'`]db["'`]\s*\]|[{,]\s*db\s*[,}:=]/;
    for (const bad of [
      "await ctx.db.get(id)",
      "await c.db.query('notes')",
      "ctx?.db",
      'c["db"].query("notes")',
      "handler: async ({ db, auth }) => {}",
      "handler: async ({ auth, db }) => {}",
      "const { db } = ctx;",
      "const { db: database } = c;",
      "const {\n  db,\n} = c;",
    ]) {
      expect(bad).toMatch(databaseAccess);
    }
    for (const fine of ["await listNotes(ctx, user)", "const { auth } = ctx;", "const dbName = 'x';", "feedback.dbg"]) {
      expect(fine).not.toMatch(databaseAccess);
    }
  });

  it("commits generated code that lists every deployed function module", () => {
    const api = readFileSync(path.join(convexDir, "_generated/api.d.ts"), "utf8");
    const listed = [...api.matchAll(/import type \* as \w+ from "\.\.\/(.+)\.js";/g)].map((match) => `${match[1]}.ts`).sort();
    const expected = deployedModules().filter((file) => file !== "schema.ts" && !file.endsWith(".config.ts")).sort();
    expect(listed).toEqual(expected);
  });

  it("keeps the error envelope codes and statuses the server stacks use", () => {
    const errors = readFileSync(path.join(convexDir, "_shared/errors.ts"), "utf8");
    for (const [code, status] of Object.entries({ validation_failed: 422, unauthenticated: 401, forbidden: 403, not_found: 404, idempotency_conflict: 409, rate_limited: 429, internal_error: 500 })) {
      expect(errors).toContain(`${code}: ${status},`);
    }
    for (const field of ["status", "code", "message", "details", "requestId"]) expect(errors).toContain(`${field}:`);
  });
});

describe("serverless.convex operations files", () => {
  const ci = readFileSync(path.join(moduleRoot, "files/backend-only/.github/workflows/ci.yml"), "utf8");

  it("pins every GitHub Action to a full commit SHA", () => {
    const uses = [...ci.matchAll(/uses: ([^\s]+)/g)].map((match) => match[1]);
    expect(uses.length).toBeGreaterThan(0);
    for (const action of uses) expect(action).toMatch(/@[0-9a-f]{40}$/);
  });

  it("runs Gitleaks, lint, tests, codegen staleness, doctor and the keyed deploy", () => {
    expect(ci).toContain("gitleaks/gitleaks-action@");
    expect(ci).toContain("run lint");
    expect(ci).toContain("run test");
    expect(ci).toContain("git diff --exit-code -- convex/_generated");
    expect(ci).toContain("npx --yes praxiflow@{{praxisVersion}} doctor");
    expect(ci).toContain("CONVEX_DEPLOY_KEY: ${{ secrets.CONVEX_DEPLOY_KEY }}");
    expect(ci).toMatch(/if: github\.event_name == 'push' && github\.ref == 'refs\/heads\/main'/);
  });

  it("keeps real values out of .env.example and ignores the local env files", () => {
    const example = readFileSync(path.join(root, ".env.example"), "utf8");
    for (const line of example.split("\n").filter((entry) => /^[A-Z_]+=/.test(entry))) {
      const value = line.slice(line.indexOf("=") + 1);
      expect(value === "" || /example|replace|convex|false/.test(value), line).toBe(true);
    }
    const gitignore = readFileSync(path.join(moduleRoot, "files/backend-only/gitignore"), "utf8");
    for (const pattern of [".env.local", ".env.*.local", ".convex/", "!.env.example"]) expect(gitignore).toContain(pattern);
  });

  it("documents every declared environment variable in .env.example", () => {
    const declared = [...readFileSync(path.join(convexDir, "convex.config.ts"), "utf8").matchAll(/^\s+([A-Z][A-Z0-9_]*):\s*v\./gm)].map((match) => match[1]);
    const example = readFileSync(path.join(root, ".env.example"), "utf8");
    expect(declared.length).toBeGreaterThan(0);
    for (const name of declared) expect(example, name).toMatch(new RegExp(`^${name}=`, "m"));
  });

  it("ships executable scripts", () => {
    for (const script of ["verify-secrets.sh", "deploy-check.sh", "deploy.sh", "verify.sh", "local-backend-check.sh"]) {
      expect(statSync(path.join(root, "scripts", script)).mode & 0o111, script).not.toBe(0);
    }
  });
});

describe("serverless.convex composition", () => {
  const directories: string[] = [];
  afterEach(async () => {
    await Promise.all(directories.splice(0).map((directory) => rm(directory, { recursive: true, force: true })));
  });

  async function generate(input: Record<string, unknown>): Promise<string> {
    const parent = await mkdtemp(path.join(os.tmpdir(), "praxis-convex-"));
    directories.push(parent);
    return generateProject(
      validateConfig({ ...input, installDependencies: false, initializeGit: false }),
      { cwd: parent, praxisVersion: "9.9.9" },
    );
  }

  const convex = { architecture: "serverless", platform: "convex", auth: { provider: "platform" } };

  it("composes a backend-only project with the scripts, gitignore and CI", async () => {
    const destination = await generate({ schemaVersion: 4, name: "convex-app", shape: "backend", backend: convex, packageManager: "npm" });

    const packageJson = JSON.parse(await readFile(path.join(destination, "package.json"), "utf8"));
    expect(packageJson.dependencies.convex).toBe("1.52.0");
    expect(packageJson.scripts.deploy).toBe("sh scripts/deploy.sh");
    expect(await readFile(path.join(destination, ".gitignore"), "utf8")).toContain(".env.*.local");
    expect(await readFile(path.join(destination, ".env.example"), "utf8")).toContain("convex-app's Convex backend");
    expect(await readFile(path.join(destination, ".github/workflows/ci.yml"), "utf8")).toContain("PACKAGE_MANAGER: npm");
    expect((await stat(path.join(destination, "scripts/verify-secrets.sh"))).mode & 0o111).not.toBe(0);
    expect(existsSync(path.join(destination, "convex/_generated/api.d.ts"))).toBe(true);
    // foundation.core: the record, the agent files, the folder notes and the ESLint layer rules.
    const record = JSON.parse(await readFile(path.join(destination, "praxis.architecture.json"), "utf8"));
    expect(record).toMatchObject({ architecture: "serverless", platform: "convex", root: "", frontend: null, features: ["notes"] });
    expect(existsSync(path.join(destination, "convex/README.md"))).toBe(true);
    expect(await readFile(path.join(destination, "eslint.config.mjs"), "utf8")).toContain('import architecture from "./eslint.architecture.mjs";');
    expect(await readFile(path.join(destination, "eslint.architecture.mjs"), "utf8")).toContain("Generated by Praxis 9.9.9 from praxis.architecture.json");
    expect(await readFile(path.join(destination, "ARCHITECTURE.md"), "utf8")).toContain("The platform dictates this layout.");
  });

  it("adds the frontend connector, its env key and the workspace root to a full-stack Next.js project", async () => {
    const destination = await generate({
      schemaVersion: 4, name: "convex-app", shape: "fullstack", backend: convex, packageManager: "npm",
      frontend: { framework: "next", deployment: ["vercel"] },
    });

    expect(existsSync(path.join(destination, "convex/schema.ts"))).toBe(true);
    expect(existsSync(path.join(destination, "backend"))).toBe(false);
    expect(existsSync(path.join(destination, "frontend/app/ConvexClientProvider.tsx"))).toBe(true);
    expect(existsSync(path.join(destination, "frontend/vercel.json"))).toBe(true);
    expect(await readFile(path.join(destination, "frontend/.env.example"), "utf8")).toContain("NEXT_PUBLIC_CONVEX_URL=");
    const rootPackage = JSON.parse(await readFile(path.join(destination, "package.json"), "utf8"));
    expect(rootPackage.workspaces).toEqual(["frontend"]);
    expect(rootPackage.scripts["dev:convex"]).toBe("convex dev");
    expect(rootPackage.scripts.test).toBe("npm run test:frontend && npm run test:convex");
    expect(rootPackage.scripts.verify).toBe("npx --yes praxiflow@9.9.9 verify");
    const frontendPackage = JSON.parse(await readFile(path.join(destination, "frontend/package.json"), "utf8"));
    expect(frontendPackage.dependencies.convex).toBe("1.52.0");
    // Two workflows: the frontend's (it replaces the frontend module's own) and the backend's.
    expect(await readFile(path.join(destination, ".github/workflows/ci.yml"), "utf8")).toContain("run: npm run test:frontend");
    expect(await readFile(path.join(destination, ".github/workflows/convex.yml"), "utf8")).toContain("run: npm run test:convex");
    const record = JSON.parse(await readFile(path.join(destination, "praxis.architecture.json"), "utf8"));
    expect(record).toMatchObject({ platform: "convex", root: "", frontend: "frontend" });
  });
});
