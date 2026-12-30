import { readdir } from "node:fs/promises";
import { ChangeSet, hasAnchor, insertAtAnchor } from "../changes";
import { EndpointRoute, openapiPath, operationName, renderOperation, renderSchemaComponents } from "../endpoint";
import { ResolvedField, ResourceModel } from "../express/model";
import { componentNames, insertOperation, operationIds, pathItems, pathShape, requireComponents, resourcePaths, resourceSchemas } from "../express/openapi";
import { FieldSpec } from "../fields";
import { kebabCase, pascalCase, resourceNames, snakeCase } from "../names";
import { generatorClock, nextMigrationTimestamp } from "../prisma";
import { gooseMigration, nextVersion } from "../../lifecycle/goProject";
import { GeneratorProject } from "../project";
import { recordFeature } from "../record";
import { alreadyExists, anchorFile, finish, GeneratorOptions, wireAt } from "../shared";
import { GeneratorError, GeneratorResult } from "../types";
import { renderDownMigration, renderDto, renderErrors, renderHandler, renderIntegrationTest, renderModule, renderRepository, renderService, renderUnitTest, renderUpMigration } from "./files";
import { GoResource, toGoFields } from "./model";

/**
 * The generators on Gin (spec 10.2), with the same CLI and MCP surface as
 * Express. They read the layout from praxis.architecture.json and write
 * ordinary Go in the module's idiom:
 *
 *   resource   internal/modules/<feature>/{module,handler,service,repository,dto,errors}.go
 *              and its unit and integration tests, db/migrations/<version>_create_<feature>.up.sql
 *              (and .down.sql), the OpenAPI paths and schemas, the Register call in
 *              cmd/api/routes.go and the record's features
 *   endpoint   a route, handler, service method, DTOs, the OpenAPI operation and a test
 *   job        a task in the module's jobs.go, its worker (and scheduler) registration and a test
 *   migration  an empty <version>_<name>.up.sql and .down.sql
 *
 * Migrations are SQL (cmd/migrate applies them), so a resource needs no tool
 * to run: its CREATE TABLE is written from --fields. An adopted project keeps
 * its own migration tool (the record's migrationTool): with goose, each one is
 * a single <version>_<name>.sql.
 */

const MIGRATION_FILE = /^(\d+)_([a-z0-9_]+)\.(up|down)\.sql$/;

/** The Go module path in go.mod (example.com/shop). */
async function goModule(project: GeneratorProject, changes: ChangeSet): Promise<string> {
  const file = project.path("go.mod");
  const text = await changes.require(file, "the generated code imports the project's packages by its module path");
  const match = /^module\s+(\S+)/m.exec(text);
  if (!match) throw new GeneratorError("usage", `${file} has no module line. Restore it (module example.com/<name>), then run the generator again.`);
  return match[1];
}

interface Migrations {
  dir: string;
  /** "<version>_<name>" of each up migration. */
  names: string[];
  /** Tables the migrations create. */
  tables: Set<string>;
  /** Of an adopted project; undefined for Praxis's own migrator. */
  tool: "golang-migrate" | "goose" | undefined;
}

async function migrations(project: GeneratorProject, changes: ChangeSet): Promise<Migrations> {
  const dir = project.path(project.migrations);
  const tool = project.record.architecture === "server" ? project.record.migrationTool?.name : undefined;
  // An adopted project named its migrations itself.
  const pattern = tool === "goose" ? /^\d+_.+(?<!\.up|\.down)\.sql$/ : tool ? /^\d+_.+\.(up|down)\.sql$/ : MIGRATION_FILE;
  const up = tool === "goose" ? ".sql" : ".up.sql";
  let files: string[] = [];
  try {
    files = (await readdir(changes.absolute(dir))).filter((file) => pattern.test(file)).sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
  }
  const names = files.filter((file) => file.endsWith(up)).map((file) => file.slice(0, -up.length));
  const tables = new Set<string>();
  for (const file of files.filter((item) => item.endsWith(up))) {
    const sql = (await changes.read(`${dir}/${file}`)) ?? "";
    for (const match of sql.matchAll(/\bCREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?"?([a-z_][a-z0-9_]*)"?(?:\."?([a-z_][a-z0-9_]*)"?)?/gi)) tables.add((match[2] ?? match[1]).toLowerCase());
  }
  return { dir, names, tables, tool };
}

