import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { resolveCommand } from "../../src/verify/commands";
import { loadVerifyProject } from "../../src/verify/project";
import { runVerify } from "../../src/verify/runner";
import { defaultSteps } from "../../src/verify/steps";
import { publishedPort } from "../../src/verify/steps/runtime";
import { allTools, expressConfig, fakeHttp, fakeProject, fakeRunner, removeTemporaryRoots } from "./helpers";

afterEach(removeTemporaryRoots);

const signals = () => ({ on: vi.fn(), off: vi.fn(), exit: vi.fn() });
const djangoConfig = { schemaVersion: 3, praxisVersion: "1.4.6", name: "api", projectType: "pro-backend", pro: { stack: "python-django", requestedCapabilities: [], resolvedCapabilities: [] } };
const ginConfig = { ...djangoConfig, pro: { ...djangoConfig.pro, stack: "go-gin" } };
const convexConfig = { schemaVersion: 4, name: "app", shape: "backend", backend: { architecture: "serverless", platform: "convex" }, packageManager: "pnpm" };
const supabaseConfig = { ...convexConfig, backend: { architecture: "serverless", platform: "supabase" } };

/** Runs every default step except doctor, which needs real Praxis files (tested in the output tests). */
async function verify(root: string, options: { fast?: boolean; runner?: ReturnType<typeof fakeRunner>; http?: ReturnType<typeof fakeHttp>; tools?: (name: string) => string | undefined } = {}) {
  return runVerify({
    project: loadVerifyProject(root),
    praxisVersion: "2.0.0",
    fast: options.fast,
    steps: defaultSteps().filter((step) => step.id !== "static.doctor"),
    run: options.runner ?? fakeRunner(),
    httpGet: options.http ?? fakeHttp(),
    findExecutable: options.tools ?? allTools,
    sleep: async () => undefined,
    signals: signals(),
  });
}

describe("which command each check runs", () => {
  it("prefers the architecture record, then package.json scripts, then the stack default", () => {
    const root = fakeProject({
      packageJson: { scripts: { lint: "eslint .", "test:unit": "vitest run unit", test: "vitest run", typecheck: "tsc --noEmit" } },
      record: { commands: { lint: "pnpm exec eslint --max-warnings 0 ." } },
    });
    const project = loadVerifyProject(root);
    expect(resolveCommand(project, "lint")).toMatchObject({
      source: "record",
      spec: { command: "pnpm exec eslint --max-warnings 0 .", shell: true, cwd: root },
      requires: [{ name: "pnpm" }],
    });
    expect(resolveCommand(project, "test")?.spec.display).toBe("npm run test:unit");
    expect(resolveCommand(project, "typecheck")?.spec.display).toBe("npm run typecheck");
    expect(resolveCommand(project, "format")).toBeUndefined();
    // Migrations and seed data run against the Compose stack, so only the record names them.
    expect(resolveCommand(project, "migrate")).toBeUndefined();
  });

  it("type-checks a TypeScript project without a typecheck script with its own tsc", () => {
    const root = fakeProject({ files: { "tsconfig.json": "{}", "node_modules/.bin/tsc": "" } });
    expect(resolveCommand(loadVerifyProject(root), "typecheck")).toMatchObject({
      spec: { command: path.join(root, "node_modules/.bin/tsc"), args: ["--noEmit", "-p", "tsconfig.json"], display: "npx tsc --noEmit" },
      requires: [],
    });
  });

  it("runs the commands Django's and Gin's CI run", () => {
    const django = loadVerifyProject(fakeProject({ config: djangoConfig, packageJson: false, files: { "pyproject.toml": "[tool.importlinter]\nroot_package = \"api\"\n" } }));
    expect(["format", "lint", "typecheck", "architecture", "test"].map((purpose) => resolveCommand(django, purpose as never)?.spec.display)).toEqual([
      "pdm run ruff format --check .",
      "pdm run ruff check .",
      "pdm run mypy .",
      "pdm run lint-imports",
      "pdm run pytest",
    ]);
    expect(resolveCommand(django, "lint")?.requires.map((tool) => tool.name)).toEqual(["pdm"]);

    const gin = loadVerifyProject(fakeProject({ config: ginConfig, packageJson: false }));
    expect(["format", "lint", "typecheck", "architecture", "test"].map((purpose) => resolveCommand(gin, purpose as never)?.spec.display)).toEqual([
      "gofmt -l .",
      "go vet ./...",
      "go build ./...",
      undefined,
      "go test ./...",
    ]);
  });
});

