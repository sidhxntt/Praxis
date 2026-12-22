import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { composeProject } from "../../src/composer/compose";
import {
  OutputScope,
  REWRITE_RULES,
  TemplateManifest,
} from "../../src/composer/manifest";
import { FrontendFramework, PackageManager, validateConfig } from "../../src/config/schema";
import { parseDocument } from "../../src/lifecycle/client/openapi";
import { parseYaml } from "../../src/lifecycle/client/yaml";

/**
 * server.express: the Praxis 2.0 Express reference layout (spec section 5). These
 * checks are static: the manifest against the composer's manifest types, the
 * layout and the standard anchors of section 5.5, and a composition with the real
 * composer. The template's own behaviour is proven by its tests in a generated
 * project (unit, health, contract, and integration against PostgreSQL).
 */

const templatesRoot = path.resolve(__dirname, "../../templates");
const moduleRoot = path.join(templatesRoot, "server.express");
const manifest = JSON.parse(readFileSync(path.join(moduleRoot, "manifest.json"), "utf8")) as TemplateManifest;

const SCOPES: readonly OutputScope[] = ["root", "frontend", "backend"];
const SELECTOR_KEYS = new Set([
  "language", "framework", "projectType", "cache", "database", "packageManager", "proStack", "capability", "cloud",
  // Praxis 2.0 selectors (spec 4.3); the composer learns them in the resolver slice.
  "architecture", "stack", "platform",
]);
const EXACT = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

/** Every file under a folder, relative to it. */
function filesUnder(root: string): string[] {
  return readdirSync(root).flatMap((entry) => {
    const full = path.join(root, entry);
    return statSync(full).isDirectory() ? filesUnder(full).map((child) => `${entry}/${child}`) : [entry];
  });
}

const backendFiles = (relative: string) => {
  for (const source of ["files/common", "files/typescript"]) {
    const candidate = path.join(moduleRoot, source, relative);
    if (existsSync(candidate)) return readFileSync(candidate, "utf8");
  }
  throw new Error(`${relative} is in neither files/common nor files/typescript`);
};

/** The @praxis: anchors in a file, in order. */
const anchorsIn = (text: string) => [...text.matchAll(/@praxis:([a-z0-9][a-z0-9-]*)/g)].map((match) => match[1]);

describe("server.express manifest", () => {
  it("parses as a TemplateManifest the composer accepts", () => {
    expect(manifest.id).toBe("server.express");
    const groups = [manifest.overlays, manifest.packages, manifest.env, manifest.patches, manifest.rewrites];
    for (const group of groups) {
      for (const item of group ?? []) {
        expect(SCOPES).toContain(item.scope);
        const selectors = Object.keys(item).filter((key) => !["scope", "source", "target", "replace", "dependencies", "devDependencies", "scripts", "overrides", "allowBuilds", "keys", "file", "find", "replace", "path", "rule", "writtenBy"].includes(key));
        for (const key of selectors) expect(SELECTOR_KEYS, `selector ${key}`).toContain(key);
      }
    }
    for (const overlay of manifest.overlays ?? []) {
      expect(typeof overlay.source).toBe("string");
      expect(existsSync(path.join(moduleRoot, overlay.source)), overlay.source).toBe(true);
    }
    for (const patch of manifest.patches ?? []) {
      expect([typeof patch.file, typeof patch.find, typeof patch.replace]).toEqual(["string", "string", "string"]);
    }
    for (const rewrite of manifest.rewrites ?? []) expect(REWRITE_RULES).toContain(rewrite.rule);
    for (const contribution of manifest.env ?? []) {
      for (const key of contribution.keys) expect(key).toMatch(/^[A-Z][A-Z0-9_]*(=.*)?$/);
    }
  });

  it("is TypeScript only: no backend overlay or package depends on the language (F1)", () => {
    for (const overlay of manifest.overlays ?? []) {
      if (overlay.scope !== "frontend") expect(overlay.language, overlay.source).toBeUndefined();
    }
    for (const contribution of manifest.packages ?? []) expect(contribution.language).toBeUndefined();
    expect(existsSync(path.join(moduleRoot, "files/javascript"))).toBe(false);
  });

  it("pins every dependency and override to an exact version", () => {
    const ranges: string[] = [];
    for (const contribution of manifest.packages ?? []) {
      for (const field of ["dependencies", "devDependencies", "overrides"] as const) {
        for (const [name, version] of Object.entries(contribution[field] ?? {})) {
          if (!EXACT.test(version)) ranges.push(`${name}@${version}`);
        }
      }
    }
    expect(ranges).toEqual([]);
  });

  it("pins every GitHub Action to a full commit SHA and every image to a version", () => {
    for (const source of ["files/ci", "files/ci-workspace"]) {
      for (const file of filesUnder(path.join(moduleRoot, source)).filter((name) => name.endsWith(".yml"))) {
        const text = readFileSync(path.join(moduleRoot, source, file), "utf8");
        for (const [, action] of text.matchAll(/uses:\s*(\S+)/g)) expect(action, `${source}/${file}`).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
        for (const [, image] of text.matchAll(/image:\s*(\S+)/g)) expect(image, `${source}/${file}`).not.toMatch(/:latest$|^[^:]+$/);
      }
    }
    for (const source of ["files/docker-standalone", "files/docker-workspace"]) {
      const dockerfile = readFileSync(path.join(moduleRoot, source, "Dockerfile"), "utf8");
      for (const [, image] of dockerfile.matchAll(/^FROM (\S+)/gm)) {
        if (["base", "build"].includes(image)) continue;
        expect(image, source).toMatch(/:[\w.-]+@sha256:[0-9a-f]{64}$/);
      }
    }
  });
});