/** Writes a migration the way the project's tool reads it, and gives the file that applies it. */
async function createMigration(changes: ChangeSet, { dir, tool }: Migrations, name: string, up: string, down: string): Promise<string> {
  if (tool === "goose") {
    await changes.create(`${dir}/${name}.sql`, gooseMigration(up, down));
    return `${dir}/${name}.sql`;
  }
  await changes.create(`${dir}/${name}.up.sql`, up);
  await changes.create(`${dir}/${name}.down.sql`, down);
  return `${dir}/${name}.up.sql`;
}

const upFile = ({ dir, tool }: Migrations, name: string) => `${dir}/${name}${tool === "goose" ? "" : ".up"}.sql`;

function migrationVersion(existing: Migrations, options: GeneratorOptions): string {
  const now = options.now ?? generatorClock();
  return existing.tool ? nextVersion(existing.names.map((name) => `${name}.sql`), now) : nextMigrationTimestamp(existing.names, now);
}

/** An adopted project checks who asks in its own way, which nothing here knows. */
function openRoutes(project: GeneratorProject): string[] {
  const adopted = project.record.architecture === "server" && project.record.migrationTool !== undefined;
  return adopted ? ["What this wrote checks no session: anybody can call it. Put this application's own check before it, as its other routes have (AGENTS.md)."] : [];
}

/**
 * Adds an import the code that goes into this file needs, when it is not
 * there: a module Praxis wrote has them all, one that was adopted may not. It
 * goes where gofmt keeps it, by path among its own kind.
 */
export function withImport(text: string, importPath: string, name: string): string {
  const entry = /^[ \t]*(?:import[ \t]+)?(?:([\w.]+)[ \t]+)?"([^"]+)"[ \t]*(?:\/\/.*)?$/;
  const lines = text.split("\n");
  const code = lines.findIndex((line) => /^(?:func|type|var|const)\b/.test(line));
  const top = code < 0 ? lines.length : code;
  const found = lines.slice(0, top).map((line) => entry.exec(line));
  if (found.some((match) => match?.[2] === importPath && (match[1] ?? name) === name)) return text;
  const own = importPath.split("/").pop() === name ? `"${importPath}"` : `${name} "${importPath}"`;
  const open = lines.slice(0, top).findIndex((line) => /^import\s*\($/.test(line.trimEnd()));
  if (open < 0) {
    const last = found.reduce((most, match, index) => (match ? index : most), -1);
    const at = last >= 0 ? last : lines.findIndex((line) => /^package\s/.test(line));
    lines.splice(at + 1, 0, ...(last >= 0 ? [] : [""]), `import ${own}`);
    return lines.join("\n");
  }
  const close = lines.findIndex((line, index) => index > open && /^\)/.test(line));
  /** The standard library's paths have no dot in their first part. */
  const kind = (target: string) => (!target.split("/")[0].includes(".") ? "standard" : target.split("/").slice(0, 3).join("/"));
  let place: number | undefined;
  for (let index = open + 1; index < close; index += 1) {
    const target = entry.exec(lines[index])?.[2];
    if (target === undefined || kind(target) !== kind(importPath)) continue;
    if (target > importPath) {
      place ??= index;
      break;
    }
    place = index + 1;
  }
  if (place !== undefined) lines.splice(place, 0, `\t${own}`);
  else if (kind(importPath) === "standard") lines.splice(open + 1, 0, `\t${own}`, ...(open + 1 < close ? [""] : []));
  else lines.splice(close, 0, ...(open + 1 < close ? [""] : []), `\t${own}`);
  return lines.join("\n");
}

/** Imports one of the project's packages in a group of its own, so gofmt keeps the file as it is. */
async function importPackage(changes: ChangeSet, file: string, importPath: string, why: string): Promise<void> {
  const text = await changes.require(file, why);
  if (text.includes(`"${importPath}"`)) return;
  await wireAt(changes, file, "imports", ["", `"${importPath}"`], why);
}

/** The model the shared OpenAPI builders take: every ref points at a UUID id. */
function openapiModel(model: GoResource): ResourceModel {
  const fields = model.fields.map((field): ResolvedField => {
    if (field.type !== "ref") return field;
    return {
      ...field,
      ref: {
        model: "",
        delegate: "",
        table: field.refTable!,
        id: { field: "id", type: "String", native: "@db.Uuid", uuid: true },
        relationField: "",
        relationName: "",
        backField: "",
        label: resourceNames(field.refTable!).label,
        self: field.self === true,
      },
    };
  });
  return { names: model.names, fields };
}

