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

interface Backend {
  database: "postgres" | "mongo" | "none";
  auth: "self-hosted" | "clerk" | "supabase" | "none";
  cache: "redis" | "memcached" | "none";
}

const backends: Array<[string, Backend]> = [
  ["no modules", { database: "none", auth: "none", cache: "none" }],
  ["postgres, self-hosted auth, redis", { database: "postgres", auth: "self-hosted", cache: "redis" }],
  ["mongo, self-hosted auth, memcached", { database: "mongo", auth: "self-hosted", cache: "memcached" }],
  ["postgres, clerk", { database: "postgres", auth: "clerk", cache: "none" }],
  ["supabase, redis", { database: "none", auth: "supabase", cache: "redis" }],
  ["mongo, clerk, memcached", { database: "mongo", auth: "clerk", cache: "memcached" }],
];

type Variant = [label: string, language: "typescript" | "javascript", type: "backend" | "fullstack", backend: Backend];
const variants: Variant[] = (["typescript", "javascript"] as const).flatMap((language) =>
  (["backend", "fullstack"] as const).flatMap((type) =>
    backends.map(([label, backend]): Variant => [`${language} ${type}: ${label}`, language, type, backend])));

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
 * Every route the generated Express server registers, read from its sources: `app.get("/p", ...)`
 * calls in src/server, and for each `app.use("/prefix", someRouter)` the `someRouter.post("/p", ...)`
 * calls in the file that creates that router. Express's `:param` is written as OpenAPI's `{param}`.
 */
