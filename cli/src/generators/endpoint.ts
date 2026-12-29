import { ChangeSet, hasAnchor, insertAtAnchor } from "./changes";
import { componentNames, insertOperation, operationIds, pathItems, pathShape, requireComponents } from "./express/openapi";
import { camelCase, checkFeatureName, kebabCase, pascalCase } from "./names";
import { loadGeneratorProject } from "./project";
import { DEFAULT_API_PREFIX } from "../foundation/types";
import { ginEndpoint } from "./gin";
import { alreadyExists, finish, GeneratorOptions, importPath, layerFolder, wireAt } from "./shared";
import { isSupabaseProject } from "./supabase/project";
import { GeneratorError, GeneratorResult } from "./types";
import { generateDjangoEndpoint, isDjango } from "./django";

export const ENDPOINT_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;
export type EndpointMethod = (typeof ENDPOINT_METHODS)[number];

/** A route as the generator understands it. */
export interface EndpointRoute {
  method: EndpointMethod;
  /** Segments under /api/v1: literals, and params as { param: name }. */
  segments: Array<string | { param: string }>;
}

/**
 * Parses "/orders/{id}/cancel", "/orders/:id/cancel" or
 * "/api/v1/orders/{id}/cancel" (the project's API prefix is optional).
 */
export function parseEndpoint(method: string, routePath: string, prefix: string = DEFAULT_API_PREFIX): EndpointRoute {
  const upper = method.toUpperCase();
  if (!(ENDPOINT_METHODS as readonly string[]).includes(upper)) {
    throw new GeneratorError("usage", `"${method}" is not an HTTP method the endpoint generator writes. Use one of ${ENDPOINT_METHODS.join(", ")}.`);
  }
  let trimmed = routePath.trim();
  if (!trimmed.startsWith("/")) trimmed = `/${trimmed}`;
  if (prefix && (trimmed === prefix || trimmed.startsWith(`${prefix}/`))) trimmed = trimmed.slice(prefix.length) || "/";
  if (trimmed.length > 1 && trimmed.endsWith("/")) {
    throw new GeneratorError("usage", `"${routePath}" ends with a slash; API paths never do (they match exactly). Use ${routePath.replace(/\/+$/, "")}.`);
  }
  const parts = trimmed.split("/").slice(1);
  if (parts.length === 0 || parts[0] === "") {
    throw new GeneratorError("usage", `"${routePath}" has no path under ${prefix || "/"}. Give one such as /orders/{id}/cancel.`);
  }
  const params = new Set<string>();
  const segments = parts.map((part): string | { param: string } => {
    const param = /^(?::([A-Za-z][A-Za-z0-9]*)|\{([A-Za-z][A-Za-z0-9]*)\})$/.exec(part);
    if (param) {
      const name = param[1] ?? param[2];
      if (params.has(name)) throw new GeneratorError("usage", `"${routePath}" uses the parameter ${name} twice.`);
      params.add(name);
      return { param: name };
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(part)) {
      throw new GeneratorError(
        "usage",
        `"${part}" in "${routePath}" is not a valid path segment: use lowercase letters, digits and single hyphens (orders, order-items), or a parameter as {id} or :id.`,
      );
    }
    return part;
  });
  return { method: upper as EndpointMethod, segments };
}

export function openapiPath(route: EndpointRoute): string {
  return `/api/v1/${route.segments.map((segment) => (typeof segment === "string" ? segment : `{${segment.param}}`)).join("/")}`;
}

function expressPath(route: EndpointRoute): string {
  return `/${route.segments.map((segment) => (typeof segment === "string" ? segment : `:${segment.param}`)).join("/")}`;
}

/** getOrdersByIdSummary for GET /orders/{id}/summary: unique per method and path shape. */
export function operationName(route: EndpointRoute): string {
  const words = route.segments.map((segment) => (typeof segment === "string" ? pascalCase(segment) : `By${pascalCase(segment.param)}`));
  return camelCase(`${route.method.toLowerCase()} ${words.join(" ")}`.replace(/([a-z0-9])([A-Z])/g, "$1 $2"));
}

const WITH_BODY = new Set<EndpointMethod>(["POST", "PUT", "PATCH"]);
/** Methods the Idempotency-Key middleware covers (src/http/middleware/idempotency.ts). */
const IDEMPOTENT = new Set<EndpointMethod>(["POST", "PATCH"]);