export async function ginResource(project: GeneratorProject, feature: string, specs: FieldSpec[], options: GeneratorOptions): Promise<GeneratorResult> {
  const names = resourceNames(feature);
  const changes = new ChangeSet(project.root, project.served);
  const notes = openRoutes(project);
  const moduleDir = `${project.modulesRoot}/${feature}`;
  if (project.features.includes(feature)) {
    throw alreadyExists(project.path(moduleDir), `A resource is generated once; add a route to it with: praxiflow add endpoint ${feature} <METHOD> <path>.`);
  }
  const module = await goModule(project, changes);
  const existing = await migrations(project, changes);
  if (existing.tables.has(feature)) {
    throw alreadyExists(`The table ${feature} (in ${existing.dir})`, "Choose another resource name.");
  }
  const fields = toGoFields(specs, feature);
  for (const field of fields) {
    if (field.type !== "ref") continue;
    if (field.self && !field.optional) {
      throw new GeneratorError(
        "usage",
        `${field.name}:ref(${field.target}) makes every ${names.label} require another ${names.label}, so the first one could never be created. Make it optional: ${field.name}:ref(${field.target})?`,
      );
    }
    if (!field.self && !existing.tables.has(field.refTable!)) {
      throw new GeneratorError(
        "usage",
        `${field.name}:ref(${field.target}) points at ${field.target}, but no migration in ${existing.dir} creates a table ${field.target}. Create it first: praxiflow add resource ${field.target}`,
      );
    }
  }
  const model: GoResource = { names, pkg: feature, module, fields };

  // The migration.
  const migrationName = `create_${feature}`;
  const reused = existing.names.find((name) => name.endsWith(`_${migrationName}`));
  if (reused) throw alreadyExists(upFile(existing, reused), "Remove it, or choose another resource name.");
  const version = migrationVersion(existing, options);
  const migrate = project.record.commands.migrate ?? "go run ./cmd/migrate";
  const migrationFile = await createMigration(changes, existing, `${version}_${migrationName}`, renderUpMigration(model, migrate), renderDownMigration(model));

  // The OpenAPI document.
  const openapiFile = project.path(project.openapi);
  const document = await changes.require(openapiFile, "the resource generator adds its paths there");
  requireComponents(document, openapiFile);
  const collection = `${project.apiPrefix}/${names.segment}`;
  const taken = pathItems(document).find((item) => pathShape(item.path) === collection || pathShape(item.path) === `${collection}/{}`);
  if (taken) throw alreadyExists(`The path ${taken.path} in ${openapiFile}`, "Choose another resource name.");
  checkParameterNames(document, `${collection}/{id}`, openapiFile);
  const M = names.model;
  const components = componentNames(document);
  const takenSchema = [M, `${M}Create`, `${M}Update`, `${M}Page`].find((schema) => components.has(`schemas/${schema}`));
  if (takenSchema) throw alreadyExists(`components/schemas/${takenSchema} in ${openapiFile}`, "Choose another resource name.");
  const ids = operationIds(document);
  const takenId = [`list${names.pluralPascal}`, `create${M}`, `get${M}`, `update${M}`, `delete${M}`].find((id) => ids.has(id));
  if (takenId) throw alreadyExists(`operationId ${takenId} in ${openapiFile}`, "Choose another resource name.");
  let openapi = insertAtAnchor(document, "openapi-paths", project.served(resourcePaths(openapiModel(model))), openapiFile);
  openapi = insertAtAnchor(openapi, "openapi-schemas", resourceSchemas(openapiModel(model)), openapiFile);
  await changes.update(openapiFile, openapi);

  // The route registration (cmd/api/routes.go).
  const routesFile = project.path(anchorFile(project, "routes", "cmd/api/routes.go"));
  const why = "the resource generator mounts the module's routes there";
  await importPackage(changes, routesFile, `${module}/${moduleDir}`, why);
  await wireAt(changes, routesFile, "routes", [`${feature}.Register(api, ${feature}.NewService(${feature}.NewRepository(deps.DB)))`], why);

  // The module and its tests.
  const file = (name: string) => project.path(`${moduleDir}/${name}`);
  await changes.create(file("module.go"), renderModule(model));
  await changes.create(file("handler.go"), renderHandler(model));
  await changes.create(file("service.go"), renderService(model));
  await changes.create(file("repository.go"), renderRepository(model));
  await changes.create(file("dto.go"), renderDto(model));
  await changes.create(file("errors.go"), renderErrors(model));
  await changes.create(file(`${feature}_test.go`), renderUnitTest(model));
  await changes.create(file(`${feature}_integration_test.go`), renderIntegrationTest(model));

  await recordFeature(changes, project, feature, notes);
  const commands = project.record.commands;
  return finish("resource", project, changes, options, {
    module: feature,
    summary: {
      routes: [`GET ${collection}`, `POST ${collection}`, `GET ${collection}/{id}`, `PATCH ${collection}/{id}`, `DELETE ${collection}/{id}`],
      model: M,
      migration: migrationFile,
    },
    notes,
    nextSteps: [
      `Apply the migration to the database at DATABASE_URL: ${migrate}`,
      `Write the business rules in ${file("service.go")}; keep ${openapiFile} in step with the routes.`,
      `Check the project: ${commands.verify}`,
    ],
  });
}

