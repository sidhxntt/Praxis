import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import ts from "typescript";
import { afterEach, describe, expect, it } from "vitest";
import { ProCapability, proCapabilities, recommendedProCapabilities, resolveProCapabilities } from "../../src/config/pro";
import { generateClient, parseDocument } from "../../src/lifecycle/client/openapi";
import { cleanupScratch, generate, proConfig } from "../lifecycle/helpers";

afterEach(cleanupScratch);

const METHODS = new Set(["get", "put", "post", "delete", "options", "head", "patch", "trace"]);

/** Every "METHOD /path" the OpenAPI document describes. */
async function describedOperations(project: string): Promise<string[]> {
  const document = parseDocument(await readFile(path.join(project, "openapi/openapi.yaml"), "utf8"));
  const paths = document.paths as Record<string, Record<string, unknown>>;
  return Object.entries(paths)
    .flatMap(([route, item]) => Object.keys(item).filter((key) => METHODS.has(key)).map((method) => `${method.toUpperCase()} ${route}`))
    .sort();
}

/**
 * Every route the generated Gin router registers, read from the Go sources: `x.Group("/p")`
 * prefixes and `x.GET("/p", ...)` calls, with gin's `:param` written as OpenAPI's `{param}`.
 */
async function ginRoutes(project: string): Promise<string[]> {
  const directory = path.join(project, "internal/httpserver");
  const files = (await readdir(directory)).filter((file) => file.endsWith(".go") && !file.endsWith("_test.go"));
  const routes: string[] = [];
  for (const file of files) {
    const source = await readFile(path.join(directory, file), "utf8");
    const groups = new Map<string, string>();
    for (const [, name, parent, prefix] of source.matchAll(/(\w+)\s*:=\s*(\w+)\.Group\("([^"]*)"\)/g)) {
      groups.set(name, (groups.get(parent) ?? "") + prefix);
    }
    for (const [, receiver, method, route] of source.matchAll(/(\w+)\.(GET|POST|PUT|PATCH|DELETE|HEAD|OPTIONS)\(\s*"([^"]*)"/g)) {
      routes.push(`${method} ${(groups.get(receiver) ?? "") + route.replace(/[:*](\w+)/g, "{$1}")}`);
    }
  }
  return routes.sort();
}

/**
 * The routes Django REST framework serves, so drf-spectacular describes: each `View.as_view()`
 * in config/urls.py, and core/urls.py under its include prefix. Admin, allauth, Prometheus and
 * the schema views themselves are not API operations.
 */
