import { ChangeSet, hasAnchor, insertAtAnchor } from "../changes";
import { FieldSpec, parseFields } from "../fields";
import { camelCase, checkFeatureName, checkJobName, checkMigrationName, kebabCase, pascalCase, resourceNames, snakeCase } from "../names";
import { GeneratorProject } from "../project";
import { recordFeature } from "../record";
import { alreadyExists, finish, GeneratorOptions } from "../shared";
import { GeneratorError, GeneratorKind, GeneratorResult, GeneratorSummary } from "../types";
import { expectedConvexGenerated } from "./codegen";
import { ConvexResource, RefFixture, renderHandler, renderInternal, renderMutations, renderQueries, renderSchemaTable, renderTest } from "./resourceFiles";
import { appendBlock, declares, ensureDefaultImport, ensureNamedImport, hasOwn } from "./source";

/*
 * The feature generators on Convex (patterns 3.9):
 *
 *   add resource <name> [--fields …]     the table and its indexes in schema.ts,
 *                                        <name>/{queries,mutations,internal,handler}.ts and
 *                                        handler.test.ts (owner CRUD, stranger and
 *                                        unauthenticated refused)
 *   add function <feature> <name> --auth user|webhook|public|operator [--kind …]
 *   add internal <feature> <name>        an internal mutation and a test that clients cannot reach it
 *   add migration <name>                 a convex/CHANGES.md entry and a migration function stub
 *   add job <feature> <name> [--schedule] an internal function, and its crons.ts entry
 *
 * Every one also rewrites convex/_generated/api.d.ts (and the Env type, when it
 * declares a variable) the way `npx convex codegen` would, so the project type
 * checks and its tests run straight after, without a deployment.
 */

export const CONVEX_AUTH_MODES = ["user", "webhook", "public", "operator"] as const;
export type ConvexAuthMode = (typeof CONVEX_AUTH_MODES)[number];
export const CONVEX_FUNCTION_KINDS = ["query", "mutation", "action", "http"] as const;
export type ConvexFunctionKind = (typeof CONVEX_FUNCTION_KINDS)[number];

const CONVEX = "convex";

async function finishConvex(
  generator: GeneratorKind,
  project: GeneratorProject,
  changes: ChangeSet,
  options: GeneratorOptions,
  details: { module: string | null; summary: Partial<GeneratorSummary>; notes: string[]; nextSteps: string[] },
): Promise<GeneratorResult> {
  const generated = await expectedConvexGenerated(project.root, changes.pending());
  for (const [file, contents] of Object.entries(generated)) {
    if ((await changes.read(file)) !== contents) await changes.update(file, contents);
  }
  return finish(generator, project, changes, options, details);
}

function verifyStep(project: GeneratorProject): string {
  return `Check the project: ${project.record.commands.verify}`;
}

async function requireFeature(project: GeneratorProject, feature: string, changes: ChangeSet): Promise<string> {
  const handler = `${CONVEX}/${feature}/handler.ts`;
  if (!project.features.includes(feature) || (await changes.read(handler)) === undefined) {
    const list = project.features.filter((name) => !["_generated", "_shared"].includes(name));
    throw new GeneratorError(
      "usage",
      `There is no feature ${feature} with a handler.ts in convex/${list.length ? ` (features: ${list.join(", ")})` : ""}. Create it with: praxiflow add resource ${feature}`,
    );
  }
  return handler;
}

/** "title:string" when no fields are given, so the resource has something to validate. */
const DEFAULT_FIELDS = "title:string";

// ---------------------------------------------------------------------------
// add resource
// ---------------------------------------------------------------------------

export async function generateConvexResource(
  project: GeneratorProject,
  name: string,
  options: GeneratorOptions & { fields?: string },
): Promise<GeneratorResult> {
  const feature = checkFeatureName(name);
  if (["_generated", "_shared", "migrations"].includes(feature)) {
    throw new GeneratorError("usage", `"${feature}" is reserved in convex/. Choose another resource name.`);
  }
  const names = resourceNames(feature);
  const notes: string[] = [];
  const given = options.fields === undefined || options.fields.trim() === "";
  const fields = parseFields(given ? DEFAULT_FIELDS : options.fields);
  if (given) notes.push(`No --fields given, so the ${names.label} has one field, ${DEFAULT_FIELDS}. Add fields in convex/schema.ts and convex/${feature}/handler.ts.`);
  for (const field of fields) {
    if (field.name === "ownerId" || field.name === "updatedAt") {
      throw new GeneratorError("usage", `Field "${field.name}" is added to every Convex resource already; leave it out of --fields.`);
    }
  }
  if (project.features.includes(feature)) {
    throw alreadyExists(`convex/${feature}/`, `A resource is generated once; add a function to it with: praxiflow add function ${feature} <name> --auth user`);
  }
  const changes = new ChangeSet(project.root);
  const schemaFile = `${CONVEX}/schema.ts`;
  const schema = await changes.require(schemaFile, "the resource generator adds its table there");
  const tables = tableNames(schema);
  if (tables.includes(feature)) throw alreadyExists(`The table ${feature} in ${schemaFile}`, "Choose another resource name.");
  const fixtures: Record<string, RefFixture> = {};
  for (const field of fields.filter((item) => item.type === "ref")) {
    if (!tables.includes(field.target!)) {
      throw new GeneratorError(
        "usage",
        `${field.name}:ref(${field.target}) points at ${field.target}, but ${schemaFile} has no table ${field.target}${tables.length ? ` (tables: ${tables.join(", ")})` : ""}. Create it first: praxiflow add resource ${field.target}`,
      );
    }
    if (field.optional) continue;
    fixtures[field.name] = refFixture(schema, field, schemaFile);
  }
  const resource: ConvexResource = { names, fields, fixtures };
  await changes.update(schemaFile, insertAtAnchor(schema, "tables", renderSchemaTable(resource), schemaFile));

  const dir = `${CONVEX}/${feature}`;
  await changes.create(`${dir}/handler.ts`, renderHandler(resource));
  await changes.create(`${dir}/queries.ts`, renderQueries(resource));
  await changes.create(`${dir}/mutations.ts`, renderMutations(resource));
  await changes.create(`${dir}/internal.ts`, renderInternal(resource));
  await changes.create(`${dir}/handler.test.ts`, renderTest(resource));

  await addRateLimitPolicy(changes, `${feature}.create`, { windowSeconds: 60, limit: 30 });
  await addChangesEntry(changes, `${feature}`, [
    `- **What:** the \`${feature}\` table (${["ownerId", ...fields.map((field) => field.name), "updatedAt"].join(", ")}) with the \`by_owner\` index${fields.some((field) => field.type === "ref") ? " and one index per reference" : ""}; \`convex/${feature}/\`.`,
    `- **Why:** written by \`praxiflow add resource ${feature}\`.`,
    "- **Breaking?** No: a new table.",
    `- **Rollback:** delete the table's documents, then remove \`${feature}\` from \`schema.ts\` and \`convex/${feature}/\`.`,
  ]);
  await recordFeature(changes, project, feature, notes);

  return finishConvex("resource", project, changes, options, {
    module: feature,
    summary: {
      model: feature,
      functions: [
        `${feature}/queries:list`,
        `${feature}/queries:get`,
        `${feature}/mutations:create`,
        `${feature}/mutations:update`,
        `${feature}/mutations:remove`,
        `${feature}/internal:listForOwner`,
      ],
    },
    notes,
    nextSteps: [
      `Write the business rules in convex/${feature}/handler.ts (the only file that uses ctx.db).`,
      "Push the schema to your dev deployment: npx convex dev (it also regenerates convex/_generated).",
      verifyStep(project),
    ],
  });
}