/**
 * Gin's router refuses two routes whose parameters sit at the same place with
 * different names (/orders/:id and /orders/:orderId/items). The generators refuse
 * them first, with the name to use.
 */
function checkParameterNames(document: string, apiPath: string, file: string): void {
  const segments = apiPath.split("/");
  for (const item of pathItems(document)) {
    const other = item.path.split("/");
    for (let index = 0; index < Math.min(segments.length, other.length); index += 1) {
      const mine = /^\{(.+)\}$/.exec(segments[index]);
      const theirs = /^\{(.+)\}$/.exec(other[index]);
      if (mine && theirs) {
        if (mine[1] !== theirs[1]) {
          throw new GeneratorError(
            "conflict",
            `${file} has ${item.path}, and Gin's router refuses {${mine[1]}} where that path has {${theirs[1]}} after the same prefix. Use {${theirs[1]}} (${segments.slice(0, index).join("/")}/{${theirs[1]}}...). Nothing was written.`,
          );
        }
        continue;
      }
      if (segments[index] !== other[index] || mine || theirs) break;
    }
  }
}

const WITH_BODY = new Set(["POST", "PUT", "PATCH"]);

export async function ginEndpoint(project: GeneratorProject, feature: string, route: EndpointRoute, options: GeneratorOptions): Promise<GeneratorResult> {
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

  const targets: Array<[string, string]> = [[file("module.go"), "endpoints"], [file("handler.go"), "handlers"], [file("service.go"), "service"], [file("dto.go"), "dto"]];
  const missing: string[] = [];
  for (const [path, anchor] of targets) {
    const text = await changes.read(path);
    if (text === undefined) missing.push(`${path} (missing)`);
    else if (!hasAnchor(text, anchor)) missing.push(`${path} (@praxis:${anchor})`);
  }
  if (missing.length) {
    throw new GeneratorError(
      "missing_anchor",
      `The endpoint generator wires into modules the resource generator wrote, and ${feature} lacks: ${missing.join(", ")}. Add the anchor comments where the generated code goes (see any module from praxiflow add resource), or write the route by hand. Nothing was written.`,
    );
  }

  const openapiFile = project.path(project.openapi);
  const document = await changes.require(openapiFile, "the endpoint generator adds its operation there");
  requireComponents(document, openapiFile, ["parameters/IdempotencyKey", "responses/BadRequest", "responses/Conflict", "responses/ValidationFailed", "responses/RateLimited", "responses/InternalError"]);
  const same = pathItems(document).find((item) => pathShape(item.path) === pathShape(servedPath));
  if (same && same.path !== servedPath) {
    throw new GeneratorError("conflict", `${openapiFile} has ${same.path}, which Gin matches like ${servedPath}. Use the same parameter names (${same.path}). Nothing was written.`);
  }
  if (same?.methods.includes(route.method.toLowerCase())) {
    throw alreadyExists(`${servedRoute} in ${openapiFile}`, "Edit the existing route, or choose another method or path.");
  }
  checkParameterNames(document, servedPath, openapiFile);
  if (operationIds(document).has(op)) throw alreadyExists(`operationId ${op} in ${openapiFile}`, "Choose another path.");
  const components = componentNames(document);
  for (const schema of [`${Op}Request`, `${Op}Response`]) {
    if (components.has(`schemas/${schema}`)) throw alreadyExists(`components/schemas/${schema} in ${openapiFile}`, "Choose another path.");
  }
  const dto = (await changes.read(file("dto.go")))!;
  if (new RegExp(`\\btype ${Op}(Request|Result)\\b`).test(dto)) throw alreadyExists(`${Op} in ${file("dto.go")}`, "Choose another path.");
  const operation = renderOperation(route, op, Op, feature, params, body, !same?.pathParameters).map(project.served);
  let openapi = same
    ? insertOperation(document, same, operation.map((line) => `    ${line}`))
    : insertAtAnchor(document, "openapi-paths", [`  ${servedPath}:`, ...operation.map((line) => `    ${line}`)].join("\n"), openapiFile);
  openapi = insertAtAnchor(openapi, "openapi-schemas", renderSchemaComponents(Op, body).map((line) => `    ${line}`).join("\n"), openapiFile);
  await changes.update(openapiFile, openapi);

  // dto.go, service.go, handler.go, module.go and a test.
  await wireAt(changes, file("dto.go"), "dto", [
    ...(body ? [`// ${Op}Request is the body of ${display}; it takes no fields yet.`, `type ${Op}Request struct{}`, ""] : []),
    `// ${Op}Result is what ${display} returns.`,
    `type ${Op}Result struct {`,
    '\tOK bool `json:"ok"`',
    "}",
    "",
  ], "the endpoint's DTOs go there");
  const goParams = params.map((param) => `${param} string`);
  const signature = ["ctx context.Context", ...goParams, ...(body ? [`body ${Op}Request`] : [])].join(", ");
  await wireAt(changes, file("service.go"), "service", [
    `// ${Op} is ${display}. Replace the body with the endpoint's logic.`,
    `func (s *Service) ${Op}(${signature}) (${Op}Result, error) {`,
    `\treturn ${Op}Result{OK: true}, nil`,
    "}",
    "",
  ], "the service method goes there");
  const handler = [`func (h handler) ${op}(c *gin.Context) {`];
  for (const param of params) {
    handler.push(
      `\t${param} := c.Param("${param}")`,
      `\tif len(${param}) > 200 {`,
      `\t\thttpx.Fail(c, httpx.Validation(httpx.Details{"${param}": {"Must be at most 200 characters."}}))`,
      "\t\treturn",
      "\t}",
    );
  }
  if (body) {
    handler.push(`\tvar body ${Op}Request`, "\tif err := httpx.BindJSON(c, &body); err != nil {", "\t\thttpx.Fail(c, err)", "\t\treturn", "\t}");
  }
  handler.push(
    `\tresult, err := h.service.${Op}(${["c.Request.Context()", ...params, ...(body ? ["body"] : [])].join(", ")})`,
    "\tif err != nil {",
    "\t\thttpx.Fail(c, err)",
    "\t\treturn",
    "\t}",
    "\tc.JSON(http.StatusOK, result)",
    "}",
    "",
  );
  await wireAt(changes, file("handler.go"), "handlers", handler, "the handler goes there");
  const http = `${await goModule(project, changes)}/internal/http`;
  await changes.update(file("handler.go"), withImport(withImport((await changes.read(file("handler.go")))!, "net/http", "http"), http, "httpx"));
  await changes.update(file("service.go"), withImport((await changes.read(file("service.go")))!, "context", "context"));
  const ginPath = `/${route.segments.map((segment) => (typeof segment === "string" ? segment : `:${segment.param}`)).join("/")}`;
  await wireAt(changes, file("module.go"), "endpoints", [`api.${route.method}("${ginPath}", h.${op})`], "the route goes there");

  const testFile = file(`${snakeCase(op)}_test.go`);
  const url = `/api/v1/${route.segments.map((segment) => (typeof segment === "string" ? segment : `sample-${kebabCase(segment.param)}`)).join("/")}`;
  await changes.create(testFile, [
    `package ${feature}`,
    "",
    "import (",
    '\t"net/http"',
    '\t"testing"',
    ")",
    "",
    `func Test${Op}(t *testing.T) {`,
    "\tengine := testEngine(t)",
    `\tstatus, body := call(t, engine, http.Method${pascalCase(route.method.toLowerCase())}, "${url}", ${body ? "map[string]any{}" : "nil"})`,
    "\tif status != http.StatusOK || body[\"ok\"] != true {",
    `\t\tt.Fatalf("${display} answered %d: %v", status, body)`,
    "\t}",
    ...(body
      ? [
          `\tif status, body = call(t, engine, http.Method${pascalCase(route.method.toLowerCase())}, "${url}", map[string]any{"unexpected": true}); status != http.StatusUnprocessableEntity {`,
          "\t\tt.Errorf(\"a field the endpoint does not take answered %d: %v\", status, body)",
          "\t}",
        ]
      : []),
    "}",
    "",
  ].join("\n"));

  return finish("endpoint", project, changes, options, {
    module: feature,
    summary: { routes: [servedRoute] },
    notes: openRoutes(project),
    nextSteps: [
      `Write the endpoint's logic in ${file("service.go")} (${Op}), its request and response in ${file("dto.go")} and ${openapiFile}, and its test in ${testFile}.`,
      `Check the project: ${project.record.commands.verify}`,
    ],
  });
}