/** The DRF routes config/urls.py mounts: each URLconf it includes from the project, read statically. */
async function djangoRoutes(project: string): Promise<string[]> {
  const root = await readFile(path.join(project, "config/urls.py"), "utf8");
  const views = (source: string, prefix: string) =>
    [...source.matchAll(/path\("([^"]*)",\s*([\w.]+)\.as_view\(/g)]
      .map(([, route]) => `/${prefix}${route}`.replace(/<(?:\w+:)?(\w+)>/g, "{$1}"));
  const routes: string[] = [];
  for (const [, prefix, module] of root.matchAll(/path\("([^"]*)",\s*include\("([\w.]+)"\)\)/g)) {
    const file = path.join(project, ...module.split(".")) + ".py";
    if (!existsSync(file)) continue; // a package's own URLconf (allauth, django_prometheus): not DRF routes
    routes.push(...views(await readFile(file, "utf8"), prefix));
  }
  expect(routes).toContain("/api/v1/health/live");
  return routes.sort();
}

function typeCheck(file: string): string[] {
  const program = ts.createProgram([file], {
    strict: true,
    noEmit: true,
    target: ts.ScriptTarget.ES2022,
    module: ts.ModuleKind.ESNext,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    lib: ["lib.es2022.d.ts", "lib.dom.d.ts"],
    types: [],
  });
  return ts.getPreEmitDiagnostics(program).map((diagnostic) => ts.flattenDiagnosticMessageText(diagnostic.messageText, "\n"));
}

const routeCapabilities: ProCapability[] = ["jwt-auth", "fine-grained-auth", "prometheus", "realtime", "social-auth"];
const capabilitySets: Array<[string, ProCapability[]]> = [
  ["minimal", []],
  ...routeCapabilities.map((capability): [string, ProCapability[]] => [capability, [capability]]),
  ["recommended", recommendedProCapabilities],
  ["every capability", [...proCapabilities]],
];

function cloudFor(capabilities: ProCapability[]): "aws" | undefined {
  return resolveProCapabilities(capabilities).includes("terraform") ? "aws" : undefined;
}

describe("Pro OpenAPI contract", { timeout: 120_000 }, () => {
  it.each(capabilitySets)("Go openapi.yaml describes every route the router serves: %s", async (_label, capabilities) => {
    const project = await generate(proConfig("go-gin", capabilities, cloudFor(capabilities)));
    const routes = await ginRoutes(project);
    expect(routes).toContain("GET /api/v1/health/startup");
    expect(await describedOperations(project)).toEqual(routes);
    const document = await readFile(path.join(project, "openapi/openapi.yaml"), "utf8");
    // The markers stay, so `praxiflow add` can patch a capability's routes in later.
    expect(document).toContain("# @praxis:openapi-paths");
    expect(document).not.toMatch(/\{\{[^}]+\}\}/);
    // The generated project checks the same thing at run time, from gin's own route table.
    expect(await readFile(path.join(project, "internal/httpserver/openapi_test.go"), "utf8"))
      .toContain("func TestOpenAPIDescribesEveryRoute");
    expect(await readFile(path.join(project, "go.mod"), "utf8")).toContain("gopkg.in/yaml.v3");
  });

  it.each(capabilitySets.filter(([label]) => ["minimal", "jwt-auth", "recommended", "every capability"].includes(label)))(
    "Django ships the drf-spectacular schema for every API route: %s",
    async (_label, capabilities) => {
      const project = await generate(proConfig("python-django", capabilities, cloudFor(capabilities)));
      expect(await describedOperations(project)).toEqual(
        (await djangoRoutes(project)).map((route) => `${route.includes("/auth/token") ? "POST" : "GET"} ${route}`).sort(),
      );
      const document = parseDocument(await readFile(path.join(project, "openapi/openapi.yaml"), "utf8"));
      expect((document.info as Record<string, unknown>).title).toBe("service API");
      const pyproject = await readFile(path.join(project, "pyproject.toml"), "utf8");
      expect(pyproject).toContain('schema = "python manage.py openapi"');
      expect(pyproject).toContain('schema-check = "python manage.py openapi --check"');
      expect(await readFile(path.join(project, ".github/workflows/ci.yml"), "utf8")).toContain("pdm run schema-check");
      const command = await readFile(path.join(project, "core/management/commands/openapi.py"), "utf8");
      expect(command).toContain('"--fail-on-warn"');
      // The health views carry explicit schemas, so drf-spectacular has nothing to guess.
      const views = await readFile(path.join(project, "core/http/health.py"), "utf8");
      for (const operation of ["healthLive", "healthReady", "healthStartup"]) expect(views).toContain(`operation_id="${operation}"`);
    },
  );

  it.each(["go-gin", "python-django"] as const)("a Flow frontend gets a typed client from the %s schema", async (stack) => {
    const project = await generate(proConfig(stack, [...proCapabilities], "aws"));
    const result = await generateClient({ input: "openapi/openapi.yaml", outDir: "frontend/src/api", cwd: project });
    expect(result.operations).toEqual(expect.arrayContaining(["healthLive", "healthReady", "healthStartup"]));
    expect(result.operations.length).toBe((await describedOperations(project)).length);
    expect(typeCheck(path.join(project, "frontend/src/api/index.ts"))).toEqual([]);
    // Both documents tell a Flow frontend how to get the client, from the folder holding both projects.
    expect(await readFile(path.join(project, "README.md"), "utf8"))
      .toContain("npx praxiflow client service/openapi/openapi.yaml --out frontend/src/api");
    const agents = await readFile(path.join(project, "AGENTS.md"), "utf8");
    if (stack === "go-gin") {
      expect(agents).toContain("## API contract");
      expect(agents).toContain("npx praxiflow@9.9.9 client service/openapi/openapi.yaml --out frontend/src/api");
      expect(agents).toContain("TestOpenAPIDescribesEveryRoute");
    } else {
      // Django's AGENTS.md is written from praxis.architecture.json, which names the contract check.
      expect(agents).toContain("openapi/openapi.yaml");
      expect(agents).toContain("pdm run schema-check");
    }
  });
});