describe("the default steps", () => {
  it("run the project's scripts in order on an Express project and pass", async () => {
    const root = fakeProject({ installed: true, files: { "openapi/openapi.yaml": "openapi: 3.1.0\npaths:\n  /health:\n    get:\n      responses:\n        '200':\n          description: ok\n" } });
    const runner = fakeRunner();
    const run = await verify(root, { runner });
    expect(runner.calls.map((call) => call.display)).toEqual(["npm run lint", "npm run test"]);
    expect(run.report.ok).toBe(true);
    expect(run.report.steps.map((step) => [step.id, step.ok, step.findings.map((finding) => finding.rule)])).toEqual([
      ["static.dependencies", true, []],
      ["static.record", true, ["verify/record-missing"]],
      ["static.format", true, ["verify/not-configured"]],
      ["static.lint", true, []],
      ["static.typecheck", true, ["verify/not-configured"]],
      ["static.architecture", true, ["verify/not-configured"]],
      ["static.openapi", true, []],
      ["tests.unit", true, []],
      ["tests.integration", true, ["verify/not-configured"]],
      // A 1.x Express project has no Compose file: the runtime phase is a note.
      ["runtime.up", true, ["verify/not-configured"]],
    ]);
  });

  it("report missing dependencies with the install command, and skip the scripts", async () => {
    const root = fakeProject({ files: { "package-lock.json": "{}" } });
    const run = await verify(root, { fast: true });
    expect(run.report.steps[0]).toMatchObject({
      id: "static.dependencies",
      ok: false,
      findings: [{ file: "package.json", rule: "verify/dependencies-missing", fix: "Install them from the lockfile: npm ci" }],
    });
    expect(run.skipped.map((item) => item.id)).toEqual(["static.format", "static.lint", "static.typecheck", "static.architecture", "tests.unit", "tests.integration"]);
  });

  it("turn a failing script's output into findings, or into its last lines", async () => {
    const root = fakeProject({ installed: true });
    const runner = fakeRunner({
      "npm run lint": { code: 1, output: `\n${root}/src/a.ts\n  3:7  error  'x' is never used  no-unused-vars\n\n✖ 1 problem\n` },
      "npm run test": { code: 1, output: "something unexpected happened\nnpm ERR! code 1\n" },
    });
    const run = await verify(root, { runner, fast: true });
    const lint = run.report.steps.find((step) => step.id === "static.lint")!;
    expect(lint).toMatchObject({ ok: false, findings: [{ file: "src/a.ts", line: 3, rule: "eslint/no-unused-vars", fix: "Fix the lint error at src/a.ts:3, then run: npm run lint" }] });
    const unit = run.report.steps.find((step) => step.id === "tests.unit")!;
    expect(unit.findings).toEqual([{
      file: null,
      line: null,
      rule: "verify/test-failed",
      message: "\"npm run test\" exited with code 1.\nsomething unexpected happened\nnpm ERR! code 1",
      fix: "Run \"npm run test\", fix what it reports, then run praxiflow verify again.",
    }]);
  });

  it("check the architecture record and the OpenAPI contract", async () => {
    const root = fakeProject({
      installed: true,
      record: { architectureVersion: 1, stack: "gin", contracts: { openapi: "api/openapi.json" } },
      files: { "api/openapi.json": JSON.stringify({ openapi: "3.1.0", paths: { "/a": { post: {} }, b: {} } }) },
    });
    const run = await verify(root, { fast: true });
    expect(run.report.steps.find((step) => step.id === "static.record")).toMatchObject({
      ok: false,
      findings: [{ file: "praxis.architecture.json", rule: "verify/record-stack-mismatch" }],
    });
    expect(run.report.steps.find((step) => step.id === "static.openapi")?.findings.map((finding) => [finding.file, finding.rule, finding.message])).toEqual([
      ["api/openapi.json", "openapi/responses", "POST /a declares no responses."],
      ["api/openapi.json", "openapi/path", "The path \"b\" does not start with \"/\"."],
    ]);
  });

  it("report gofmt's file list as findings", async () => {
    const root = fakeProject({ config: ginConfig, packageJson: false });
    const runner = fakeRunner({ "gofmt -l .": { code: 0, output: "internal/http/server.go\n" } });
    const run = await verify(root, { runner, fast: true });
    expect(run.report.steps.find((step) => step.id === "static.format")).toMatchObject({
      ok: false,
      findings: [{ file: "internal/http/server.go", rule: "gofmt/unformatted", fix: "gofmt -w internal/http/server.go" }],
    });
    expect(runner.calls.map((call) => call.display)).toEqual(["gofmt -l .", "go vet ./...", "go build ./...", "go test ./..."]);
  });

  it("require pdm for Django, go for Gin, and docker only when there is a Compose file", async () => {
    const missing = (root: string, fast = false) => verify(root, { tools: () => undefined, fast }).then(
      () => [],
      (error: { missing?: Array<{ name: string }> }) => error.missing?.map((tool) => tool.name),
    );
    expect(await missing(fakeProject({ config: djangoConfig, packageJson: false, files: { "docker-compose.yml": "services: {}\n" } }))).toEqual(["pdm", "docker"]);
    expect(await missing(fakeProject({ config: djangoConfig, packageJson: false, files: { "docker-compose.yml": "services: {}\n" } }), true)).toEqual(["pdm"]);
    expect(await missing(fakeProject({ config: ginConfig, packageJson: false }))).toEqual(["go"]);
    expect(await missing(fakeProject({ installed: true }))).toEqual(["npm"]);
  });

  it("require the platform tools for Convex and Supabase, whose checks are notes until phase 4", async () => {
    const missing = (root: string, fast = false) => verify(root, { tools: (name) => (["pnpm", "npx"].includes(name) ? `/bin/${name}` : undefined), fast }).then(
      () => [],
      (error: { missing?: Array<{ name: string }> }) => error.missing?.map((tool) => tool.name),
    );
    expect(await missing(fakeProject({ config: convexConfig, installed: true }))).toEqual(["npx convex"]);
    expect(await missing(fakeProject({ config: supabaseConfig, installed: true }))).toEqual(["supabase", "deno", "docker"]);
    expect(await missing(fakeProject({ config: supabaseConfig, installed: true }), true)).toEqual(["supabase", "deno"]);

    const run = await verify(fakeProject({ config: supabaseConfig, installed: true, packageJson: { scripts: {} } }));
    const platform = run.report.steps.filter((step) => step.id.endsWith(".platform"));
    expect(platform.map((step) => [step.id, step.ok, step.findings[0].rule])).toEqual([
      ["static.platform", true, "verify/not-available"],
      ["tests.platform", true, "verify/not-available"],
      ["runtime.platform", true, "verify/not-available"],
    ]);
    expect(platform[0].findings[0].message).toBe("Database lint (supabase db lint) and the service-role key check is not available for Supabase projects yet.");
  });
});