/** Table names in schema.ts: `<name>: defineTable(` at the top level of defineSchema. */
export function tableNames(schema: string): string[] {
  return [...schema.matchAll(/^\s{2}([A-Za-z_][A-Za-z0-9_]*)\s*:\s*defineTable\(/gm)].map((match) => match[1]);
}

/** The values a test needs to insert a row into a ref's target table. */
function refFixture(schema: string, field: FieldSpec, schemaFile: string): RefFixture {
  const table = field.target!;
  const start = new RegExp(`^\\s{2}${table}\\s*:\\s*defineTable\\(\\{`, "m").exec(schema);
  const refuse = (why: string) =>
    new GeneratorError(
      "usage",
      `${field.name}:ref(${table}): the generated test has to create a ${table} row, and ${why}. Make the reference optional (${field.name}:ref(${table})?) or write that test yourself after generating.`,
    );
  if (!start) throw refuse(`${schemaFile} does not declare it as defineTable({ ... })`);
  const end = schema.indexOf("})", start.index);
  const body = schema.slice(start.index + start[0].length, end);
  const values: Array<[string, string]> = [];
  let ownerField = false;
  for (const raw of body.split("\n")) {
    const line = raw.replace(/\/\/.*$/, "").trim();
    if (!line) continue;
    const match = /^([A-Za-z_][A-Za-z0-9_]*)\s*:\s*(.+?),?$/.exec(line);
    if (!match) throw refuse(`its field line "${line}" is not one Praxis can read`);
    const [, name, validator] = match;
    if (validator.startsWith("v.optional(")) continue;
    if (name === "ownerId") {
      ownerField = true;
      continue;
    }
    const value = fixtureValue(validator, name);
    if (value === undefined) throw refuse(`its required field ${name} is ${validator}`);
    values.push([name, value]);
  }
  return { table, values, ownerField };
}

function fixtureValue(validator: string, name: string): string | undefined {
  if (validator === "v.string()") return JSON.stringify("fixture");
  if (validator === "v.number()") return name === "updatedAt" ? "Date.now()" : "1";
  if (validator === "v.boolean()") return "false";
  const literal = /^v\.literal\(("[^"]*"|-?\d+(?:\.\d+)?|true|false)\)$/.exec(validator);
  if (literal) return literal[1];
  const union = /^v\.union\(\s*v\.literal\(("[^"]*")\)/.exec(validator);
  if (union) return union[1];
  return undefined;
}
async function addRateLimitPolicy(changes: ChangeSet, key: string, policy: { windowSeconds: number; limit: number }): Promise<void> {
  const file = `${CONVEX}/_shared/limits.json`;
  const text = await changes.require(file, "the rate-limit policy for the new function goes there");
  let parsed: { rateLimits?: Record<string, unknown> };
  try {
    parsed = JSON.parse(text) as { rateLimits?: Record<string, unknown> };
  } catch {
    throw new GeneratorError("usage", `${file} is not valid JSON; fix it, then run the generator again. Nothing was written.`);
  }
  if (parsed.rateLimits && key in parsed.rateLimits) return;
  const line = /^(\s*)"rateLimits"\s*:\s*\{\s*$/m.exec(text);
  if (!line) throw new GeneratorError("missing_anchor", `${file} has no "rateLimits": { line to add the ${key} policy to. Nothing was written.`);
  const indent = `${line[1]}  `;
  const insert = `${indent}${JSON.stringify(key)}: { "windowSeconds": ${policy.windowSeconds}, "limit": ${policy.limit} },`;
  const at = line.index + line[0].length;
  await changes.update(file, `${text.slice(0, at)}\n${insert}${text.slice(at)}`);
}

/** A new CHANGES.md entry above the newest one: "## NNNN — title". */
async function addChangesEntry(changes: ChangeSet, title: string, body: string[]): Promise<string> {
  const file = `${CONVEX}/CHANGES.md`;
  const text = await changes.require(file, "the data contract history goes there");
  const numbers = [...text.matchAll(/^## (\d{4}) /gm)].map((match) => Number(match[1]));
  const next = String((numbers.length ? Math.max(...numbers) : 0) + 1).padStart(4, "0");
  const heading = `## ${next} — ${title}`;
  const entry = `${heading}\n\n${body.join("\n")}\n\n`;
  const first = /^## \d{4} /m.exec(text);
  await changes.update(file, first ? `${text.slice(0, first.index)}${entry}${text.slice(first.index)}` : appendBlock(text, entry));
  return next;
}

// ---------------------------------------------------------------------------
// add function
// ---------------------------------------------------------------------------

export interface ConvexFunctionOptions extends GeneratorOptions {
  auth?: string;
  kind?: string;
}

export function checkConvexAuth(value: string | undefined): ConvexAuthMode {
  if (value === undefined) {
    throw new GeneratorError("usage", `praxiflow add function needs --auth ${CONVEX_AUTH_MODES.join("|")}: who may call the function (it becomes its @praxis:auth marker).`);
  }
  if (!(CONVEX_AUTH_MODES as readonly string[]).includes(value)) {
    throw new GeneratorError("usage", `--auth ${value} is not one of ${CONVEX_AUTH_MODES.join(", ")}.`);
  }
  return value as ConvexAuthMode;
}

function checkKind(auth: ConvexAuthMode, value: string | undefined): ConvexFunctionKind {
  const kind = (value ?? (auth === "user" ? "mutation" : "http")) as ConvexFunctionKind;
  if (!(CONVEX_FUNCTION_KINDS as readonly string[]).includes(kind)) {
    throw new GeneratorError("usage", `--kind ${value} is not one of ${CONVEX_FUNCTION_KINDS.join(", ")}.`);
  }
  if (auth === "user" && kind === "http") {
    throw new GeneratorError("usage", "--auth user functions are queries, mutations or actions the Convex client calls with the user's token; an HTTP route is for webhooks, operators or anonymous callers. Use --kind query, mutation or action.");
  }
  if (auth !== "user" && kind !== "http") {
    const why = {
      webhook: "a provider webhook arrives over HTTP and verifies its secret before anything else",
      public: "an anonymous caller is rate-limited per hashed IP, which only an HTTP route can see, and writes through one internal mutation",
      operator: "operator work runs as an internal function (praxiflow add internal, run with npx convex run) or an HTTP route that checks the operator secret",
    }[auth];
    throw new GeneratorError("usage", `--auth ${auth} functions are HTTP routes (--kind http): ${why}.`);
  }
  return kind;
}

export async function generateConvexFunction(
  project: GeneratorProject,
  featureName: string,
  functionName: string,
  options: ConvexFunctionOptions,
): Promise<GeneratorResult> {
  const feature = checkFeatureName(featureName, "feature");
  const fn = checkJobName(functionName).replace(/^./, (letter) => letter.toLowerCase());
  const auth = checkConvexAuth(options.auth);
  const kind = checkKind(auth, options.kind);
  const changes = new ChangeSet(project.root);
  const handlerFile = await requireFeature(project, feature, changes);
  const handler = (await changes.read(handlerFile))!;
  const handlerName = `${fn}${pascalCase(feature)}`;
  const notes: string[] = [];
  const nextSteps: string[] = [];
  const testFile = `${CONVEX}/${feature}/handler.test.ts`;
  const summary: Partial<GeneratorSummary> = {};
  if (declares(handler, handlerName)) throw alreadyExists(`${handlerName} in ${handlerFile}`, "Choose another function name.");

  if (kind === "http") {
    const route = auth === "webhook" ? `/webhooks/${kebabCase(feature)}/${kebabCase(fn)}` : `/${kebabCase(feature)}/${kebabCase(fn)}`;
    const httpFile = `${CONVEX}/http.ts`;
    const http = await changes.require(httpFile, "the function's HTTP route is registered there");
    if (http.includes(`path: ${JSON.stringify(route)}`)) throw alreadyExists(`The route POST ${route} in ${httpFile}`, "Choose another function name.");
    const secret = auth === "webhook" ? `${snakeCase(feature).toUpperCase()}_${snakeCase(fn).toUpperCase()}_WEBHOOK_SECRET` : auth === "operator" ? "OPERATOR_SECRET" : undefined;
    const policy = `${feature}.${fn}`;
    if (auth !== "operator") await addRateLimitPolicy(changes, policy, { windowSeconds: 60, limit: auth === "webhook" ? 120 : 30 });
    if (secret) await declareEnv(changes, secret, auth);
    // The logic: a handler function that takes the parsed body.
    await changes.update(handlerFile, appendBlock(ensureNamedImport(handler, "../_shared/errors", ["validationFailed"], handlerFile), [
      `/** ${auth === "webhook" ? "The webhook" : auth === "operator" ? "The operator route" : "The public route"}'s body, checked before anything else. Write the fields it accepts. */`,
      `export function parse${pascalCase(fn)}Body(value: unknown): { id: string } {`,
      "  const body = (value ?? {}) as Record<string, unknown>;",
      `  if (typeof body.id !== "string" || body.id === "") throw validationFailed({ id: ["Send an id."] });`,
      "  return { id: body.id };",
      "}",
      "",
      `/** What ${route} does with a valid body. Change state through an internal mutation (ctx.runMutation). */`,
      `export async function ${handlerName}(input: { id: string }${auth === "operator" ? ", dryRun: boolean" : ""}): Promise<{ received: true; id: string${auth === "operator" ? "; dryRun: boolean" : ""} }> {`,
      `  return { received: true, id: input.id${auth === "operator" ? ", dryRun" : ""} };`,
      "}",
    ].join("\n")));
    let next = ensureNamedImport(http, `./${feature}/handler`, [`parse${pascalCase(fn)}Body`, handlerName], httpFile);
    const imports: string[] = ["handleHttp", "json", "parseJson", "readJsonText"];
    next = ensureNamedImport(next, "./_shared/http", imports, httpFile);
    if (secret) next = ensureNamedImport(next, "./_shared/config", ["requireEnv"], httpFile);
    if (auth === "webhook") next = ensureNamedImport(next, "./_shared/auth", ["verifyWebhookSecret"], httpFile);
    if (auth === "operator") next = ensureNamedImport(next, "./_shared/auth", ["requireOperator"], httpFile);
    if (auth !== "operator") next = ensureNamedImport(next, "./_shared/rateLimit", ["enforceRateLimitFromAction"], httpFile);
    const marker = auth === "public" ? "// @praxis:auth public anonymous callers: rate-limited per hashed IP; writes go through one internal mutation" : `// @praxis:auth ${auth}`;
    const first = auth === "webhook"
      ? [`      await verifyWebhookSecret(request, requireEnv(${JSON.stringify(secret)}));`, "      const { ip } = await ctx.meta.getRequestMetadata();", `      await enforceRateLimitFromAction(ctx, ${JSON.stringify(policy)}, [ip ?? "unknown"]);`]
      : auth === "operator"
        ? [`      await requireOperator(request, requireEnv(${JSON.stringify(secret)}));`, "      // Dry run unless the caller asks for the real thing.", '      const dryRun = new URL(request.url).searchParams.get("apply") !== "true";']
        : ["      const { ip } = await ctx.meta.getRequestMetadata();", `      await enforceRateLimitFromAction(ctx, ${JSON.stringify(policy)}, [ip ?? "unknown"]);`];
    const block = [
      marker,
      "http.route({",
      `  path: ${JSON.stringify(route)},`,
      '  method: "POST",',
      "  handler: httpAction(async (ctx, request) =>",
      `    handleHttp(ctx, request, ${JSON.stringify(`http.${feature}.${fn}`)}, async (requestId) => {`,
      ...first,
      `      const input = parse${pascalCase(fn)}Body(parseJson(await readJsonText(request)));`,
      `      return json(await ${handlerName}(input${auth === "operator" ? ", dryRun" : ""}), { requestId });`,
      "    }),",
      "  ),",
      "});",
      "",
    ];
    next = insertAtAnchor(next, "routes", block.join("\n"), httpFile);
    await changes.update(httpFile, next);
    const tests = await changes.require(testFile, "the function's test goes there");
    await changes.update(testFile, appendBlock(testImports(tests, auth === "webhook" ? ["vi"] : []), httpTest(feature, fn, route, auth, secret)));
    summary.routes = [`POST ${route}`];
    summary.functions = [`http:POST ${route}`];
    if (secret) {
      notes.push(`${secret} is declared in convex/convex.config.ts as optional, so existing deployments keep deploying; until it is set, ${route} answers 500 config_missing and logs the name.`);
      nextSteps.push(`Set ${secret} on every deployment: npx convex env set ${secret} <value> (and document the value's source in .env.example).`);
    }
  } else {
    const file = `${CONVEX}/${feature}/${kind === "query" ? "queries" : kind === "mutation" ? "mutations" : "actions"}.ts`;
    const existing = await changes.read(file);
    if (existing && declares(existing, fn)) throw alreadyExists(`${fn} in ${file}`, "Choose another function name.");
    const register = kind;
    const header = {
      query: "// Transport: public reads. Each function declares args and returns\n// validators, carries its auth marker, resolves the caller first, then calls\n// handler.ts. No ctx.db here.",
      mutation: "// Transport: public writes. Same rules as queries.ts. Each runs inside\n// observe(), which writes one log line per outcome.",
      action: "// Transport: provider calls. An action never touches ctx.db: it changes\n// state only through internal mutations (internal.ts).",
    }[kind];
    let source = existing ?? `${header}\nimport { v } from "convex/values";\nimport { ${register} } from "../_generated/server";\nimport { requireUser } from "../_shared/auth";\n`;
    source = ensureNamedImport(source, "convex/values", ["v"], file);
    source = ensureNamedImport(source, "../_generated/server", [register], file);
    source = ensureNamedImport(source, "../_shared/auth", ["requireUser"], file);
    if (kind !== "query") source = ensureNamedImport(source, "../_shared/observability", ["observe"], file);
    source = ensureNamedImport(source, "./handler", [handlerName], file);
    const call = kind === "query"
      ? `    return await ${handlerName}(ctx, user, args);`
      : kind === "mutation"
        ? `    return await observe(ctx, ${JSON.stringify(`${feature}.${fn}`)}, () => ${handlerName}(ctx, user, args));`
        : `    return await observe(ctx, ${JSON.stringify(`${feature}.${fn}`)}, () => ${handlerName}({ fetch }, user, args));`;
    source = appendBlock(source, [
      "// @praxis:auth user",
      `export const ${fn} = ${register}({`,
      "  args: { label: v.string() },",
      "  returns: v.object({ label: v.string(), caller: v.string() }),",
      `  handler: async (ctx, args)${kind === "action" ? ": Promise<{ label: string; caller: string }>" : ""} => {`,
      "    const user = await requireUser(ctx);",
      call,
      "  },",
      "});",
    ].join("\n"));
    if (existing) await changes.update(file, source);
    else await changes.create(file, source);
    let nextHandler = ensureNamedImport(handler, "../_shared/auth", ["AuthUser"], handlerFile, true);
    if (kind !== "action") nextHandler = ensureNamedImport(nextHandler, "../_generated/server", [kind === "query" ? "QueryCtx" : "MutationCtx"], handlerFile, true);
    nextHandler = ensureNamedImport(nextHandler, "../_shared/errors", ["validationFailed"], handlerFile);
    const ctxParameter = kind === "query" ? "_ctx: QueryCtx" : kind === "mutation" ? "_ctx: MutationCtx" : "_deps: { fetch: typeof fetch }";
    await changes.update(handlerFile, appendBlock(nextHandler, [
      `/**`,
      ` * ${feature}/${kind === "query" ? "queries" : kind === "mutation" ? "mutations" : "actions"}:${fn}. Write its logic here${kind === "action" ? " (an action has no ctx.db: inject what it calls, as fetch here)" : ", the only place it may use ctx.db"};`,
      " * authorization for the caller's data belongs here too.",
      " */",
      `export async function ${handlerName}(`,
      `  ${ctxParameter},`,
      "  user: AuthUser,",
      "  input: { label: string },",
      "): Promise<{ label: string; caller: string }> {",
      "  const label = input.label.trim();",
      '  if (!label) throw validationFailed({ label: ["Enter a label."] });',
      "  return { label, caller: user.subject };",
      "}",
    ].join("\n")));
    const tests = await changes.require(testFile, "the function's test goes there");
    await changes.update(testFile, appendBlock(testImports(tests, []), userTest(feature, kind, fn)));
    summary.functions = [`${feature}/${kind === "query" ? "queries" : kind === "mutation" ? "mutations" : "actions"}:${fn}`];
  }
  return finishConvex("function", project, changes, options, {
    module: feature,
    summary,
    notes,
    nextSteps: [...nextSteps, `Write the logic in convex/${feature}/handler.ts (${handlerName}).`, verifyStep(project)],
  });
}

async function declareEnv(changes: ChangeSet, name: string, auth: ConvexAuthMode): Promise<void> {
  const file = `${CONVEX}/convex.config.ts`;
  const config = await changes.require(file, "the function's secret is declared there");
  if (new RegExp(`^\\s*${name}\\s*:`, "m").test(config)) return;
  const comment = auth === "webhook"
    ? `    // Shared secret the ${name.replace(/_WEBHOOK_SECRET$/, "").toLowerCase().replace(/_/g, " ")} webhook sends in X-Webhook-Secret.`
    : "    // Bearer token operator-only HTTP routes require (Authorization: Bearer <secret>).";
  await changes.update(file, insertAtAnchor(config, "env", `${comment}\n    ${name}: v.optional(v.string()),`, file));
  const example = ".env.example";
  const text = await changes.read(example);
  if (text !== undefined && !new RegExp(`^${name}=`, "m").test(text)) {
    const add = (block: string) => (hasAnchor(text, "env") ? insertAtAnchor(text, "env", `${block}\n`, example) : appendBlock(text, block));
    await changes.update(example, add([
      `# ── ${auth === "webhook" ? "Webhook secret" : "Operator secret"} (${name}) ──`,
      auth === "webhook"
        ? "# Shared secret the provider sends in the X-Webhook-Secret header. Different in\n# every deployment; give the same value to the provider. Mint one: openssl rand -hex 32"
        : "# Bearer token for operator-only HTTP routes. Different in every deployment.\n# Mint one: openssl rand -hex 32",
      `${name}=`,
    ].join("\n")));
  }
}

/** The imports a generated test uses. The tests of an adopted project may set convex-test up elsewhere, or have modules of their own. */
function testImports(tests: string, vitest: string[], api: "api" | "internal" | null = "api"): string {
  let next = ensureNamedImport(tests, "vitest", ["describe", "expect", "it", ...vitest], "handler.test.ts");
  if (api) next = ensureNamedImport(next, "../_generated/api", [api], "handler.test.ts");
  if (!hasOwn(next, "convexTest")) next = ensureNamedImport(next, "convex-test", ["convexTest"], "handler.test.ts");
  if (!hasOwn(next, "schema")) next = ensureDefaultImport(next, "../schema", "schema", "handler.test.ts");
  return hasOwn(next, "modules") ? next : ensureNamedImport(next, "../test.setup", ["modules"], "handler.test.ts");
}

function userTest(feature: string, kind: Exclude<ConvexFunctionKind, "http">, fn: string): string {
  const file = kind === "query" ? "queries" : kind === "mutation" ? "mutations" : "actions";
  const call = kind === "query" ? "query" : kind === "mutation" ? "mutation" : "action";
  const ref = `api.${feature}.${file}.${fn}`;
  return `describe("${feature}.${file}.${fn}", () => {
  it("answers the signed-in caller", async () => {
    const t = convexTest(schema, modules);
    const result = await t.withIdentity({ subject: "user_alice" }).${call}(${ref}, { label: " first " });
    expect(result).toEqual({ label: "first", caller: "user_alice" });
  });

  it("refuses an unauthenticated caller", async () => {
    const t = convexTest(schema, modules);
    await expect(t.${call}(${ref}, { label: "x" })).rejects.toEqual(
      expect.objectContaining({ data: expect.objectContaining({ code: "unauthenticated" }) }),
    );
  });

  it("answers another user as themselves, never as the first caller", async () => {
    const t = convexTest(schema, modules);
    await t.withIdentity({ subject: "user_alice" }).${call}(${ref}, { label: "mine" });
    const result = await t.withIdentity({ subject: "user_bob" }).${call}(${ref}, { label: "mine" });
    expect(result.caller).toBe("user_bob");
  });

  it("fails validation with field details", async () => {
    const t = convexTest(schema, modules);
    await expect(t.withIdentity({ subject: "user_alice" }).${call}(${ref}, { label: "   " })).rejects.toEqual(
      expect.objectContaining({ data: expect.objectContaining({ code: "validation_failed" }) }),
    );
  });
});`;
}

function httpTest(feature: string, fn: string, route: string, auth: ConvexAuthMode, secret: string | undefined): string {
  const post = (headers: string) => `t.fetch(${JSON.stringify(route)}, { method: "POST", headers: { "Content-Type": "application/json"${headers} }, body: JSON.stringify({ id: "item-1" }) })`;
  if (auth === "webhook") {
    return `describe("http POST ${route}", () => {
  it("accepts a body with the right secret", async () => {
    vi.stubEnv(${JSON.stringify(secret)}, "test-only-webhook-secret");
    const t = convexTest(schema, modules);
    const response = await ${post(', "X-Webhook-Secret": "test-only-webhook-secret"')};
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true, id: "item-1" });
    vi.unstubAllEnvs();
  });

  it("refuses a missing or wrong secret before reading the body", async () => {
    vi.stubEnv(${JSON.stringify(secret)}, "test-only-webhook-secret");
    const t = convexTest(schema, modules);
    const attempts: Array<Record<string, string>> = [{}, { "X-Webhook-Secret": "wrong" }];
    for (const headers of attempts) {
      const response = await t.fetch(${JSON.stringify(route)}, { method: "POST", headers, body: "not json" });
      expect(response.status).toBe(401);
    }
    vi.unstubAllEnvs();
  });
});`;
  }
  if (auth === "operator") {
    return `describe("http POST ${route}", () => {
  it("refuses a caller without the operator secret", async () => {
    const t = convexTest(schema, modules);
    const response = await ${post("")};
    expect([401, 500]).toContain(response.status);
  });
});`;
  }
  return `describe("http POST ${route}", () => {
  it("accepts an anonymous caller and answers with a request id", async () => {
    const t = convexTest(schema, modules);
    const response = await ${post("")};
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ received: true, id: "item-1" });
    expect(response.headers.get("X-Request-ID")).toBeTruthy();
  });

  it("validates the body", async () => {
    const t = convexTest(schema, modules);
    const response = await t.fetch(${JSON.stringify(route)}, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
    expect(response.status).toBe(422);
  });
});`;
}

// ---------------------------------------------------------------------------
// add internal
// ---------------------------------------------------------------------------

export async function generateConvexInternal(
  project: GeneratorProject,
  featureName: string,
  functionName: string,
  options: GeneratorOptions,
): Promise<GeneratorResult> {
  const feature = checkFeatureName(featureName, "feature");
  const fn = checkJobName(functionName).replace(/^./, (letter) => letter.toLowerCase());
  const changes = new ChangeSet(project.root);
  const handlerFile = await requireFeature(project, feature, changes);
  const handlerName = `${fn}${pascalCase(feature)}`;
  const internalFile = `${CONVEX}/${feature}/internal.ts`;
  const existing = await changes.read(internalFile);
  if (existing && declares(existing, fn)) throw alreadyExists(`${fn} in ${internalFile}`, "Choose another function name.");
  const handler = (await changes.read(handlerFile))!;
  if (declares(handler, handlerName)) throw alreadyExists(`${handlerName} in ${handlerFile}`, "Choose another function name.");
  await writeInternal(changes, feature, fn, handlerName, existing, "internalMutation", [
    "  args: { ownerId: v.string() },",
    "  returns: v.object({ ownerId: v.string() }),",
    `  handler: async (ctx, args) => await ${handlerName}(ctx, args),`,
  ]);
  await changes.update(handlerFile, appendBlock(ensureNamedImport(handler, "../_generated/server", ["MutationCtx"], handlerFile, true), [
    "/**",
    ` * ${feature}/internal:${fn}: privileged work for actions, crons, the scheduler and`,
    " * `npx convex run`. It trusts its arguments: callers resolved the owner themselves.",
    " */",
    `export async function ${handlerName}(_ctx: MutationCtx, input: { ownerId: string }): Promise<{ ownerId: string }> {`,
    "  return { ownerId: input.ownerId };",
    "}",
  ].join("\n")));
  const testFile = `${CONVEX}/${feature}/handler.test.ts`;
  const tests = await changes.require(testFile, "the function's test goes there");
  let nextTests = testImports(tests, [], "internal");
  nextTests = ensureNamedImport(nextTests, "./internal", [fn], testFile);
  await changes.update(testFile, appendBlock(nextTests, `describe("${feature}.internal.${fn}", () => {
  it("runs for the server", async () => {
    const t = convexTest(schema, modules);
    expect(await t.mutation(internal.${feature}.internal.${fn}, { ownerId: "owner-1" })).toEqual({ ownerId: "owner-1" });
  });

  it("is internal: no client can call it", () => {
    expect((${fn} as unknown as { isInternal?: boolean }).isInternal).toBe(true);
    expect((${fn} as unknown as { isPublic?: boolean }).isPublic).toBeUndefined();
  });
});`));
  return finishConvex("internal", project, changes, options, {
    module: feature,
    summary: { functions: [`${feature}/internal:${fn}`] },
    notes: [],
    nextSteps: [
      `Write the logic in convex/${feature}/handler.ts (${handlerName}); call it with ctx.runMutation(internal.${feature}.internal.${fn}, …) or npx convex run ${feature}/internal:${fn}.`,
      verifyStep(project),
    ],
  });
}

async function writeInternal(
  changes: ChangeSet,
  feature: string,
  fn: string,
  handlerName: string,
  existing: string | undefined,
  register: "internalMutation" | "internalAction" | "internalQuery",
  body: string[],
): Promise<void> {
  const file = `${CONVEX}/${feature}/internal.ts`;
  let source = existing ?? `// The privileged surface of ${feature}: internal functions. Clients cannot call\n// these; actions, HTTP actions, the scheduler, crons and \`npx convex run\` can.\nimport { v } from "convex/values";\nimport { ${register} } from "../_generated/server";\n`;
  source = ensureNamedImport(source, "convex/values", ["v"], file);
  source = ensureNamedImport(source, "../_generated/server", [register], file);
  source = ensureNamedImport(source, "./handler", [handlerName], file);
  source = appendBlock(source, [`export const ${fn} = ${register}({`, ...body, "});"].join("\n"));
  if (existing) await changes.update(file, source);
  else await changes.create(file, source);
}

// ---------------------------------------------------------------------------
// add migration
// ---------------------------------------------------------------------------

export async function generateConvexMigration(project: GeneratorProject, name: string, options: GeneratorOptions): Promise<GeneratorResult> {
  const migration = checkMigrationName(name);
  const fn = camelCase(migration);
  const changes = new ChangeSet(project.root);
  const dir = `${CONVEX}/migrations`;
  const internalFile = `${dir}/internal.ts`;
  const handlerFile = `${dir}/handler.ts`;
  const testFile = `${dir}/handler.test.ts`;
  const internalSource = await changes.read(internalFile);
  if (internalSource && declares(internalSource, fn)) throw alreadyExists(`The migration ${fn} in ${internalFile}`, "A migration name is used once; choose another name.");
  const changesText = await changes.require(`${CONVEX}/CHANGES.md`, "the data contract history goes there");
  if (changesText.includes(`migrations/internal:${fn}\``)) throw alreadyExists(`The migration ${fn} in convex/CHANGES.md`, "Choose another name.");
  const number = await addChangesEntry(changes, migration.replace(/_/g, " "), [
    "- **What:** describe the tables, fields and indexes this changes.",
    "- **Why:** say why.",
    `- **Breaking?** If existing documents no longer match: widen the schema (an optional field or a union) → deploy → run \`npx convex run migrations/internal:${fn} '{"cursor":null,"dryRun":false}'\` until it answers done → narrow the schema → deploy. It is a dry run unless \`dryRun\` is false.`,
    "- **Rollback:** say how to undo it.",
  ]);
  const handlerName = `migrate${pascalCase(migration)}`;
  const firstMigration = (await changes.read(handlerFile)) === undefined;
  const handlerHeader = `// Migration logic (the only file in convex/migrations/ that uses ctx.db).
// Each migration rewrites one batch per run and returns the cursor for the
// next, so a run never exceeds Convex's transaction limits. Every migration
// is recorded in convex/CHANGES.md.
import type { MutationCtx } from "../_generated/server";

export const MIGRATION_BATCH_SIZE = 100;

export type MigrationStep = { done: boolean; cursor: string | null; changed: number; dryRun: boolean };
`;
  const handlerBlock = [
    "/**",
    ` * Migration ${number} (${migration}): page through the table it rewrites, for`,
    " * example:",
    " *",
    " *   const page = await ctx.db.query(\"tasks\").paginate({ cursor: input.cursor, numItems: MIGRATION_BATCH_SIZE });",
    " *   for (const doc of page.page) if (!input.dryRun) await ctx.db.patch(\"tasks\", doc._id, { status: \"open\" });",
    " *   return { done: page.isDone, cursor: page.continueCursor, changed: page.page.length, dryRun: input.dryRun };",
    " */",
    `export async function ${handlerName}(`,
    "  _ctx: MutationCtx,",
    "  input: { cursor: string | null; dryRun: boolean },",
    "): Promise<MigrationStep> {",
    "  return { done: true, cursor: null, changed: 0, dryRun: input.dryRun };",
    "}",
  ].join("\n");
  if (firstMigration) await changes.create(handlerFile, `${handlerHeader}\n${handlerBlock}\n`);
  else await changes.update(handlerFile, appendBlock((await changes.read(handlerFile))!, handlerBlock));
  const register = [
    `export const ${fn} = internalMutation({`,
    "  args: { cursor: v.union(v.string(), v.null()), dryRun: v.optional(v.boolean()) },",
    "  returns: v.object({ done: v.boolean(), cursor: v.union(v.string(), v.null()), changed: v.number(), dryRun: v.boolean() }),",
    `  handler: async (ctx, args) => await ${handlerName}(ctx, { cursor: args.cursor, dryRun: args.dryRun ?? true }),`,
    "});",
  ].join("\n");
  if (internalSource === undefined) {
    await changes.create(internalFile, `// Migration functions (praxiflow add migration), run by an operator:
//   npx convex run migrations/internal:<name> '{"cursor":null,"dryRun":false}'
// Internal, so no client can call them; a dry run unless dryRun is false.
import { v } from "convex/values";
import { internalMutation } from "../_generated/server";
import { ${handlerName} } from "./handler";

${register}
`);
  } else {
    await changes.update(internalFile, appendBlock(ensureNamedImport(internalSource, "./handler", [handlerName], internalFile), register));
  }
  const testBlock = `describe("migrations.internal.${fn}", () => {
  it("is a dry run by default and reports when it is done", async () => {
    const t = convexTest(schema, modules);
    expect(await t.mutation(internal.migrations.internal.${fn}, { cursor: null })).toMatchObject({ done: true, dryRun: true });
  });

  it("is internal: no client can call it", () => {
    expect((${fn} as unknown as { isInternal?: boolean }).isInternal).toBe(true);
    expect((${fn} as unknown as { isPublic?: boolean }).isPublic).toBeUndefined();
  });
});`;
  const tests = await changes.read(testFile);
  if (tests === undefined) {
    await changes.create(testFile, `// The migration functions are internal and dry-run by default.
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { internal } from "../_generated/api";
import schema from "../schema";
import { modules } from "../test.setup";
import { ${fn} } from "./internal";

${testBlock}
`);
  } else {
    await changes.update(testFile, appendBlock(ensureNamedImport(testImports(tests, [], "internal"), "./internal", [fn], testFile), testBlock));
  }
  const notes: string[] = [];
  if (firstMigration) await recordFeature(changes, project, "migrations", notes);
  return finishConvex("migration", project, changes, options, {
    module: null,
    summary: { migration: `${CONVEX}/CHANGES.md#${number}`, functions: [`migrations/internal:${fn}`] },
    notes,
    nextSteps: [
      `Describe the change in convex/CHANGES.md (entry ${number}) and change convex/schema.ts.`,
      `For a breaking change, write the batch in convex/migrations/handler.ts (${handlerName}) and run it: npx convex run migrations/internal:${fn} '{"cursor":null,"dryRun":false}'`,
      verifyStep(project),
    ],
  });
}

// ---------------------------------------------------------------------------
// add job
// ---------------------------------------------------------------------------

export async function generateConvexJob(
  project: GeneratorProject,
  featureName: string,
  jobName: string,
  options: GeneratorOptions & { schedule?: string },
  schedule: string | undefined,
): Promise<GeneratorResult> {
  const feature = checkFeatureName(featureName, "feature");
  const fn = checkJobName(jobName);
  const capabilities = project.record.capabilities;
  const capability = schedule ? "scheduled-jobs" : "background-jobs";
  if (!capabilities.includes(capability)) {
    throw new GeneratorError(
      "capability_missing",
      `praxiflow add job${schedule ? " --schedule" : ""} on Convex needs the ${capability} capability (${schedule ? "crons.ts entries for scheduled work" : "the scheduler for background work"}), and this project does not have it ` +
        `(praxis.architecture.json lists: ${capabilities.length ? capabilities.join(", ") : "no capabilities"}). Generate the project with --capabilities ${capability}. Nothing was written.`,
    );
  }
  if (schedule && schedule.split(" ")[0].split(",").some((part) => /^0+([-/]|$)/.test(part))) {
    throw new GeneratorError(
      "usage",
      `--schedule "${schedule}" runs at minute 0, the busiest minute on the clock, which ESLint's @convex-dev/no-top-of-hour-crons refuses. Pick another minute, for example "${["17", ...schedule.split(" ").slice(1)].join(" ")}".`,
    );
  }
  const changes = new ChangeSet(project.root);
  const handlerFile = await requireFeature(project, feature, changes);
  const handler = (await changes.read(handlerFile))!;
  const handlerName = `run${pascalCase(fn)}`;
  const internalFile = `${CONVEX}/${feature}/internal.ts`;
  const existing = await changes.read(internalFile);
  if (existing && declares(existing, fn)) throw alreadyExists(`The job ${fn} in ${internalFile}`, "Choose another job name.");
  if (declares(handler, handlerName)) throw alreadyExists(`${handlerName} in ${handlerFile}`, "Choose another job name.");
  await writeInternal(changes, feature, fn, handlerName, existing, "internalMutation", [
    "  args: {},",
    "  returns: v.object({ processed: v.number() }),",
    `  handler: async () => await ${handlerName}(),`,
  ]);
  let nextHandler = handler;
  const lines = [
    "/**",
    ` * The ${fn} job (${schedule ? `crons.ts, "${schedule}" UTC` : "background: schedule it with enqueue" + pascalCase(fn)}). Work in`,
    " * bounded batches and make a rerun safe: the scheduler retries nothing by",
    " * itself, and a cron can overlap a slow previous run. Give it the",
    ` * mutation's ctx (${feature}/internal.ts passes it) once it reads or writes data.`,
    " */",
    `export async function ${handlerName}(): Promise<{ processed: number }> {`,
    "  return { processed: 0 };",
    "}",
  ];
  if (!schedule) {
    nextHandler = ensureNamedImport(nextHandler, "../_generated/server", ["MutationCtx"], handlerFile, true);
    nextHandler = ensureNamedImport(nextHandler, "../_generated/api", ["internal"], handlerFile);
    lines.push(
      "",
      `/** Runs the ${fn} job after this mutation commits (and only if it commits). */`,
      `export async function enqueue${pascalCase(fn)}(ctx: MutationCtx, delayMs = 0): Promise<void> {`,
      `  await ctx.scheduler.runAfter(delayMs, internal.${feature}.internal.${fn}, {});`,
      "}",
    );
  }
  await changes.update(handlerFile, appendBlock(nextHandler, lines.join("\n")));
  if (schedule) {
    const cronsFile = `${CONVEX}/crons.ts`;
    const crons = await changes.require(cronsFile, "the job's schedule is registered there");
    const id = `${feature}.${fn}`;
    if (crons.includes(JSON.stringify(id))) throw alreadyExists(`The cron ${id} in ${cronsFile}`, "Choose another job name.");
    await changes.update(cronsFile, insertAtAnchor(crons, "crons", `crons.cron(${JSON.stringify(id)}, ${JSON.stringify(schedule)}, internal.${feature}.internal.${fn}, {});\n`, cronsFile));
  }
  const testFile = `${CONVEX}/${feature}/handler.test.ts`;
  const tests = await changes.require(testFile, "the job's test goes there");
  let nextTests = testImports(tests, [], "internal");
  nextTests = ensureNamedImport(nextTests, "./internal", [fn], testFile);
  await changes.update(testFile, appendBlock(nextTests, `describe("${feature}.internal.${fn}", () => {
  it("runs", async () => {
    const t = convexTest(schema, modules);
    expect(await t.mutation(internal.${feature}.internal.${fn}, {})).toEqual({ processed: 0 });
  });

  it("is internal: no client can call it", () => {
    expect((${fn} as unknown as { isInternal?: boolean }).isInternal).toBe(true);
    expect((${fn} as unknown as { isPublic?: boolean }).isPublic).toBeUndefined();
  });
});`));
  return finishConvex("job", project, changes, options, {
    module: feature,
    summary: { job: `${feature}.${fn}`, functions: [`${feature}/internal:${fn}`] },
    notes: [],
    nextSteps: [
      `Write the job in convex/${feature}/handler.ts (${handlerName}).`,
      schedule
        ? `It runs on "${schedule}" (UTC) once deployed; run it now with: npx convex run ${feature}/internal:${fn}`
        : `Schedule it from a mutation in this feature: await enqueue${pascalCase(fn)}(ctx)`,
      verifyStep(project),
    ],
  });
}
