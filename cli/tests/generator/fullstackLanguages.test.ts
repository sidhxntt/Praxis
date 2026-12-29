import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { pendingEntry } from "../../src/config/transition";
import { parseConfigV4 } from "../../src/config/v4";
import { toEngineConfig } from "../../src/config/view";
import { generateProject, installCommands } from "../../src/generator/generate";
import { generateClient } from "../../src/lifecycle/client/openapi";
import { parseYaml } from "../../src/lifecycle/client/yaml";

/*
 * Phase 5 (spec 8): a frontend pairs with every server backend. For every
 * frontend x {Express, Django, Gin} the layout, the root commands, the typed
 * client, the API URL and CORS wiring, Compose, CI and the deploy files are
 * checked on the generated project.
 */

type Stack = "express" | "django" | "gin";
type Framework = "next" | "vite" | "vue" | "astro" | "angular";
const STACKS: readonly Stack[] = ["express", "django", "gin"];
const FRAMEWORKS: readonly Framework[] = ["next", "vite", "vue", "astro", "angular"];
const PORT: Record<Stack, number> = { express: 4000, django: 8000, gin: 8080 };
const DEV_ORIGIN: Record<Framework, string> = {
  next: "http://localhost:3000",
  vite: "http://localhost:5173",
  vue: "http://localhost:5173",
  astro: "http://localhost:4321",
  angular: "http://localhost:4200",
};
const API_KEY: Record<Exclude<Framework, "angular">, string> = {
  next: "NEXT_PUBLIC_API_URL",
  vite: "VITE_API_URL",
  vue: "VITE_API_URL",
  astro: "PUBLIC_API_URL",
};
const clientDir = (framework: Framework) => (framework === "next" ? "lib/api-client" : "src/api");
const GH = ".git" + "hub";

const roots: string[] = [];
const projects = new Map<string, string>();

function record(stack: Stack, framework: Framework, extra: { deployment?: string[]; frontendDeployment?: string[]; capabilities?: string[] } = {}) {
  return {
    schemaVersion: 4,
    name: `p5-${stack}-${framework}`,
    shape: "fullstack",
    backend: {
      architecture: "server",
      stack,
      auth: { provider: "jwt" },
      capabilities: { requested: extra.capabilities ?? [] },
      deployment: extra.deployment ?? [],
    },
    frontend: {
      framework,
      language: "typescript",
      styling: "tailwind-shadcn",
      ui: { mode: "starter" },
      deployment: extra.frontendDeployment ?? [],
    },
    packageManager: "npm",
    installDependencies: false,
    initializeGit: false,
  };
}

async function generate(key: string, config: Record<string, unknown>): Promise<string> {
  const root = await mkdtemp(path.join(os.tmpdir(), `praxis-p5-${key}-`));
  roots.push(root);
  const project = await generateProject(config as never, { cwd: root, praxisVersion: "9.9.9" });
  projects.set(key, project);
  return project;
}

const read = (key: string, file: string) => readFile(path.join(projects.get(key)!, file), "utf8");
const json = async (key: string, file: string) => JSON.parse(await read(key, file)) as Record<string, any>;