describe("server.express layout (spec 5.2)", () => {
  it("has the reference layout", () => {
    const expected = [
      "src/server.ts", "src/app.ts", "src/config/index.ts",
      "src/platform/lifecycle.ts", "src/platform/logger.ts", "src/platform/database.ts", "src/platform/locks.ts", "src/platform/idempotency.ts",
      "src/http/errors.ts", "src/http/health.ts", "src/http/router.ts", "src/http/pagination.ts",
      "src/http/middleware/request-id.ts", "src/http/middleware/access-log.ts", "src/http/middleware/security-headers.ts",
      "src/http/middleware/cors.ts", "src/http/middleware/body-limit.ts", "src/http/middleware/rate-limit.ts",
      "src/http/middleware/idempotency.ts", "src/http/middleware/error-handler.ts",
      "src/jobs/README.md",
      "prisma/schema.prisma", "openapi/openapi.yaml",
      "test/contract/openapi.test.ts", "test/health/health.test.ts", "test/support/env.ts",
    ];
    for (const file of expected) expect(() => backendFiles(file), file).not.toThrow();
    // foundation.core writes these from the architecture record (src/generator/foundation.ts).
    for (const file of [".dependency-cruiser.cjs", "src/modules/README.md", "src/platform/README.md", "src/http/README.md"]) {
      expect(() => backendFiles(file), file).toThrow();
    }
    // infra.compose writes the Compose file (tests/generator/infraTemplates.test.ts) and the
    // generator writes .checkov.yaml from src/generator/checkov-accepted.json.
    for (const file of ["docker-compose.yml", ".checkov.yaml"]) expect(() => backendFiles(file), file).toThrow();
    const migrations = filesUnder(path.join(moduleRoot, "files/common/prisma/migrations"));
    expect(migrations.some((file) => file.endsWith("_idempotency_keys/migration.sql"))).toBe(true);
    expect(filesUnder(path.join(moduleRoot, "files/typescript/test/integration")).length).toBeGreaterThan(1);
  });

  it("has the standard anchors of spec 5.5 where the layout needs them, each once", () => {
    const required: Record<string, string[]> = {
      "src/server.ts": ["imports", "config", "platform", "middleware", "shutdown", "startup"],
      "src/http/router.ts": ["imports", "routes"],
      "src/config/index.ts": ["config-shape", "config", "config-values"],
      "test/support/env.ts": ["config"],
      "openapi/openapi.yaml": ["openapi-paths", "openapi-schemas", "openapi-components"],
      "prisma/schema.prisma": ["models"],
    };
    for (const [file, anchors] of Object.entries(required)) {
      const found = anchorsIn(backendFiles(file));
      expect(found, file).toEqual(anchors);
    }
  });

  it("reads process.env only in the composition root (rule 4)", () => {
    const src = path.join(moduleRoot, "files/typescript/src");
    const readers = filesUnder(src).filter((file) => file.endsWith(".ts") && readFileSync(path.join(src, file), "utf8").includes("process.env"));
    expect(readers).toEqual(["server.ts"]);
  });

  it("uses the same probe paths in the code, the contract and the container healthcheck", () => {
    const document = parseDocument(backendFiles("openapi/openapi.yaml").replaceAll("{{projectName}}", "x"), "openapi.yaml") as { paths: Record<string, unknown> };
    expect(Object.keys(document.paths)).toEqual(["/api/v1/health/live", "/api/v1/health/ready", "/api/v1/health/startup"]);
    const health = backendFiles("src/http/health.ts");
    for (const probe of Object.keys(document.paths)) expect(health).toContain(`"${probe}"`);
    for (const source of ["files/docker-standalone", "files/docker-workspace"]) {
      const dockerfile = readFileSync(path.join(moduleRoot, source, "Dockerfile"), "utf8");
      expect(dockerfile).toMatch(/HEALTHCHECK[^\n]*\n\s+CMD \["\/nodejs\/bin\/node", "dist\/server.js", "healthcheck"\]/);
      expect(dockerfile).toMatch(/^USER 65532:65532$/m);
    }
  });
});

