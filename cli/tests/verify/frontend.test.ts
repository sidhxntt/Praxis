import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveCommand, resolveFrontendCommand } from "../../src/verify/commands";
import { loadVerifyProject } from "../../src/verify/project";
import { runVerify } from "../../src/verify/runner";
import { defaultSteps } from "../../src/verify/steps";
import type { CommandResult } from "../../src/verify/types";
import { allTools, expressConfig, fakeHttp, fakeProject, FakeProjectOptions, fakeRunner, removeTemporaryRoots } from "./helpers";

/**
 * A full-stack project's frontend has its own lint, type check and tests
 * (frontend/package.json). Its praxis.architecture.json describes the backend
 * only, so verify has steps of its own for them, on every backend.
 */

afterEach(removeTemporaryRoots);

const NEXT_SCRIPTS = { dev: "next dev", build: "next build", lint: "eslint .", test: "vitest run" };
const FRONTEND = {
  "frontend/package.json": JSON.stringify({ name: "shop-frontend", scripts: NEXT_SCRIPTS }),
  "frontend/tsconfig.json": "{}",
};
const PDM = { lint: "cd backend && pdm run lint", typecheck: "cd backend && pdm run typecheck", test: "cd backend && pdm run test" };
const GO = { lint: "cd backend && go run golangci-lint run", typecheck: "cd backend && go vet ./...", test: "cd backend && go test ./..." };

const fullstack = (backend: Record<string, unknown>) =>
  ({ schemaVersion: 4, name: "shop", shape: "fullstack", frontend: { framework: "next" }, backend, packageManager: "npm" });

/** The generated full-stack projects' scripts and recorded commands, as Praxis writes them. */
const PROJECTS: Record<string, FakeProjectOptions & { backendCommands: string[] }> = {
  express: {
    config: fullstack({ architecture: "server", stack: "express" }),
    packageJson: { scripts: { lint: "cd frontend && npm run lint && cd ../backend && npm run lint", test: "cd frontend && npm run test && cd ../backend && npm run test" } },
    record: { stack: "express", commands: { lint: "cd backend && npm run lint", typecheck: "cd backend && npm run typecheck", test: "cd backend && npm run test" } },
    files: { ...FRONTEND, "backend/package.json": JSON.stringify({ scripts: { lint: "eslint .", typecheck: "tsc --noEmit", test: "vitest run" } }) },
    backendCommands: ["cd backend && npm run lint", "cd backend && npm run typecheck", "cd backend && npm run test"],
  },
  django: {
    config: fullstack({ architecture: "server", stack: "django" }),
    packageJson: { scripts: { lint: "npm run lint:frontend && npm run lint:backend", "lint:frontend": "cd frontend && npm run lint" } },
    record: { stack: "django", commands: PDM },
    files: { ...FRONTEND, "backend/pyproject.toml": "" },
    backendCommands: Object.values(PDM),
  },
  gin: {
    config: fullstack({ architecture: "server", stack: "gin" }),
    packageJson: { scripts: { lint: "npm run lint:frontend && npm run lint:backend", "lint:frontend": "cd frontend && npm run lint" } },
    record: { stack: "gin", commands: GO },
    files: { ...FRONTEND, "backend/go.mod": "" },
    backendCommands: Object.values(GO),
  },
  // Convex records the root scripts, which run both sides; verify runs its half, so nothing runs twice.
  convex: {
    config: fullstack({ architecture: "serverless", platform: "convex" }),
    packageJson: {
      scripts: {
        lint: "npm run lint:frontend && npm run lint:convex", "lint:frontend": "cd frontend && npm run lint", "lint:convex": "eslint .",
        test: "npm run test:frontend && npm run test:convex", "test:frontend": "cd frontend && npm run test", "test:convex": "vitest run",
        typecheck: "tsc --noEmit -p convex/tsconfig.json",
      },
    },
    record: { platform: "convex", commands: { lint: "npm run lint", typecheck: "npm run typecheck", test: "npm run test" } },
    files: FRONTEND,
    backendCommands: ["npm run lint:convex", "npm run typecheck", "npm run test:convex"],
  },
  supabase: {
    config: fullstack({ architecture: "serverless", platform: "supabase" }),
    packageJson: { scripts: { lint: "npm run lint:frontend && npm run lint:supabase" } },
    record: { platform: "supabase", commands: { lint: "npm run lint", test: "npm run test" } },
    files: { ...FRONTEND, "supabase/functions/deno.json": "{}" },
    backendCommands: [],
  },
};