async function expressRoutes(service: string): Promise<string[]> {
  const sources = new Map<string, string>();
  const walk = async (directory: string): Promise<void> => {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) await walk(file);
      else if (/\.(ts|js)$/.test(entry.name)) sources.set(path.relative(service, file).split(path.sep).join("/"), await readFile(file, "utf8"));
    }
  };
  await walk(path.join(service, "src"));
  const server = sources.get("src/server.ts") ?? sources.get("src/server.js");
  expect(server).toBeDefined();

  const verbs = "get|post|put|patch|delete|head|options";
  const calls = (source: string, receiver: string) =>
    [...source.matchAll(new RegExp(`\\b${receiver}\\.(${verbs})\\(\\s*"([^"]*)"`, "g"))].map(([, method, route]) => [method, route] as const);
  const openApiPath = (route: string) => route.replace(/[:*](\w+)/g, "{$1}");

  const routes = calls(server!, "app").map(([method, route]) => `${method.toUpperCase()} ${openApiPath(route)}`);
  for (const [, prefix, name] of server!.matchAll(/\bapp\.use\(\s*"([^"]+)"\s*,\s*(\w+)\s*\)/g)) {
    const definitions = [...sources.values()].filter((source) => new RegExp(`\\b(const|let|var)\\s+${name}\\s*=\\s*(express\\.)?Router\\(`).test(source));
    expect(definitions, `the file that creates ${name}`).toHaveLength(1);
    routes.push(...calls(definitions[0], name).map(([method, route]) => `${method.toUpperCase()} ${openApiPath(prefix + route)}`));
  }
  // Only these forms register routes in the generated code; anything else would escape the check.
  expect(server).not.toMatch(new RegExp(`\\bapp\\.(all|route)\\(`));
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
    expect(routes).toContain("GET /health");
    expect(describedOperations(document)).toEqual(routes);
    if (backend.auth === "self-hosted") expect(routes).toEqual(expect.arrayContaining(["POST /api/auth/register", "POST /api/auth/login", "GET /api/me"]));
    if (backend.auth === "clerk" || backend.auth === "supabase") expect(routes).toContain("GET /api/protected");
    if (backend.cache !== "none") expect(routes).toContain("GET /api/cache");

    // The generated project checks the same thing at run time, from the Express router itself.
    const extension = language === "typescript" ? "ts" : "js";
    const test = await readFile(path.join(service, `test/openapi.test.${extension}`), "utf8");
    expect(test).toContain('process.env.START_SERVER = "false"');
    expect(test).toContain(".router.stack");
    const manifest = JSON.parse(await readFile(path.join(service, "package.json"), "utf8"));
    expect(manifest.devDependencies.yaml).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it("the validator is not vacuous: it rejects a response without a description and a server without a url", async () => {
    const { service } = await backendOf("backend", { database: "none", auth: "none", cache: "redis" });
    const document = parseDocument(await readFile(path.join(service, SCHEMA), "utf8"), SCHEMA) as JsonObject;
    expect(validateOpenApi(document)).toBe(true);
    const broken = structuredClone(document) as { paths: { "/health": { get: { responses: { "200": JsonObject } } } } };
    delete broken.paths["/health"].get.responses["200"].description;
    expect(validateOpenApi(broken)).toBe(false);
    const badServer = { ...document, servers: [{ description: "no url" }] };
    expect(validateOpenApi(badServer)).toBe(false);
  });

  it.each(backends)("praxiflow client writes a typed client that compiles: %s", async (_label, backend) => {
    const { service } = await backendOf("backend", backend);
    const document = parseDocument(await readFile(path.join(service, SCHEMA), "utf8"), SCHEMA) as JsonObject;
    const result = await generateClient({ input: SCHEMA, outDir: "client", cwd: service });
    expect(result.operations).toContain("health");
    expect(result.operations).toHaveLength(describedOperations(document).length);
    expect(result.baseUrl).toBe("http://localhost:4000");
    expect(typeCheck(path.join(service, "client/index.ts"))).toEqual([]);
  });

  it("praxiflow client runs in a full-stack workspace, as its README and AGENTS.md say", async () => {
    const project = await generate(config("typescript", "fullstack", { database: "postgres", auth: "self-hosted", cache: "redis" }, "vite"));
    const command = "client backend/openapi/openapi.yaml --out frontend/src/api";
    expect(await readFile(path.join(project, "README.md"), "utf8")).toContain(`npx praxiflow ${command}`);
    const agents = await readFile(path.join(project, "AGENTS.md"), "utf8");
    expect(agents).toContain("## API contract");
    expect(agents).toContain(`npx praxiflow@${VERSION} ${command}`);
    expect(agents).toContain("`backend/test/openapi.test.ts`");

    const output: string[] = [];
    const io = { write: (text: string) => output.push(text), cwd: project, praxisVersion: VERSION };
    expect(await runLifecycleCommand("client", command.split(" ").slice(1), io)).toBe(0);
    expect(output.join("\n")).toContain('createClient({ baseUrl: "http://localhost:4000" })');
    expect(typeCheck(path.join(project, "frontend/src/api/index.ts"))).toEqual([]);
  });

  it("names a client folder beside the Next.js API helper", async () => {
    const project = await generate(config("typescript", "fullstack", { database: "none", auth: "clerk", cache: "none" }));
    const command = "client backend/openapi/openapi.yaml --out frontend/lib/api-client";
    expect(await readFile(path.join(project, "README.md"), "utf8")).toContain(`npx praxiflow ${command}`);
    expect(await readFile(path.join(project, "AGENTS.md"), "utf8")).toContain(`npx praxiflow@${VERSION} ${command}`);
    const backend = await readFile(path.join(project, "backend/README.md"), "utf8");
    expect(backend).toContain("## API contract");
    expect(backend).toContain("npx praxiflow client openapi/openapi.yaml --out <dir>");
  });

  it("a standalone backend's AGENTS.md gives the command from the folder that holds both projects", async () => {
    const { project } = await backendOf("backend", { database: "none", auth: "none", cache: "none" }, "javascript");
    const agents = await readFile(path.join(project, "AGENTS.md"), "utf8");
    expect(agents).toContain(`npx praxiflow@${VERSION} client app/openapi/openapi.yaml --out frontend/src/api`);
    expect(agents).toContain("`test/openapi.test.js`");
  });
});

describe("praxiflow client from the built CLI", { timeout: 180_000 }, () => {
  let cli: BuiltCli;
  beforeAll(() => {
    cli = buildCli();
  }, 180_000);
  afterAll(() => cli?.cleanup());

  it("succeeds on a generated Flow project", async () => {
    const project = await generate(config("javascript", "backend", { database: "postgres", auth: "supabase", cache: "memcached" }));
    const output = execFileSync(process.execPath, [cli.entry, "client", SCHEMA, "--out", "client"], { cwd: project, encoding: "utf8" });
    expect(output).toMatch(/Wrote .*client[/\\]index\.ts: 3 operations/);
    expect(existsSync(path.join(project, "client/index.ts"))).toBe(true);
    expect(typeCheck(path.join(project, "client/index.ts"))).toEqual([]);
  });
});