describe("the runtime steps", () => {
  const composeProject = (record?: Record<string, unknown>) => fakeProject({
    config: ginConfig,
    packageJson: false,
    files: { "docker-compose.yml": "services:\n  api: {}\n" },
    ...(record ? { record } : {}),
  });

  it("start the stack, migrate and seed from the record, call the health endpoints and tear down", async () => {
    const root = composeProject({ stack: "gin", commands: { migrate: "make migrate", seed: "make seed" } });
    const runner = fakeRunner({ "docker compose -f docker-compose.yml -p praxis-verify-api port api 8080": { code: 0, output: "127.0.0.1:18080\n" } });
    const http = fakeHttp();
    const run = await verify(root, { runner, http });
    expect(run.report.ok).toBe(true);
    const runtime = runner.calls.filter((call) => call.command === "docker" || call.shell).map((call) => call.display);
    expect(runtime).toEqual([
      "docker compose -f docker-compose.yml -p praxis-verify-api up --wait --build",
      "make migrate",
      "make seed",
      "docker compose -f docker-compose.yml -p praxis-verify-api port api 8080",
      "docker compose -f docker-compose.yml -p praxis-verify-api down --volumes --remove-orphans",
    ]);
    expect(http.urls).toEqual([
      "http://127.0.0.1:18080/api/v1/health/live",
      "http://127.0.0.1:18080/api/v1/health/ready",
      "http://127.0.0.1:18080/api/v1/health/startup",
    ]);
    expect(run.report.steps.filter((step) => step.id.startsWith("runtime.")).map((step) => step.id)).toEqual([
      "runtime.up", "runtime.migrate", "runtime.seed", "runtime.health", "runtime.probes", "runtime.down",
    ]);
  });

  it("report a failing health endpoint and still tear down", async () => {
    const root = composeProject({ stack: "gin", runtime: { service: "web", port: 3000, healthPaths: ["/healthz"] } });
    const runner = fakeRunner({ "docker compose -f docker-compose.yml -p praxis-verify-api port web 3000": { code: 0, output: "0.0.0.0:3001" } });
    const run = await verify(root, { runner, http: fakeHttp({ "/healthz": 503 }) });
    expect(run.report.steps.find((step) => step.id === "runtime.health")).toMatchObject({
      ok: false,
      findings: [{ rule: "runtime/health", message: "GET /healthz returned 503, expected 200." }],
    });
    expect(run.skipped.map((item) => item.id)).toEqual(["runtime.probes"]);
    expect(runner.calls.at(-1)?.display).toContain("down --volumes --remove-orphans");
  });

  it("tear down after a failed start, and say how to read the logs", async () => {
    const root = composeProject();
    const runner = fakeRunner({ "docker compose -f docker-compose.yml -p praxis-verify-api up": { code: 1, output: "Error: port is already allocated" } });
    const run = await verify(root, { runner });
    expect(run.report.steps.find((step) => step.id === "runtime.up")?.findings[0]).toMatchObject({
      rule: "runtime/compose-up",
      fix: expect.stringContaining("docker compose -f docker-compose.yml -p praxis-verify-api logs api"),
    });
    expect(run.report.steps.at(-1)).toMatchObject({ id: "runtime.down", ok: true });
  });

  it("read the published port Docker prints", () => {
    expect(publishedPort("127.0.0.1:8080\n")).toBe(8080);
    expect(publishedPort("[::]:49153")).toBe(49153);
    expect(publishedPort("")).toBeUndefined();
  });

  it("use a Compose project of their own, named after the project", async () => {
    const root = fakeProject({ config: { ...expressConfig, name: "My Shop!" }, packageJson: false, files: { "compose.yaml": "services: {}\n" } });
    const runner = fakeRunner();
    await verify(root, { runner });
    expect(runner.calls[0].args.slice(0, 5)).toEqual(["compose", "-f", path.join(root, "compose.yaml"), "-p", "praxis-verify-my-shop"]);
  });
});