/**
 * `praxiflow add endpoint <module> <METHOD> <path>` on Express: a route in
 * the module's routes.ts, a service function, its request and response
 * schemas, the OpenAPI operation and a test, in a module the resource
 * generator wrote (it has the anchors the endpoint is wired in at).
 */
export async function generateEndpoint(module: string, method: string, routePath: string, options: GeneratorOptions = {}): Promise<GeneratorResult> {
  if (await isSupabaseProject(options.cwd ?? process.cwd())) {
    throw new GeneratorError(
      "not_available",
      "On Supabase an endpoint is an Edge Function: praxiflow add function <name> --auth user|webhook|hook|public|operator (patterns 1.9). Nothing was written.",
    );
  }
  const project = await loadGeneratorProject(options.cwd ?? process.cwd(), "endpoint");
  if (isDjango(project)) return generateDjangoEndpoint(project, module, method, routePath, options);
  const feature = checkFeatureName(module, "module");
  const route = parseEndpoint(method, routePath, project.apiPrefix);
  if (project.record.architecture === "server" && project.record.stack === "gin") return ginEndpoint(project, feature, route, options);
  if (!project.features.includes(feature)) {
    throw new GeneratorError(
      "usage",
      `There is no module ${feature} in ${project.path(project.modulesRoot)}${project.features.length ? ` (modules: ${project.features.join(", ")})` : ""}. Create it with: praxiflow add resource ${feature}`,
    );
  }
  const changes = new ChangeSet(project.root, project.served);
  const moduleDir = `${project.modulesRoot}/${feature}`;
  const file = (name: string) => project.path(`${moduleDir}/${name}`);
  const op = operationName(route);
  const Op = pascalCase(op);
  const params = route.segments.filter((segment): segment is { param: string } => typeof segment !== "string").map((segment) => segment.param);
  const body = WITH_BODY.has(route.method);
  const apiPath = openapiPath(route);
  const display = `${route.method} ${apiPath}`;
  // The text above is written for "/api/v1" and adapted as it is inserted; these are the project's own.
  const servedPath = project.served(apiPath);
  const servedRoute = `${route.method} ${servedPath}`;

  // The module must have the anchors the resource generator writes.
  const routesFile = file("routes.ts");
  const serviceFile = file("service.ts");
  const schemasFile = file("schemas.ts");
  const missing: string[] = [];
  for (const [path, anchors] of [[routesFile, ["imports", "endpoints"]], [serviceFile, ["imports", "service"]], [schemasFile, ["schemas"]]] as const) {
    const text = await changes.read(path);
    if (text === undefined) missing.push(`${path} (missing)`);
    else for (const anchor of anchors) if (!hasAnchor(text, anchor)) missing.push(`${path} (@praxis:${anchor})`);
  }
  if (missing.length) {
    throw new GeneratorError(
      "missing_anchor",
      `The endpoint generator wires into modules the resource generator wrote, and ${feature} lacks: ${missing.join(", ")}. Add the anchor comments where the generated code goes (see any module from praxiflow add resource), or write the route by hand. Nothing was written.`,
    );
  }

  // The OpenAPI document: the route must be new.
  const openapiFile = project.path(project.openapi);
  const document = await changes.require(openapiFile, "the endpoint generator adds its operation there");
  requireComponents(document, openapiFile, ["parameters/IdempotencyKey", "responses/BadRequest", "responses/Conflict", "responses/ValidationFailed", "responses/RateLimited", "responses/InternalError"]);
  const items = pathItems(document);
  const same = items.find((item) => pathShape(item.path) === pathShape(servedPath));
  if (same && same.path !== servedPath) {
    throw new GeneratorError(
      "conflict",
      `${openapiFile} has ${same.path}, which Express matches like ${servedPath}. Use the same parameter names (${same.path}). Nothing was written.`,
    );
  }
  if (same?.methods.includes(route.method.toLowerCase())) {
    throw alreadyExists(`${servedRoute} in ${openapiFile}`, "Edit the existing route, or choose another method or path.");
  }
  if (operationIds(document).has(op)) throw alreadyExists(`operationId ${op} in ${openapiFile}`, "Choose another path.");
  const components = componentNames(document);
  for (const schema of [`${Op}Request`, `${Op}Response`]) {
    if (components.has(`schemas/${schema}`)) throw alreadyExists(`components/schemas/${schema} in ${openapiFile}`, "Choose another path.");
  }
  const operation = renderOperation(route, op, Op, feature, params, body, !same?.pathParameters).map(project.served);
  let openapi = same
    ? insertOperation(document, same, operation.map((line) => `    ${line}`))
    : insertAtAnchor(document, "openapi-paths", [`  ${servedPath}:`, ...operation.map((line) => `    ${line}`)].join("\n"), openapiFile);
  openapi = insertAtAnchor(openapi, "openapi-schemas", renderSchemaComponents(Op, body).map((line) => `    ${line}`).join("\n"), openapiFile);
  await changes.update(openapiFile, openapi);

  // schemas.ts, service.ts, routes.ts and a test.
  const schemas = await changes.read(schemasFile);
  if (schemas && new RegExp(`\\b(${op}Params|${op}Body|${Op}Input|${Op}Result)\\b`).test(schemas)) {
    throw alreadyExists(`${op} in ${schemasFile}`, "Choose another path.");
  }
  // A generated module has zod already; one that was adopted may check its bodies another way.
  if (schemas && (params.length || body) && !/import[^;]*\bz\b[^;]*from\s+["']zod["']/.test(schemas)) {
    await changes.update(schemasFile, `import { z } from "zod";\n${schemas}`);
  }
  const schemaLines = [`/** ${display}: what the endpoint accepts and returns. */`];
  if (params.length) schemaLines.push(`export const ${op}Params = z.object({ ${params.map((param) => `${param}: z.string().min(1).max(200)`).join(", ")} });`);
  if (body) schemaLines.push(`export const ${op}Body = z.strictObject({});`);
  if (params.length || body) {
    schemaLines.push(`export interface ${Op}Input {`);
    if (params.length) schemaLines.push(`  params: z.output<typeof ${op}Params>;`);
    if (body) schemaLines.push(`  body: z.output<typeof ${op}Body>;`);
    schemaLines.push("}");
  }
  schemaLines.push(`export interface ${Op}Result {`, "  ok: true;", "}", "");
  await wireAt(changes, schemasFile, "schemas", schemaLines, "the endpoint's schemas go there");

  const types = [...(params.length || body ? [`${Op}Input`] : []), `${Op}Result`];
  await wireAt(changes, serviceFile, "imports", [`import type { ${types.join(", ")} } from "./schemas.js";`], "the service function's types are imported there");
  const input = params.length || body;
  await wireAt(changes, serviceFile, "service", [
    `/** ${display}. Replace the body with the endpoint's logic. */`,
    `async ${op}(${input ? `input: ${Op}Input` : ""}): Promise<${Op}Result> {`,
    ...(input ? ["  void input;"] : []),
    "  return { ok: true };",
    "},",
    "",
  ], "the service function goes there");

  const routes = (await changes.read(routesFile))!;
  const parsers = [...(params.length ? [`${op}Params`] : []), ...(body ? [`${op}Body`] : [])];
  const imports: string[] = [];
  if (parsers.length) imports.push(`import { ${parsers.join(", ")} } from "./schemas.js";`);
  const httpDir = layerFolder(project, "http", "src/http");
  if (parsers.length && !/\bparse\b[^;]*from\s+"[^"]*\/validation\.js"/.test(routes)) {
    imports.push(`import { parse } from "${importPath(`${moduleDir}/routes.ts`, `${httpDir}/validation.js`)}";`);
  }
  if (imports.length) await wireAt(changes, routesFile, "imports", imports, "the route's imports go there");
  const handler = parsers.length ? "async (request, response) =>" : "async (_request, response) =>";
  const argument = input
    ? [
      `response.json(await service.${op}({`,
      ...(params.length ? [`  params: parse(${op}Params, request.params),`] : []),
      ...(body ? [`  body: parse(${op}Body, request.body),`] : []),
      "}));",
    ]
    : [`response.json(await service.${op}());`];
  await wireAt(changes, routesFile, "endpoints", [
    `router.${route.method.toLowerCase()}("${expressPath(route)}", ${handler} {`,
    ...argument.map((line) => `  ${line}`),
    "});",
    "",
  ], "the route goes there");

  const testFile = file(`${kebabCase(op)}.test.ts`);
  await changes.create(testFile, renderEndpointTest(moduleDir, route, display, body));

  return finish("endpoint", project, changes, options, {
    module: feature,
    summary: { routes: [servedRoute] },
    notes: [],
    nextSteps: [
      `Write the endpoint's logic in ${serviceFile} (${op}), its request and response in ${schemasFile} and ${openapiFile}, and its test in ${testFile}.`,
      `Check the project: ${project.record.commands.verify}`,
    ],
  });
}