describe("server.express Compose file (spec 5.4, local run), written by infra.compose", () => {
  for (const shape of ["backend", "fullstack"] as const) {
    it(`${shape}: migrates in a one-shot service before the API and publishes on 127.0.0.1 only`, async () => {
      const root = await mkdtemp(path.join(os.tmpdir(), "praxis-server-express-compose-"));
      try {
        const config = validateConfig({
          schemaVersion: 3,
          name: "shop",
          projectType: shape,
          language: "typescript",
          ...(shape === "fullstack" ? { frontend: { framework: "next", styling: "tailwind-shadcn", ui: { mode: "starter" } } } : {}),
          backend: { framework: "express", database: "postgres", auth: "none", cache: "none" },
          deployment: [],
          packageManager: "npm",
        });
        const destination = path.join(root, "shop");
        const modules = shape === "fullstack"
          ? ["base.workspace", "frontend.next", "styling.tailwind-shadcn", "server.express", "infra.compose"]
          : ["server.express", "infra.compose"];
        await composeProject(config, modules, { templatesRoot, destination });
        const text = await readFile(path.join(destination, "docker-compose.yml"), "utf8");
        const compose = parseYaml(text) as {
          services: Record<string, { build?: { target?: string }; command?: unknown; restart?: string; ports?: string[]; depends_on?: Record<string, { condition: string }> }>;
        };
        // A full-stack stack runs the frontend beside the API (spec 8.1), after the API is healthy.
        expect(Object.keys(compose.services)).toEqual(shape === "fullstack" ? ["migrate", "api", "frontend", "postgres"] : ["migrate", "api", "postgres"]);
        if (shape === "fullstack") {
          expect(compose.services.frontend.depends_on).toEqual({ api: { condition: "service_healthy" } });
        }
        expect(compose.services.migrate.build?.target).toBe("migrate");
        expect(compose.services.migrate.restart).toBe("no");
        // The API never migrates: it runs the image's default command and waits for the job,
        // which waits for PostgreSQL.
        expect(compose.services.api.command).toBeUndefined();
        expect(compose.services.api.depends_on).toEqual({ migrate: { condition: "service_completed_successfully" } });
        expect(compose.services.migrate.depends_on).toEqual({ postgres: { condition: "service_healthy" } });
        for (const service of Object.values(compose.services)) {
          for (const port of service.ports ?? []) expect(port).toMatch(/^127\.0\.0\.1:/);
        }
        // The anchors capabilities and deployment.docker insert services, variables and dependencies at.
        expect(anchorsIn(text)).toEqual(["api-environment", "api-dependencies", "services"]);
      } finally {
        await rm(root, { recursive: true, force: true });
      }
    });
  }
});

