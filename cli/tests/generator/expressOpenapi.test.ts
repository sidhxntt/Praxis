import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import Ajv2020 from "ajv/dist/2020";
import ts from "typescript";
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { validateConfig } from "../../src/config/schema";
import { runLifecycleCommand } from "../../src/lifecycle/cli";
import { generateClient, parseDocument } from "../../src/lifecycle/client/openapi";
import { BuiltCli, buildCli } from "../helpers/builtCli";
import { cleanupScratch, generate, VERSION } from "../lifecycle/helpers";

afterEach(cleanupScratch);

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type JsonObject = { [key: string]: Json };

const METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"];
const SCHEMA = "openapi/openapi.yaml";

// The OpenAPI Initiative's JSON Schema for OpenAPI 3.1 documents (Apache-2.0, see NOTICE),
// from https://spec.openapis.org/oas/3.1/schema/2022-10-07, unchanged. Its only dynamic
// reference, "#meta", names the plain schema definition ($defs/schema); Ajv does not resolve
// it correctly under unevaluatedProperties, so it is read as the static reference it stands for.
const openApiSchema = (await readFile(path.join(__dirname, "fixtures/openapi-3.1.schema.json"), "utf8"))
  .replaceAll('"$dynamicRef": "#meta"', '"$ref": "#/$defs/schema"');
const validateOpenApi = new Ajv2020({ strict: false, validateFormats: false, allErrors: true }).compile(JSON.parse(openApiSchema));

// Every server backend has PostgreSQL in 2.0; MongoDB and Memcached are no longer offered (F2, F3).
interface Backend {
  database: "postgres";
  auth: "self-hosted" | "clerk" | "supabase" | "none";
  cache: "redis" | "none";
}

const backends: Array<[string, Backend]> = [
  ["postgres only", { database: "postgres", auth: "none", cache: "none" }],
  ["postgres, self-hosted auth, redis", { database: "postgres", auth: "self-hosted", cache: "redis" }],
  ["postgres, clerk", { database: "postgres", auth: "clerk", cache: "none" }],
  ["supabase, redis", { database: "postgres", auth: "supabase", cache: "redis" }],
];

// The language is the frontend's: the Express backend is TypeScript (F1), next to a JavaScript frontend too.
type Variant = [label: string, language: "typescript" | "javascript", type: "backend" | "fullstack", backend: Backend];
const variants: Variant[] = ([["typescript", "backend"], ["typescript", "fullstack"], ["javascript", "fullstack"]] as const).flatMap(([language, type]) =>
  backends.map(([label, backend]): Variant => [`${language} ${type}: ${label}`, language, type, backend]));

function config(language: Variant[1], type: Variant[2], backend: Backend, framework = language === "typescript" ? "next" : "vite") {
  return validateConfig({
    schemaVersion: 3,
    name: "app",
    projectType: type,
    language,
    ...(type === "fullstack" ? { frontend: { framework, styling: "tailwind-shadcn", ui: { mode: "starter" } } } : {}),
    backend: { framework: "express", ...backend },
    deployment: [],
    packageManager: "npm",
  });
}

/** The Express service's folder inside a generated project. */
async function backendOf(type: Variant[2], backend: Backend, language: Variant[1] = "typescript"): Promise<{ project: string; service: string }> {
  const project = await generate(config(language, type, backend));
  return { project, service: type === "fullstack" ? path.join(project, "backend") : project };
}

function isObject(value: Json | undefined): value is JsonObject {
  return !!value && typeof value === "object" && !Array.isArray(value);
}

/** Every "METHOD /path" the OpenAPI document describes. */
function describedOperations(document: JsonObject): string[] {
  const paths = isObject(document.paths) ? document.paths : {};
  return Object.entries(paths)
    .flatMap(([route, item]) => Object.keys(isObject(item) ? item : {})
      .filter((key) => METHODS.includes(key))
      .map((method) => `${method.toUpperCase()} ${route}`))
    .sort();
}

/**
 * Every route the generated Express API registers, read from its sources: the three
 * probes in src/http/health.ts (HEALTH_PATHS), and each module router's
 * `router.<verb>("/p", ...)` calls in src/modules/<feature>/routes.ts, for the modules
 * src/http/router.ts mounts under /api/v1. Express's `:param` is OpenAPI's `{param}`.
 * The generated project checks the same thing at run time from the router itself
 * (test/contract/openapi.test.ts).
 */