const FRONTEND_STEPS = ["static.frontend-lint", "static.frontend-typecheck", "tests.frontend"];
const FRONTEND_COMMANDS = ["cd frontend && npm run lint", "cd frontend && npx tsc --noEmit", "cd frontend && npm run test"];
// Those that need Docker, a database or real Praxis files; tested elsewhere.
const LEFT_OUT = /^(static\.(doctor|doctor-architecture|convex-codegen)|tests\.(database|integration|database-down|supabase.*)|runtime\..*)$/;

async function verify(root: string, answers: Record<string, Partial<CommandResult>> = {}, fast = true) {
  const runner = fakeRunner(answers);
  const run = await runVerify({
    project: loadVerifyProject(root),
    praxisVersion: "2.5.1",
    fast,
    steps: defaultSteps().filter((step) => !LEFT_OUT.test(step.id)),
    run: runner,
    httpGet: fakeHttp(),
    env: {},
    findExecutable: allTools,
    signals: { on: vi.fn(), off: vi.fn(), exit: vi.fn() },
  });
  const step = (id: string) => run.report.steps.find((item) => item.id === id);
  return { run, step, commands: runner.calls.map((call) => call.display) };
}

describe.each(Object.entries(PROJECTS))("verify on a full-stack %s project", (_name, { backendCommands, ...options }) => {
  const project = () => fakeProject({ ...options, installed: true });

  it.each([true, false])("runs the frontend's lint, type check and tests once each (fast: %s)", async (fast) => {
    const root = project();
    const { run, commands } = await verify(root, {}, fast);
    for (const id of FRONTEND_STEPS) expect(run.report.steps.map((item) => item.id)).toContain(id);
    expect(commands).toEqual(expect.arrayContaining([...FRONTEND_COMMANDS, ...backendCommands]));
    expect(commands.filter((command) => command.includes("frontend")).sort()).toEqual([...FRONTEND_COMMANDS].sort());
    // A root script that runs both sides would run the frontend a second time.
    expect(commands).not.toContain("npm run lint");
    expect(commands).not.toContain("npm run test");
  });

  it("reports a frontend lint error, type error and failing test at the frontend's file", async () => {
    const root = project();
    const { run, step } = await verify(root, {
      "cd frontend && npm run lint": { code: 1, output: `\n${root}/frontend/app/page.tsx\n  3:7  error  Unexpected any. Specify a different type  @typescript-eslint/no-explicit-any\n\n✖ 1 problem\n` },
      "cd frontend && npx tsc --noEmit": { code: 2, output: "lib/price.ts(4,3): error TS2322: Type 'string' is not assignable to type 'number'.\n" },
      "cd frontend && npm run test": { code: 1, output: " FAIL  test/price.test.ts > adds tax\nAssertionError: expected 2 to be 3\n\n ❯ test/price.test.ts:4:17\n" },
    });
    expect(run.report.ok).toBe(false);
    expect(step("static.frontend-lint")).toMatchObject({ ok: false, findings: [{
      file: "frontend/app/page.tsx", line: 3, rule: "eslint/@typescript-eslint/no-explicit-any",
      fix: "Fix the lint error at frontend/app/page.tsx:3, then run: cd frontend && npm run lint",
    }] });
    expect(step("static.frontend-typecheck")).toMatchObject({ ok: false, findings: [{
      file: "frontend/lib/price.ts", line: 4, rule: "typescript/TS2322",
      fix: "Fix the type error at frontend/lib/price.ts:4, then run: cd frontend && npx tsc --noEmit",
    }] });
    expect(step("tests.frontend")).toMatchObject({ ok: false, findings: [{
      file: "frontend/test/price.test.ts", line: 4, rule: "test/failed", message: "adds tax failed",
      fix: "Fix the failing test at frontend/test/price.test.ts:4, or the code it tests, then run: cd frontend && npm run test",
    }] });
  });
});