describe("server.express composed by the composer", () => {
  const roots: string[] = [];
  afterEach(async () => {
    await Promise.all(roots.splice(0).map((root) => rm(root, { recursive: true, force: true })));
  });

  async function compose(shape: "backend" | "fullstack", options: { framework?: FrontendFramework; language?: "typescript" | "javascript"; packageManager?: PackageManager } = {}) {
    const root = await mkdtemp(path.join(os.tmpdir(), "praxis-server-express-"));
    roots.push(root);
    const framework = options.framework ?? "next";
    const config = validateConfig({
      schemaVersion: 3,
      name: "shop",
      projectType: shape,
      language: options.language ?? "typescript",
      ...(shape === "fullstack" ? { frontend: { framework, styling: "tailwind-shadcn", ui: { mode: "starter" } } } : {}),
      backend: { framework: "express", database: "postgres", auth: "none", cache: "none" },
      deployment: [],
      packageManager: options.packageManager ?? "npm",
    });
    const modules = shape === "fullstack"
      ? ["base.workspace", `frontend.${framework}`, "styling.tailwind-shadcn", "server.express"]
      : ["server.express"];
    const destination = path.join(root, "shop");
    await composeProject(config, modules, { templatesRoot, destination });
    return destination;
  }

  it("composes a backend-only project with every placeholder filled", async () => {
    const project = await compose("backend", { packageManager: "pnpm" });
    for (const file of ["src/server.ts", "Dockerfile", ".github/workflows/ci.yml", ".github/dependabot.yml", ".gitleaks.toml", ".gitignore", ".env.example"]) {
      expect(existsSync(path.join(project, file)), file).toBe(true);
    }
    for (const file of filesUnder(project)) {
      const text = await readFile(path.join(project, file), "utf8");
      expect(text.replaceAll("${{", ""), file).not.toMatch(/\{\{\w+\}\}/);
    }
    const env = await readFile(path.join(project, ".env.example"), "utf8");
    for (const key of ["DATABASE_URL", "CORS_ORIGIN", "PORT", "LOG_LEVEL", "NODE_ENV", "RATE_LIMIT_MAX", "AUTH_RATE_LIMIT_MAX"]) expect(env).toMatch(new RegExp(`^${key}=`, "m"));
    expect(env).toContain("DATABASE_URL=postgresql://app:change-me@");
    const packageJson = JSON.parse(await readFile(path.join(project, "package.json"), "utf8"));
    expect(packageJson.scripts).toMatchObject({ lint: "eslint .", typecheck: "tsc --noEmit", test: "vitest run --project unit" });
    expect(packageJson.dependencies.express).toBe("5.3.0");
    expect(await readFile(path.join(project, "Dockerfile"), "utf8")).toContain("pnpm install --frozen-lockfile --prod --ignore-scripts");
  });

  it("composes beside a workspace and wires every frontend to /api/v1 with CORS", async () => {
    const origins: Record<FrontendFramework, string> = {
      next: "http://localhost:3000", vite: "http://localhost:5173", vue: "http://localhost:5173", astro: "http://localhost:4321", angular: "http://localhost:4200",
    };
    const clients: Record<FrontendFramework, string> = {
      next: "lib/api.ts", vite: "src/lib/api.ts", vue: "src/lib/api.ts", astro: "src/lib/api.ts", angular: "src/app/api.ts",
    };
    for (const framework of Object.keys(origins) as FrontendFramework[]) {
      const project = await compose("fullstack", { framework });
      expect(await readFile(path.join(project, "backend/.env.example"), "utf8")).toContain(`CORS_ORIGIN=${origins[framework]}`);
      const client = await readFile(path.join(project, "frontend", clients[framework]), "utf8");
      expect(client, framework).toContain('"/api/v1/health/live"');
      expect(client, framework).toContain("class ApiError");
      expect(existsSync(path.join(project, ".github/workflows/backend.yml"))).toBe(true);
      expect(existsSync(path.join(project, "backend/Dockerfile"))).toBe(true);
      expect(await readFile(path.join(project, "README.md"), "utf8")).toContain("backend/openapi/openapi.yaml");
    }
  });

  it("generates a TypeScript backend for a JavaScript frontend (F1)", async () => {
    const project = await compose("fullstack", { framework: "vite", language: "javascript" });
    expect(existsSync(path.join(project, "backend/src/server.ts"))).toBe(true);
    expect(existsSync(path.join(project, "frontend/src/lib/api.js"))).toBe(true);
    expect(await readFile(path.join(project, "frontend/.env.example"), "utf8")).toContain("VITE_API_URL=http://localhost:4000");
  });
});