async function expressRoutes(service: string): Promise<string[]> {
  const read = (file: string) => readFile(path.join(service, file), "utf8");
  const health = await read("src/http/health.ts");
  const routes = [...health.matchAll(/^\s+(live|ready|startup): "([^"]+)",$/gm)].map(([, , route]) => `GET ${route}`);
  expect(routes).toHaveLength(3);

  const router = await read("src/http/router.ts");
  const verbs = "get|post|put|patch|delete|head|options";
  for (const [, feature] of router.matchAll(/^import \{ \w+ \} from "\.\.\/modules\/([a-z][a-z0-9_]*)\/index\.js";$/gm)) {
    const source = await read(`src/modules/${feature}/routes.ts`);
    for (const [, method, route] of source.matchAll(new RegExp(`\\brouter\\.(${verbs})\\(\\s*"([^"]*)"`, "g"))) {
      routes.push(`${method.toUpperCase()} /api/v1${route.replace(/[:*](\w+)/g, "{$1}")}`);
    }
    // Only these forms register routes in the generated modules; anything else would escape the check.
    expect(source).not.toMatch(/\brouter\.(all|route)\(/);
  }
  return routes.sort();
}

/** Every local $ref in the document, with whether it resolves. */
function unresolvedReferences(document: JsonObject): string[] {
  const missing: string[] = [];
  const visit = (value: Json): void => {
    if (Array.isArray(value)) value.forEach(visit);
    else if (isObject(value)) {
      if (typeof value.$ref === "string") {
        let target: Json | undefined = document;
        for (const part of value.$ref.replace(/^#\//, "").split("/")) target = isObject(target) ? target[part] : undefined;
        if (!value.$ref.startsWith("#/") || target === undefined) missing.push(value.$ref);
      }
      Object.values(value).forEach(visit);
    }
  };
  visit(document);
  return missing;
}

function operations(document: JsonObject): JsonObject[] {
  const paths = isObject(document.paths) ? document.paths : {};
  return Object.values(paths).flatMap((item) => METHODS.map((method) => (isObject(item) ? item[method] : undefined)).filter(isObject));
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

describe("Express OpenAPI contract", { timeout: 120_000 }, () => {
  it.each(variants)("openapi.yaml validates and describes every route the server registers: %s", async (_label, language, type, backend) => {
    const { service } = await backendOf(type, backend, language);
    const source = await readFile(path.join(service, SCHEMA), "utf8");
    expect(source).not.toMatch(/\{\{[^}]+\}\}/);
    // The anchors stay, so `praxiflow add` can patch a module's routes in later.
    for (const anchor of ["openapi-paths", "openapi-schemas", "openapi-components"]) {
      expect(source.match(new RegExp(`# @praxis:${anchor}$`, "gm"))).toHaveLength(1);
    }

    const document = parseDocument(source, SCHEMA) as JsonObject;
    expect(document.openapi).toBe("3.1.0");
    expect(validateOpenApi(document), JSON.stringify(validateOpenApi.errors, null, 2)).toBe(true);
    expect(unresolvedReferences(document)).toEqual([]);
    const ids = operations(document).map((operation) => operation.operationId);
    expect(ids.every((id) => typeof id === "string")).toBe(true);
    expect(new Set(ids).size).toBe(ids.length);
    const schemes = isObject(document.components) && isObject(document.components.securitySchemes)
      ? Object.keys(document.components.securitySchemes)
      : [];
    for (const operation of operations(document)) {
      for (const requirement of Array.isArray(operation.security) ? operation.security : []) {
        for (const name of Object.keys(isObject(requirement) ? requirement : {})) expect(schemes).toContain(name);
      }
    }

    const routes = await expressRoutes(service);
    expect(routes).toContain("GET /api/v1/health/live");
    expect(describedOperations(document)).toEqual(routes);
    for (const route of routes) expect(route).toMatch(/^[A-Z]+ \/api\/v1\//);
    if (backend.auth === "self-hosted") expect(routes).toEqual(expect.arrayContaining(["POST /api/v1/auth/register", "POST /api/v1/auth/login", "GET /api/v1/me"]));
    if (backend.auth === "clerk" || backend.auth === "supabase") expect(routes).toContain("GET /api/v1/me");
    if (backend.auth === "none") expect(routes).not.toContain("GET /api/v1/me");

    // The generated project checks the same thing at run time, from the Express router itself.
    const test = await readFile(path.join(service, "test/contract/openapi.test.ts"), "utf8");
    expect(test).toContain(".router.stack");
    expect(test).toContain('await import("../support/app.js")');
    const manifest = JSON.parse(await readFile(path.join(service, "package.json"), "utf8"));
    expect(manifest.devDependencies.yaml).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("the validator is not vacuous: it rejects a response without a description and a server without a url", async () => {
    const { service } = await backendOf("backend", { database: "postgres", auth: "none", cache: "redis" });
    const document = parseDocument(await readFile(path.join(service, SCHEMA), "utf8"), SCHEMA) as JsonObject;
    expect(validateOpenApi(document)).toBe(true);
    const broken = structuredClone(document) as { paths: { "/api/v1/health/live": { get: { responses: { "200": JsonObject } } } } };
    delete broken.paths["/api/v1/health/live"].get.responses["200"].description;
    expect(validateOpenApi(broken)).toBe(false);
    const badServer = { ...document, servers: [{ description: "no url" }] };
    expect(validateOpenApi(badServer)).toBe(false);
  });

  it.each(backends)("praxiflow client writes a typed client that compiles: %s", async (_label, backend) => {
    const { service } = await backendOf("backend", backend);
    const document = parseDocument(await readFile(path.join(service, SCHEMA), "utf8"), SCHEMA) as JsonObject;
    const result = await generateClient({ input: SCHEMA, outDir: "client", cwd: service });
    expect(result.operations).toContain("getLiveness");
    expect(result.operations).toHaveLength(describedOperations(document).length);
    expect(result.baseUrl).toBe("http://localhost:4000");
    expect(typeCheck(path.join(service, "client/index.ts"))).toEqual([]);
  });

  it.each([
    ["vite", "frontend/src/api"],
    ["next", "frontend/lib/api-client"],
  ] as const)("a full-stack %s workspace runs praxiflow client through its api:client script", async (framework, out) => {
    const project = await generate(config("typescript", "fullstack", { database: "postgres", auth: "self-hosted", cache: "redis" }, framework));
    const root = JSON.parse(await readFile(path.join(project, "package.json"), "utf8"));
    const command = `client backend/openapi/openapi.yaml --out ${out}`;
    expect(root.scripts["api:client"]).toBe(`npx --yes praxiflow@${VERSION} ${command}`);
    expect(root.scripts.verify).toBe(`npx --yes praxiflow@${VERSION} verify`);
    expect(await readFile(path.join(project, "README.md"), "utf8")).toContain("npm run api:client");
    const backend = await readFile(path.join(project, "backend/README.md"), "utf8");
    expect(backend).toContain("## API contract");
    expect(backend).toContain("npx praxiflow client openapi/openapi.yaml --out <dir>");

    const output: string[] = [];
    const io = { write: (text: string) => output.push(text), cwd: project, praxisVersion: VERSION };
    expect(await runLifecycleCommand("client", command.split(" ").slice(1), io)).toBe(0);
    expect(output.join("\n")).toContain('createClient({ baseUrl: "http://localhost:4000" })');
    expect(typeCheck(path.join(project, out, "index.ts"))).toEqual([]);
  });
});

describe("praxiflow client from the built CLI", { timeout: 180_000 }, () => {
  let cli: BuiltCli;
  beforeAll(() => {
    cli = buildCli();
  }, 180_000);
  afterAll(() => cli?.cleanup());

  it("succeeds on a generated Flow project", async () => {
    const project = await generate(config("typescript", "backend", { database: "postgres", auth: "supabase", cache: "redis" }));
    const output = execFileSync(process.execPath, [cli.entry, "client", SCHEMA, "--out", "client"], { cwd: project, encoding: "utf8" });
    expect(output).toMatch(/Wrote .*client[/\\]index\.ts: 4 operations/);
    expect(existsSync(path.join(project, "client/index.ts"))).toBe(true);
    expect(typeCheck(path.join(project, "client/index.ts"))).toEqual([]);
  });
});