function envValue(text: string, key: string): string | undefined {
  const line = text.split("\n").find((item) => item.startsWith(`${key}=`));
  return line?.slice(key.length + 1).replace(/\s+#.*$/, "").replace(/^"(.*)"$/, "$1");
}

beforeAll(async () => {
  for (const stack of STACKS) {
    for (const framework of FRAMEWORKS) await generate(`${stack}-${framework}`, record(stack, framework));
  }
  for (const stack of STACKS) {
    for (const framework of ["next", "vite", "vue", "astro"] as const) {
      const config = record(stack, framework) as Record<string, any>;
      config.frontend.language = "javascript";
      await generate(`${stack}-${framework}-js`, config);
    }
  }
  await generate("django-deploy", record("django", "next", {
    deployment: ["railway", "render", "docker"],
    frontendDeployment: ["vercel"],
    capabilities: ["redis-cache", "background-jobs", "scheduled-jobs", "prometheus", "kafka"],
  }));
  await generate("gin-deploy", record("gin", "vite", {
    deployment: ["railway", "render", "docker"],
    frontendDeployment: ["netlify"],
    capabilities: ["redis-cache", "background-jobs", "scheduled-jobs", "prometheus"],
  }));
}, 240_000);

afterAll(async () => {
  for (const root of roots) await rm(root, { recursive: true, force: true });
});

describe("full-stack across languages (spec 8)", () => {
  it("is no longer pending on Django or Gin", () => {
    for (const stack of ["django", "gin"] as const) {
      expect(pendingEntry("workspace.fullstack", stack)).toBeUndefined();
      for (const target of ["docker", "railway", "render", "vercel", "netlify"]) {
        expect(pendingEntry(`deployment.${target}`, stack), target).toBeUndefined();
      }
    }
  });

  for (const stack of STACKS) {
    for (const framework of FRAMEWORKS) {
      const key = `${stack}-${framework}`;
      it(`${framework} + ${stack}: layout and root commands that call into each side`, async () => {
        const project = projects.get(key)!;
        for (const file of ["frontend/package.json", "backend/openapi/openapi.yaml", "docker-compose.yml", "e2e/api.e2e.mts", "praxis.architecture.json", "AGENTS.md"]) {
          expect(existsSync(path.join(project, file)), file).toBe(true);
        }
        const root = await json(key, "package.json");
        for (const script of ["dev", "test", "lint", "build", "verify", "api:client", "e2e"]) {
          expect(root.scripts[script], script).toBeTypeOf("string");
        }
        expect(root.scripts["api:client"]).toBe(`npx --yes praxiflow@9.9.9 client backend/openapi/openapi.yaml --out frontend/${clientDir(framework)}`);
        expect(root.scripts.verify).toBe("npx --yes praxiflow@9.9.9 verify");
        if (stack === "express") {
          expect(root.workspaces).toEqual(["frontend", "backend"]);
        } else {
          // Django and Gin are not npm workspaces: the root scripts call pdm or go in backend/.
          expect(root.workspaces).toEqual(["frontend"]);
          expect(existsSync(path.join(project, "backend", "package.json"))).toBe(false);
          const tool = stack === "django" ? "pdm run" : "go ";
          for (const script of ["dev:backend", "lint:backend", "test:backend"]) expect(root.scripts[script], script).toContain(tool);
          expect(root.scripts["dev:backend"]).toMatch(/^node scripts\/backend\.mjs /);
          if (stack === "django") expect(root.scripts["api:schema"]).toBe("cd backend && pdm run schema");
          expect(await read(key, "pnpm-workspace.yaml")).toBe("packages:\n  - frontend\n");
          // The backend's own files sit in backend/, CI and Compose at the root.
          expect(existsSync(path.join(project, "backend", stack === "django" ? "manage.py" : "go.mod"))).toBe(true);
          expect(existsSync(path.join(project, "backend", GH))).toBe(false);
          expect(existsSync(path.join(project, ".env.example"))).toBe(false);
        }
        // backend.yml's Checkov step scans backend/ with backend/.checkov.yaml.
        expect(existsSync(path.join(project, "backend", ".checkov.yaml"))).toBe(true);
        expect(existsSync(path.join(project, ".checkov.yaml"))).toBe(false);
        const architecture = await json(key, "praxis.architecture.json");
        expect(architecture).toMatchObject({ root: "backend", frontend: "frontend" });
      });

      it(`${framework} + ${stack}: the typed client is the one praxiflow client writes from the contract`, async () => {
        const project = projects.get(key)!;
        const committed = await read(key, `frontend/${clientDir(framework)}/index.ts`);
        const scratch = await mkdtemp(path.join(os.tmpdir(), "praxis-p5-client-"));
        roots.push(scratch);
        // What the root's api:client script and CI's staleness check run, from the project root.
        const { file } = await generateClient({ input: "backend/openapi/openapi.yaml", outDir: path.join(scratch, "client"), cwd: project });
        expect(await readFile(file, "utf8")).toBe(committed);
        expect(committed).toContain("Source: backend/openapi/openapi.yaml");
        const e2e = await read(key, "e2e/api.e2e.mts");
        expect(e2e).toContain(`from "../frontend/${clientDir(framework)}/index.ts"`);
        expect(e2e).toContain(`http://localhost:${PORT[stack]}`);
        expect(e2e).toContain(stack === "express" ? "api.getLiveness()" : "api.healthLive()");
      });

      it(`${framework} + ${stack}: API URL and CORS wiring`, async () => {
        const backendEnv = await read(key, "backend/.env.example");
        expect(envValue(backendEnv, "CORS_ORIGIN")).toBe(DEV_ORIGIN[framework]);
        if (framework === "angular") {
          expect(await read(key, "frontend/src/app/api.ts")).toContain(`export const API_URL = "http://localhost:${PORT[stack]}";`);
        } else {
          const frontendEnv = await read(key, "frontend/.env.example");
          expect(envValue(frontendEnv, API_KEY[framework])).toBe(`http://localhost:${PORT[stack]}`);
        }
        const compose = parseYaml(await read(key, "docker-compose.yml")) as { services: Record<string, any> };
        const origins = String(compose.services.api.environment.CORS_ORIGIN).split(",");
        expect(origins).toContain("http://localhost:3000");
        expect(origins).toContain(DEV_ORIGIN[framework]);
        if (framework === "next") {
          expect(compose.services.frontend.environment.API_INTERNAL_URL).toBe(`http://api:${PORT[stack]}`);
        }
      });

      it(`${framework} + ${stack}: Compose runs the frontend, the API and PostgreSQL`, async () => {
        const compose = parseYaml(await read(key, "docker-compose.yml")) as { services: Record<string, any> };
        expect(Object.keys(compose.services)).toEqual(expect.arrayContaining(["migrate", "api", "frontend", "postgres"]));
        expect(compose.services.frontend.build).toMatchObject({ context: ".", dockerfile: "frontend/Dockerfile.frontend" });
        expect(compose.services.frontend.ports).toEqual([framework === "next" ? "127.0.0.1:3000:3000" : "127.0.0.1:3000:80"]);
        expect(compose.services.frontend.depends_on).toEqual({ api: { condition: "service_healthy" } });
        // Express builds from the workspace root (its lockfile); Django and Gin from backend/.
        expect(compose.services.api.build).toEqual(stack === "express" ? { context: ".", dockerfile: "backend/Dockerfile" } : { context: "./backend" });
        expect(existsSync(path.join(projects.get(key)!, "frontend", "Dockerfile.frontend"))).toBe(true);
      });

      it(`${framework} + ${stack}: CI has the frontend, typed-client and end-to-end jobs; the backend's checks are path filtered`, async () => {
        const ci = parseYaml(await read(key, `${GH}/workflows/ci.yml`)) as { jobs: Record<string, { steps: Array<{ run?: string }> }> };
        expect(Object.keys(ci.jobs)).toEqual([stack === "express" ? "check" : "frontend", "api-client", "e2e"]);
        const runs = (job: string) => ci.jobs[job].steps.map((step) => step.run ?? "").join("\n");
        expect(runs("api-client")).toContain(`client backend/openapi/openapi.yaml --out frontend/${clientDir(framework)}`);
        expect(runs("api-client")).toContain(`git status --porcelain -- frontend/${clientDir(framework)}`);
        expect(runs("e2e")).toContain("docker compose up --build --wait");
        expect(runs("e2e")).toContain("e2e/api.e2e.mts");
        const backend = parseYaml(await read(key, `${GH}/workflows/backend.yml`)) as {
          on: Record<string, { paths: string[] }>;
          jobs: { check: { steps: Array<{ name?: string; run?: string; uses?: string; "working-directory"?: string }> } };
        };
        expect(backend.on.pull_request.paths).toContain("backend/**");
        // verify checks both sides, so the workspace's packages are installed, from the lockfile, before it runs.
        const steps = backend.jobs.check.steps;
        const at = (match: (step: { name?: string; run?: string; uses?: string }) => boolean) => steps.findIndex(match);
        const install = at((step) => step.run === "npm ci");
        expect(steps[install]["working-directory"]).toBe(".");
        expect(at((step) => step.uses?.startsWith("actions/setup-node@") === true)).toBeLessThan(install);
        expect(at((step) => step.name === "Install the pinned npm")).toBeGreaterThan(-1);
        expect(at((step) => step.name === "Praxis verify")).toBeGreaterThan(install);
      });
    }
  }

  it("a JavaScript frontend gets the typed client too, and its linter skips it", async () => {
    for (const stack of STACKS) {
      for (const framework of ["next", "vite", "vue", "astro"] as const) {
        const key = `${stack}-${framework}-js`;
        expect(existsSync(path.join(projects.get(key)!, "frontend", clientDir(framework), "index.ts")), key).toBe(true);
        const eslint = await read(key, `frontend/${framework === "vite" ? "eslint.config.js" : "eslint.config.mjs"}`);
        expect(eslint, key).toContain(framework === "next" ? '"lib/api-client/**"' : '"src/api"');
      }
    }
  });

  it("Django and Gin deploy targets build the backend from backend/; the frontend hosts build the frontend", async () => {
    const django = await read("django-deploy", "render.yaml");
    expect(django).toContain("runtime: docker\n    rootDir: backend\n");
    expect(django).toContain("preDeployCommand: python manage.py migrate --noinput");
    expect(django).toContain("key: DJANGO_SECRET_KEY\n        generateValue: true");
    expect(django).toContain("name: p5-django-next-worker\n    runtime: docker");
    expect(django).toContain("dockerCommand: celery -A config worker");
    expect(django).toContain("Kafka (KAFKA_BROKERS): Render provisions none");
    expect(django).not.toContain("runtime: node");
    const djangoRailway = await read("django-deploy", ".railway/railway.ts");
    expect(djangoRailway).toContain('rootDirectory: "backend"');
    expect(djangoRailway).toContain('builder: "DOCKERFILE"');
    expect(djangoRailway).toContain('preDeploy: ["python", "manage.py", "migrate", "--noinput"]');
    expect(djangoRailway).toContain('const worker = service("p5-django-next-worker"');
    expect(djangoRailway).toContain("DJANGO_SECRET_KEY: preserve(),");
    expect(existsSync(path.join(projects.get("django-deploy")!, "frontend", "vercel.json"))).toBe(true);

    const gin = await read("gin-deploy", "render.yaml");
    expect(gin).toContain("runtime: go\n    rootDir: backend\n");
    expect(gin).toContain("preDeployCommand: ./bin/migrate");
    expect(gin).toContain("startCommand: ./bin/scheduler");
    const ginRailway = await read("gin-deploy", ".railway/railway.ts");
    expect(ginRailway).toContain('preDeploy: "./bin/migrate"');
    expect(ginRailway).toContain('start: "./bin/worker"');
    // Netlify builds the frontend workspace from the repository root.
    expect(await read("gin-deploy", "netlify.toml")).toContain("frontend");
    // The railway devDependency is on the workspace root, where Node is.
    expect((await json("gin-deploy", "package.json")).devDependencies.railway).toBe("3.26.0");
    // Compose mounts the capabilities' ops/ files from backend/.
    expect(await read("gin-deploy", "docker-compose.yml")).toContain("./backend/ops/prometheus/prometheus.yml:");
    expect(existsSync(path.join(projects.get("gin-deploy")!, "backend", "ops", "prometheus", "prometheus.yml"))).toBe(true);
  });

  it("the Django full-stack backend workflow carries each capability's production settings", async () => {
    const backend = await read("django-deploy", `${GH}/workflows/backend.yml`);
    expect(backend).toContain("working-directory: backend");
    expect(backend).toContain("REDIS_URL:");
    expect(backend).toContain("docker build -t p5-django-next-api:ci backend");
    const dependabot = await read("django-deploy", `${GH}/dependabot.yml`);
    expect(dependabot).toContain("package-ecosystem: pip\n    directory: /backend\n");
    expect(dependabot).toContain("package-ecosystem: npm\n    directory: /\n");
  });

  it("the Gin full-stack Dependabot config updates the Go modules in backend/", async () => {
    const dependabot = await read("gin-deploy", `${GH}/dependabot.yml`);
    expect(dependabot).toContain("package-ecosystem: gomod\n    directory: /backend\n");
    expect(dependabot).toContain("package-ecosystem: npm\n    directory: /\n");
    expect(dependabot).not.toContain("package-ecosystem: pip");
    expect(dependabot.match(/package-ecosystem: gomod/g)).toHaveLength(1);
  });

  it("installs the Node workspace, then the Django or Gin backend in backend/", () => {
    const django = toEngineConfig(parseConfigV4({ ...record("django", "next"), installDependencies: true }));
    expect(installCommands(django).map(({ command, args, cwd }) => [command, ...args, cwd ?? "."].join(" "))).toEqual([
      "npm install .",
      "pdm install backend",
    ]);
    const gin = toEngineConfig(parseConfigV4({ ...record("gin", "vue"), packageManager: "pnpm" }));
    expect(installCommands(gin).map(({ command, args, cwd }) => [command, ...args, cwd ?? "."].join(" "))).toEqual([
      "pnpm install .",
      "go mod tidy backend",
    ]);
  });

  it("refuses Railway for a Django or Gin backend on its own, with the reason and what to choose", () => {
    for (const stack of ["django", "gin"] as const) {
      expect(() => parseConfigV4({
        schemaVersion: 4,
        name: "api",
        shape: "backend",
        backend: { architecture: "server", stack, auth: { provider: "none" }, capabilities: { requested: [] }, deployment: ["railway"] },
      })).toThrow(/railway needs Node beside a (Django|Gin) backend: .*Choose --deploy render or docker, or a full-stack project/);
      // Render and Docker serve a backend on its own.
      expect(() => parseConfigV4({
        schemaVersion: 4,
        name: "api",
        shape: "backend",
        backend: { architecture: "server", stack, auth: { provider: "none" }, capabilities: { requested: [] }, deployment: ["render", "docker"] },
      })).not.toThrow();
    }
  });

  it("keeps refusing a frontend Docker image beside a serverless backend, with the reason", () => {
    for (const platform of ["convex", "supabase"] as const) {
      expect(pendingEntry("deployment.docker", platform)?.reason).toMatch(/generated code from the repository root.*--deploy vercel or --deploy netlify/);
    }
  });
});