export function renderOperation(route: EndpointRoute, op: string, Op: string, feature: string, params: string[], body: boolean, withPathParameters: boolean): string[] {
  const method = route.method.toLowerCase();
  const lines = [`${method}:`, `  operationId: ${op}`, `  summary: ${route.method} ${openapiPath(route)}`, `  tags: [${feature}]`];
  const parameters: string[] = [];
  if (withPathParameters) {
    for (const param of params) {
      parameters.push(`  - name: ${param}`, "    in: path", "    required: true", "    schema:", "      type: string", "      minLength: 1", "      maxLength: 200");
    }
  }
  if (IDEMPOTENT.has(route.method)) parameters.push('  - $ref: "#/components/parameters/IdempotencyKey"');
  if (parameters.length) lines.push("  parameters:", ...parameters.map((line) => `  ${line}`));
  if (body) {
    lines.push("  requestBody:", "    required: true", "    content:", "      application/json:", "        schema:", `          $ref: "#/components/schemas/${Op}Request"`);
  }
  lines.push("  responses:");
  lines.push('    "200":', "      description: The endpoint's result.", "      content:", "        application/json:", "          schema:", `            $ref: "#/components/schemas/${Op}Response"`);
  const shared = (status: string, name: string) => lines.push(`    "${status}":`, `      $ref: "#/components/responses/${name}"`);
  if (body) shared("400", "BadRequest");
  if (IDEMPOTENT.has(route.method)) shared("409", "Conflict");
  if (body || params.length) shared("422", "ValidationFailed");
  shared("429", "RateLimited");
  shared("500", "InternalError");
  return lines;
}