describe("which frontend commands verify runs", () => {
  it("only those the frontend has: a JavaScript frontend has no type check", async () => {
    const { "frontend/tsconfig.json": _, ...files } = PROJECTS.gin.files!;
    const { run } = await verify(fakeProject({ ...PROJECTS.gin, files, installed: true }));
    expect(run.report.steps.map((step) => step.id).filter((id) => id.includes("frontend"))).toEqual(["static.frontend-lint", "tests.frontend"]);
  });

  it("prefers the frontend's own typecheck script", () => {
    const files = { ...PROJECTS.gin.files, "frontend/package.json": JSON.stringify({ scripts: { typecheck: "tsc -b" } }) };
    const project = loadVerifyProject(fakeProject({ ...PROJECTS.gin, files }));
    expect(resolveFrontendCommand(project, "typecheck")?.spec).toMatchObject({ args: ["run", "typecheck"], cwd: path.join(project.root, "frontend") });
    expect(resolveFrontendCommand(project, "lint")).toBeUndefined();
  });

  it("checks Vue's components with vue-tsc and Astro's with astro check, in frontend/", () => {
    const vue = loadVerifyProject(fakeProject({ ...PROJECTS.gin, files: { ...PROJECTS.gin.files, "node_modules/.bin/vue-tsc": "" } }));
    expect(resolveFrontendCommand(vue, "typecheck")?.spec).toMatchObject({
      command: "npx --no-install vue-tsc --noEmit -p tsconfig.json", cwd: path.join(vue.root, "frontend"), display: "cd frontend && npx vue-tsc --noEmit",
    });
    const astro = loadVerifyProject(fakeProject({ ...PROJECTS.gin, files: { ...PROJECTS.gin.files, "frontend/astro.config.mjs": "" } }));
    expect(resolveFrontendCommand(astro, "typecheck")?.spec.display).toBe("cd frontend && npx astro check");
  });

  it("adds nothing to a backend-only or a frontend-only project", async () => {
    const backend = fakeProject({ installed: true });
    const frontend = fakeProject({ installed: true, config: { ...fullstack({}), shape: "frontend" } });
    for (const root of [backend, frontend]) {
      const { run, commands } = await verify(root);
      expect(run.report.steps.some((step) => step.id.includes("frontend"))).toBe(false);
      expect(commands).toEqual(["npm run lint", "npm run test"]);
    }
  });

  it("runs the backend's half of the root scripts in a 1.x full-stack project, which has no record", () => {
    const { record: _, ...options } = PROJECTS.express;
    const project = loadVerifyProject(fakeProject({ ...options, config: { ...expressConfig, projectType: "fullstack" } }));
    expect(resolveCommand(project, "lint")?.spec.display).toBe("cd backend && npm run lint");
    expect(resolveCommand(project, "test")?.spec.display).toBe("cd backend && npm run test");
  });
});

describe("a recorded backend command", () => {
  it("runs in its folder, so its findings carry the path from the project root, and its tool is checked first", async () => {
    const root = fakeProject({ ...PROJECTS.django, installed: true });
    expect(resolveCommand(loadVerifyProject(root), "lint")).toMatchObject({
      spec: { command: "pdm run lint", cwd: path.join(root, "backend"), shell: true, display: "cd backend && pdm run lint" },
      requires: [{ name: "pdm" }],
    });
    const { step } = await verify(root, { "cd backend && pdm run test": { code: 1, output: "FAILED tests/test_orders.py::test_total - assert 1 == 2\n" } });
    expect(step("tests.unit")?.findings[0]).toMatchObject({ file: "backend/tests/test_orders.py", rule: "pytest/failed" });
  });
});