export async function ginJob(project: GeneratorProject, feature: string, job: string, schedule: string | undefined, options: GeneratorOptions): Promise<GeneratorResult> {
  const changes = new ChangeSet(project.root, project.served);
  const module = await goModule(project, changes);
  const moduleDir = `${project.modulesRoot}/${feature}`;
  const jobsFile = project.path(`${moduleDir}/jobs.go`);
  const workerFile = project.path("cmd/worker/main.go");
  const schedulerFile = project.path("cmd/scheduler/main.go");
  const missing: string[] = [];
  const targets: Array<[string, string[]]> = [[workerFile, ["imports", "jobs"]]];
  if (schedule) targets.push([schedulerFile, ["imports", "schedules"]]);
  for (const [path, anchors] of targets) {
    const text = await changes.read(path);
    if (text === undefined) missing.push(`${path} (missing)`);
    else for (const anchor of anchors) if (!hasAnchor(text, anchor)) missing.push(`${path} (@praxis:${anchor})`);
  }
  if (missing.length) {
    throw new GeneratorError("missing_anchor", `The job generator wires into ${missing.join(", ")}, which ${missing.length === 1 ? "is" : "are"} not there. Restore the anchor comments (praxiflow diff shows the foundation's version). Nothing was written.`);
  }
  const J = pascalCase(job);
  const id = `${feature}.${job}`;
  let jobs = await changes.read(jobsFile);
  if (jobs === undefined) {
    jobs = [
      `package ${feature}`,
      "",
      "import (",
      '\t"context"',
      '\t"encoding/json"',
      '\t"fmt"',
      "",
      '\t"github.com/hibiken/asynq"',
      ")",
      "",
      `// Enqueuer is what the ${feature} jobs need from the job queue (internal/platform/queue).`,
      "type Enqueuer interface {",
      "\tEnqueue(ctx context.Context, task *asynq.Task, options ...asynq.Option) (*asynq.TaskInfo, error)",
      "}",
      "",
      "// @praxis:jobs",
      "",
    ].join("\n");
    await changes.create(jobsFile, jobs);
  } else if (!hasAnchor(jobs, "jobs")) {
    throw new GeneratorError("missing_anchor", `${jobsFile} has no @praxis:jobs anchor, so the job cannot be added. Restore it. Nothing was written.`);
  }
  if (new RegExp(`\\b(Type${J}|Handle${J})\\b`).test(jobs)) throw alreadyExists(`The job ${id} in ${jobsFile}`, "Choose another name.");
  const when = schedule ? ` It runs on the schedule "${schedule}" (cmd/scheduler).` : "";
  await wireAt(changes, jobsFile, "jobs", [
    `// Type${J} is the task type of the ${id} job; cmd/worker routes it to Handle${J}.${when}`,
    `const Type${J} = "${id}"`,
    "",
    `// ${J}Payload is the ${id} job's input.`,
    `type ${J}Payload struct{}`,
    "",
    `// New${J}Task encodes the payload as a task.`,
    `func New${J}Task(payload ${J}Payload) (*asynq.Task, error) {`,
    "\tencoded, err := json.Marshal(payload)",
    "\tif err != nil {",
    `\t\treturn nil, fmt.Errorf("encode %s: %w", Type${J}, err)`,
    "\t}",
    `\treturn asynq.NewTask(Type${J}, encoded), nil`,
    "}",
    "",
    `// Enqueue${J} queues the job: five retries.`,
    `func Enqueue${J}(ctx context.Context, queue Enqueuer, payload ${J}Payload) (*asynq.TaskInfo, error) {`,
    `\ttask, err := New${J}Task(payload)`,
    "\tif err != nil {",
    "\t\treturn nil, err",
    "\t}",
    "\treturn queue.Enqueue(ctx, task, asynq.MaxRetry(5))",
    "}",
    "",
    `// Handle${J} runs the job. Replace the body with the task; it must be safe to run twice (jobs are retried).`,
    `func Handle${J}(_ context.Context, task *asynq.Task) error {`,
    `\tvar payload ${J}Payload`,
    "\tif err := json.Unmarshal(task.Payload(), &payload); err != nil {",
    `\t\treturn fmt.Errorf("decode %s: %w: %w", Type${J}, asynq.SkipRetry, err)`,
    "\t}",
    "\treturn nil",
    "}",
    "",
  ], "the task goes there");
  const why = "the module's jobs are registered there";
  await importPackage(changes, workerFile, `${module}/${moduleDir}`, why);
  await wireAt(changes, workerFile, "jobs", [`mux.HandleFunc(${feature}.Type${J}, ${feature}.Handle${J})`], why);
  if (schedule) {
    await importPackage(changes, schedulerFile, `${module}/${moduleDir}`, "the module's schedules are listed there");
    await wireAt(changes, schedulerFile, "schedules", [
      `{Spec: "${schedule}", Task: func() (*asynq.Task, error) { return ${feature}.New${J}Task(${feature}.${J}Payload{}) }},`,
    ], "the scheduler lists each schedule there");
  }
  const testFile = project.path(`${moduleDir}/${snakeCase(job)}_job_test.go`);
  await changes.create(testFile, [
    `package ${feature}`,
    "",
    "import (",
    '\t"context"',
    '\t"testing"',
    ")",
    "",
    `func Test${J}Job(t *testing.T) {`,
    `\ttask, err := New${J}Task(${J}Payload{})`,
    "\tif err != nil {",
    "\t\tt.Fatal(err)",
    "\t}",
    `\tif task.Type() != Type${J} {`,
    "\t\tt.Errorf(\"task type = %s\", task.Type())",
    "\t}",
    `\tif err := Handle${J}(context.Background(), task); err != nil {`,
    "\t\tt.Fatal(err)",
    "\t}",
    "}",
    "",
  ].join("\n"));
  return finish("job", project, changes, options, {
    module: feature,
    summary: { job: id },
    notes: [],
    nextSteps: [`Write the task in ${jobsFile} (Handle${J}) and its test in ${testFile}.`, `Check the project: ${project.record.commands.verify}`],
  });
}