export function renderSchemaComponents(Op: string, body: boolean): string[] {
  const lines: string[] = [];
  if (body) lines.push(`${Op}Request:`, "  type: object", "  additionalProperties: false", "  properties: {}");
  lines.push(`${Op}Response:`, "  type: object", "  additionalProperties: false", "  required: [ok]", "  properties:", "    ok:", "      type: boolean", "      const: true");
  return lines;
}

function renderEndpointTest(moduleDir: string, route: EndpointRoute, display: string, body: boolean): string {
  const support = importPath(`${moduleDir}/index.ts`, "test/support/app.js");
  const url = `/api/v1/${route.segments.map((segment) => (typeof segment === "string" ? segment : `sample-${kebabCase(segment.param)}`)).join("/")}`;
  const init = body ? `{ method: "${route.method}", headers: { "Content-Type": "application/json" }, body: "{}" }` : `{ method: "${route.method}" }`;
  const out = [
    'import { describe, expect, it } from "vitest";',
    `import { buildApp, ${body ? "readError, " : ""}withServer } from "${support}";`,
    "",
    `describe("${display}", () => {`,
    '  it("answers 200 with the result", async () => {',
    "    await withServer(buildApp().app, async (base) => {",
    `      const response = await fetch(\`\${base}${url}\`, ${init});`,
    "      expect(response.status).toBe(200);",
    "      expect(await response.json()).toEqual({ ok: true });",
    "    });",
    "  });",
  ];
  if (body) {
    out.push(
      "",
      '  it("refuses fields the endpoint does not take", async () => {',
      "    await withServer(buildApp().app, async (base) => {",
      `      const response = await fetch(\`\${base}${url}\`, { method: "${route.method}", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ unexpected: true }) });`,
      "      expect(response.status).toBe(422);",
      '      expect((await readError(response)).code).toBe("validation_failed");',
      "    });",
      "  });",
    );
  }
  out.push("});", "");
  return out.join("\n");
}