export async function ginMigration(project: GeneratorProject, migration: string, options: GeneratorOptions): Promise<GeneratorResult> {
  const changes = new ChangeSet(project.root, project.served);
  const existing = await migrations(project, changes);
  const reused = existing.names.find((name) => name.replace(/^\d+_/, "") === migration);
  if (reused) throw alreadyExists(upFile(existing, reused), "A migration name is used once; choose another name for a new migration.");
  const version = migrationVersion(existing, options);
  const migrate = project.record.commands.migrate ?? "go run ./cmd/migrate";
  const goose = existing.tool === "goose";
  const up = await createMigration(changes, existing, `${version}_${migration}`, [
    `-- Migration ${migration}, written by praxiflow add migration.`,
    "--",
    `-- Write the SQL below${goose ? ", and how to undo it in the part for down" : ""}. Migrations run in version order, once each, each in a transaction, with:`,
    `--   ${migrate}`,
    "-- Never edit a migration that may have been applied somewhere: add a new one.",
    "SELECT 1;",
    "",
  ].join("\n"), [`-- Undoes ${migration}, for rolling back by hand (cmd/migrate never runs it).`, "SELECT 1;", ""].join("\n"));
  return finish("migration", project, changes, options, {
    module: null,
    summary: { migration: up },
    notes: [],
    nextSteps: [goose ? `Write the SQL in ${up}, and how to undo it.` : `Write the SQL in ${up} (and how to undo it in ${up.replace(/\.up\.sql$/, ".down.sql")}).`, `Apply it: ${migrate}`, `Check the project: ${project.record.commands.verify}`],
  });
}
