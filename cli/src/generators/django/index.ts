/**
 * The feature generators on Django (spec 10.2): the same commands, inputs and
 * results as on Express, writing Django apps under modules/<feature>/.
 *
 *   resource   modules/<feature>/ (views, urls, services, repositories,
 *              serializers, models, errors, api, apps, migrations/0001,
 *              tests), INSTALLED_APPS and config/urls.py, the record's
 *              features, the agent files and the import-linter contracts
 *   endpoint   a view, its route, a service function, a request serializer
 *              and a test in a module the resource generator wrote
 *   job        a Celery task in the module's tasks.py (and, with --schedule,
 *              a CELERY_BEAT_SCHEDULE entry) and a test
 *   migration  an empty migration in core/migrations
 *
 * After writing, each runs the project's formatter on the files it wrote and
 * regenerates openapi/openapi.yaml with drf-spectacular (pdm run schema), so
 * the project's format check and its OpenAPI contract check pass at once.
 */
import { readdir } from "node:fs/promises";
import path from "node:path";
import { forPythonTool, PythonTool } from "../../foundation/pythonTool";
import { ChangeSet, hasAnchor, insertAtAnchor } from "../changes";
import { EndpointRoute, openapiPath, operationName, parseEndpoint } from "../endpoint";
import { FieldSpec, parseFields } from "../fields";
import { checkFeatureName, checkJobName, checkMigrationName, pascalCase, resourceNames, snakeCase } from "../names";
import { GeneratorProject } from "../project";
import { recordFeature } from "../record";
import { alreadyExists, anchorIndent, GeneratorOptions, GeneratorPostError, refreshTypedClient } from "../shared";
import { GeneratorChange, GeneratorError, GeneratorKind, GeneratorResult, GeneratorSummary } from "../types";
import {
  attributeName,
  DjangoField,
  DjangoModel,
  DjangoRef,
  GENERATED_MARKER,
  renderApi,
  renderApps,
  renderErrors,
  renderInit,
  renderIntegrationTest,
  renderMigration,
  renderModel,
  renderRepositories,
  renderSerializers,
  renderServices,
  renderUnitTest,
  renderUrls,
  renderViews,
} from "./files";
import { PythonTools, pythonTools } from "./tools";

export interface DjangoGeneratorOptions extends GeneratorOptions {
  python?: PythonTools;
}

/** Whether a generator runs on a Django project (the record's stack). */
export function isDjango(project: GeneratorProject): boolean {
  return project.record.architecture === "server" && project.record.stack === "django";
}

/** The tool the project is installed and run with. */
const toolOf = ({ record }: GeneratorProject): PythonTool | undefined => (record.architecture === "server" ? record.pythonTool : undefined);

/** What the generators write, for the project's API prefix and its tool. */
const changesFor = (project: GeneratorProject): ChangeSet => new ChangeSet(project.root, (text) => forPythonTool(project.served(text), toolOf(project), "generated.py"));

const SETTINGS = "config/settings/base.py";
const ROOT_URLS = "config/urls.py";
const CORE_MIGRATIONS = "core/migrations";

async function listDirectory(directory: string): Promise<string[]> {
  try {
    return (await readdir(directory)).sort();
  } catch {
    return [];
  }
}

/** The numbered migrations of an app folder, sorted: ["0001_initial", "0002_add_status"]. */
async function migrationsOf(changes: ChangeSet, folder: string): Promise<string[]> {
  const pending = (await listDirectory(changes.absolute(folder))).filter((name) => /^\d{4}_\w+\.py$/.test(name));
  return pending.map((name) => name.replace(/\.py$/, "")).sort();
}

/** Inserts lines before an anchor, at the anchor's indentation. */
async function wire(changes: ChangeSet, file: string, anchor: string, lines: string[], why: string): Promise<void> {
  const contents = await changes.require(file, why);
  const pad = anchorIndent(contents, anchor);
  await changes.update(file, insertAtAnchor(contents, anchor, changes.rendered(lines.map((line) => (line ? `${pad}${line}` : line)).join("\n")), file));
}

/** Writes the change set, formats the Python it wrote and regenerates the OpenAPI document. */
async function finishDjango(
  generator: GeneratorKind,
  project: GeneratorProject,
  changes: ChangeSet,
  options: DjangoGeneratorOptions,
  details: { module: string | null; summary: Partial<GeneratorSummary>; notes: string[]; nextSteps: string[]; schema: boolean },
): Promise<GeneratorResult> {
  const openapi = project.path(project.openapi);
  const list: GeneratorChange[] = changes.changes();
  if (details.schema && !list.some((change) => change.path === openapi)) {
    list.push({ path: openapi, action: "update" });
    list.sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
  }
  const own = (text: string) => forPythonTool(text, toolOf(project));
  const result: GeneratorResult = {
    ok: true,
    generator,
    status: options.dryRun ? "dry-run" : "written",
    root: project.root,
    module: details.module,
    summary: { routes: [], model: null, migration: null, job: null, functions: [], ...details.summary },
    changes: list,
    notes: options.dryRun && details.schema
      ? [...details.notes, own(`--dry-run does not run pdm run schema, so ${openapi} is listed without its new operations.`)]
      : details.notes,
    nextSteps: details.nextSteps.map(own),
  };
  if (options.dryRun) return result;
  await changes.apply();
  const tools = options.python ?? pythonTools(toolOf(project));
  const python = list
    .filter((change) => change.path.endsWith(".py"))
    .map((change) => path.relative(project.backendDir, path.join(project.root, ...change.path.split("/"))).split(path.sep).join("/"));
  try {
    await tools.format(project.backendDir, python);
    if (details.schema) await tools.schema(project.backendDir);
  } catch (error) {
    throw new DjangoPostError(result, project, error, details.schema);
  }
  // The frontend's typed client follows the regenerated schema (full-stack projects).
  await refreshTypedClient(project, result);
  return result;
}

/** The files were written, but formatting them or regenerating the schema failed. Exit code 5. */
export class DjangoPostError extends GeneratorPostError {
  constructor(result: GeneratorResult, project: GeneratorProject, cause: unknown, schema: boolean) {
    super(result, project, cause);
    const prefix = project.record.root ? `cd ${project.record.root} && ` : "";
    this.message = forPythonTool(
      `The ${result.generator} was written, but ${schema ? "formatting it or regenerating openapi/openapi.yaml" : "formatting it"} failed: ${cause instanceof Error ? cause.message : String(cause)}\n` +
      `The changes were kept. Finish with: ${prefix}pdm install && pdm run ruff format .${schema ? " && pdm run schema" : ""}`, toolOf(project));
  }
}

function modelOf(feature: string, fields: DjangoField[]): DjangoModel {
  const names = resourceNames(feature);
  return { names, fields, table: feature, index: `${feature.slice(0, 20)}_page_idx` };
}

/** Required values a generated model can be created with, read from its models.py; null when unknown. */
function fixtureOf(models: string): Array<[string, string]> | null {
  const values: Array<[string, string]> = [];
  for (const line of models.split("\n")) {
    const match = /^ {4}([a-z_][a-z0-9_]*) = models\.(\w+)\((.*)\)$/.exec(line);
    if (!match) continue;
    const [, name, kind, args] = match;
    if (["id", "created_at", "updated_at"].includes(name) || /null=True/.test(args)) continue;
    const value = { CharField: '"fixture"', TextField: '"fixture"', IntegerField: "1", FloatField: "1.5", BooleanField: "True", DateTimeField: "\"2026-01-01T00:00:00Z\"", UUIDField: "\"00000000-0000-0000-0000-000000000001\"" }[kind];
    if (!value) return null;
    values.push([name, value]);
  }
  return values;
}

/** The name of a feature's model: of several, the one that is called like the feature. */
function modelIn(models: string, target: string): string | undefined {
  const names = [...models.matchAll(/^class (\w+)\((?![^)]*(?:Choices|Enum|Manager|QuerySet)\b)[^)]*\):(?!(?:\n(?: [^\n]*)?)*?\n {8}abstract = True)/gm)].map((match) => match[1]);
  return names.find((name) => name === resourceNames(target).model || name.toLowerCase() === target.replace(/_/g, "")) ?? /^class (\w+)\(models\.Model\):/m.exec(models)?.[1] ?? names[0];
}

/** Whether the rows of a model have a number as their key. An adopted model may have its key from a base class of the project. */
async function countsRows(project: GeneratorProject, changes: ChangeSet, models: string, model: string, depth = 0): Promise<boolean> {
  const [, bases, body] = new RegExp(`^class ${model}\\(([^)]*)\\):((?:\\n(?:[ \\t][^\\n]*)?)*)`, "m").exec(models) ?? [];
  if (body === undefined) return true;
  const key = /^ +\w+(?: *:[^=\n]*)? = (?:models\.)?(\w+)\((?:[^()]|\((?:[^()]|\([^()]*\))*\))*?\bprimary_key=True/m.exec(body)?.[1];
  if (key) return key !== "UUIDField";
  for (const base of bases.split(",").map((name) => name.trim().split(".").pop()!)) {
    const own = new RegExp(`^class ${base}\\(`, "m").test(models);
    const module = new RegExp(`^from ([\\w.]+) import (?:\\([^)]*|[^\\n]*)\\b${base}\\b`, "m").exec(models)?.[1];
    const text = own ? models : module && !module.startsWith(".") ? await changes.read(project.path(`${module.split(".").join("/")}.py`)) : undefined;
    if (text !== undefined && depth < 5 && !(await countsRows(project, changes, text, base, depth + 1))) return false;
  }
  return true;
}

async function resolveRefs(project: GeneratorProject, changes: ChangeSet, feature: string, specs: FieldSpec[]): Promise<DjangoField[]> {
  const fields: DjangoField[] = [];
  for (const spec of specs) {
    const attribute = attributeName(spec);
    if (spec.type !== "ref") {
      fields.push({ ...spec, attribute });
      continue;
    }
    const target = spec.target!;
    const sameTarget = specs.filter((other) => other.type === "ref" && other.target === target).length;
    const relatedName = sameTarget > 1 ? `${feature}_as_${attribute}` : feature;
    if (target === feature) {
      throw new GeneratorError("usage", `${spec.name}:ref(${target}) points the resource at itself; the Django generator does not write self-references yet. Add the field by hand after generating.`);
    }
    if (target === "users" || target === "user") {
      fields.push({ ...spec, attribute, ref: { kind: "user", field: attribute, relatedName } });
      continue;
    }
    const modelsFile = project.path(`${project.modulesRoot}/${target}/models.py`);
    const models = await changes.read(modelsFile);
    if (models === undefined) {
      throw new GeneratorError(
        "usage",
        `${spec.name}:ref(${target}) points at ${target}, but there is no ${modelsFile}. Create it first: praxiflow add resource ${target} (users means the project's user model).`,
      );
    }
    const modelName = modelIn(models, target);
    if (!modelName) throw new GeneratorError("usage", `${spec.name}:ref(${target}): ${modelsFile} has no model class to reference.`);
    const migrations = await migrationsOf(changes, project.path(`${project.modulesRoot}/${target}/migrations`));
    if (!migrations.length) throw new GeneratorError("usage", `${spec.name}:ref(${target}): ${target} has no migrations yet; run its migration first.`);
    // An app that was adopted may be called something else than its folder.
    const label = /^\s+label\s*=\s*["'](\w+)["']/m.exec((await changes.read(project.path(`${project.modulesRoot}/${target}/apps.py`))) ?? "")?.[1];
    const ref: DjangoRef = {
      kind: "resource",
      app: label ?? target,
      folder: target,
      counts: await countsRows(project, changes, models, modelName),
      model: modelName,
      migration: migrations[migrations.length - 1],
      field: attribute,
      relatedName,
      fixture: models.includes(GENERATED_MARKER.slice(2)) ? fixtureOf(models) : null,
    };
    fields.push({ ...spec, attribute, ref });
  }
  const taken = new Set(["id", "created_at", "updated_at"]);
  for (const field of fields) {
    if (taken.has(field.attribute)) throw new GeneratorError("usage", `Field "${field.name}" would be stored as ${field.attribute}, which another field or the table already uses. Rename it.`);
    taken.add(field.attribute);
  }
  return fields;
}

export async function generateDjangoResource(project: GeneratorProject, name: string, options: DjangoGeneratorOptions & { fields?: string }): Promise<GeneratorResult> {
  const feature = checkFeatureName(name);
  const changes = changesFor(project);
  const moduleDir = `${project.modulesRoot}/${feature}`;
  if (project.features.includes(feature)) {
    throw alreadyExists(project.path(moduleDir), `A resource is generated once; add a route to it with: praxiflow add endpoint ${feature} <METHOD> <path>.`);
  }
  if (["auth", "core", "config", "example", "notifications", "admin", "contenttypes", "sessions", "messages", "staticfiles", "sites"].includes(feature)) {
    throw new GeneratorError("usage", `"${feature}" is the label of an app this project already has (or Django's own). Choose another resource name.`);
  }
  const fields = await resolveRefs(project, changes, feature, parseFields(options.fields));
  const model = modelOf(feature, fields);
  const { names } = model;

  const settings = project.path(SETTINGS);
  const settingsText = await changes.require(settings, "the resource generator adds the module to INSTALLED_APPS there");
  if (settingsText.includes(`"modules.${feature}"`)) throw alreadyExists(`"modules.${feature}" in ${settings}`, "Remove it, or choose another resource name.");
  await wire(changes, settings, "installed-apps", [`"modules.${feature}",`], "the resource generator adds the module to INSTALLED_APPS there");
  await wire(changes, project.path(ROOT_URLS), "routes", [`path("", include("modules.${feature}.urls")),`], "the resource generator mounts the module's urls.py there");

  const file = (relative: string) => project.path(`${moduleDir}/${relative}`);
  const generator = `praxiflow add resource ${feature}`;
  await changes.create(file("__init__.py"), renderInit(model));
  await changes.create(file("apps.py"), renderApps(model));
  await changes.create(file("api.py"), renderApi(model));
  await changes.create(file("models.py"), renderModel(model));
  await changes.create(file("migrations/__init__.py"), "");
  await changes.create(file("migrations/0001_initial.py"), renderMigration(model, generator));
  await changes.create(file("repositories.py"), renderRepositories(model));
  await changes.create(file("services.py"), renderServices(model));
  await changes.create(file("serializers.py"), renderSerializers(model));
  await changes.create(file("errors.py"), renderErrors(model));
  await changes.create(file("views.py"), renderViews(model));
  await changes.create(file("urls.py"), renderUrls(model));
  await changes.create(file("tests/__init__.py"), "");
  await changes.create(file(`tests/test_${feature}.py`), renderUnitTest(model));
  await changes.create(file(`tests/test_${feature}_api.py`), renderIntegrationTest(model, /^AUTH_USER_MODEL\s*=/m.test(settingsText)));

  const notes: string[] = [];
  await recordFeature(changes, project, feature, notes);
  const collection = `${project.apiPrefix}/${names.segment}`;
  const commands = project.record.commands;
  return finishDjango("resource", project, changes, options, {
    module: feature,
    summary: {
      routes: [`GET ${collection}`, `POST ${collection}`, `GET ${collection}/{id}`, `PATCH ${collection}/{id}`, `DELETE ${collection}/{id}`],
      model: names.model,
      migration: file("migrations/0001_initial.py"),
    },
    notes,
    nextSteps: [
      `Apply the migration to the database at DATABASE_URL: ${commands.migrate ?? "pdm run migrate"}`,
      `Write the business rules in ${file("services.py")}; openapi/openapi.yaml follows the views (pdm run schema).`,
      `Check the project: ${commands.verify}`,
    ],
    schema: true,
  });
}

/** <str:id>-style Django route for /orders/{id}/cancel. */
function djangoRoute(route: EndpointRoute): string {
  return `api/v1/${route.segments.map((segment) => (typeof segment === "string" ? segment : `<str:${snakeCase(segment.param)}>`)).join("/")}`;
}

const WITH_BODY = new Set(["POST", "PUT", "PATCH"]);

export async function generateDjangoEndpoint(project: GeneratorProject, module: string, method: string, routePath: string, options: DjangoGeneratorOptions): Promise<GeneratorResult> {
  const feature = checkFeatureName(module, "module");
  const route = parseEndpoint(method, routePath, project.apiPrefix);
  if (!project.features.includes(feature)) {
    throw new GeneratorError(
      "usage",
      `There is no module ${feature} in ${project.path(project.modulesRoot)}${project.features.length ? ` (modules: ${project.features.join(", ")})` : ""}. Create it with: praxiflow add resource ${feature}`,
    );
  }
  const changes = changesFor(project);
  const moduleDir = `${project.modulesRoot}/${feature}`;
  const file = (name: string) => project.path(`${moduleDir}/${name}`);
  const op = operationName(route);
  const Op = pascalCase(op);
  const fn = snakeCase(op);
  const params = route.segments.filter((segment): segment is { param: string } => typeof segment !== "string").map((segment) => snakeCase(segment.param));
  const body = WITH_BODY.has(route.method);
  const apiPath = openapiPath(route);

  const anchors: Array<[string, string]> = [[file("views.py"), "endpoints"], [file("urls.py"), "routes"], [file("services.py"), "service"], [file("serializers.py"), "schemas"]];
  const missing: string[] = [];
  for (const [path, anchor] of anchors) {
    const text = await changes.read(path);
    if (text === undefined) missing.push(`${path} (missing)`);
    else if (!hasAnchor(text, anchor)) missing.push(`${path} (@praxis:${anchor})`);
  }
  if (missing.length) {
    throw new GeneratorError(
      "missing_anchor",
      `The endpoint generator wires into modules the resource generator wrote, and ${feature} lacks: ${missing.join(", ")}. Add the anchor comments where the generated code goes, or write the view by hand. Nothing was written.`,
    );
  }
  const urls = await changes.read(file("urls.py"));
  const django = djangoRoute(route);
  if (urls!.includes(`path("${project.served(django)}",`)) throw alreadyExists(`The route ${project.served(django)} in ${file("urls.py")}`, "Add the method to its view by hand.");
  const views = await changes.read(file("views.py"));
  if (views!.includes(`class ${Op}View(`)) throw alreadyExists(`class ${Op}View in ${file("views.py")}`, "Choose another path.");

  const signature = ["request: Request", ...params.map((param) => `${param}: str`)].join(", ");
  const serviceArgs = params.join(", ");
  await wire(changes, file("serializers.py"), "schemas", [
    `class ${Op}Request(serializers.Serializer[Any]):`,
    `    """The body of ${route.method} ${apiPath}; add its fields here."""`,
    "",
    "",
    `class ${Op}Response(serializers.Serializer[Any]):`,
    `    """What ${route.method} ${apiPath} answers."""`,
    "",
    "    ok = serializers.BooleanField()",
    "",
    "",
  ].filter((line, index) => body || index > 3), "the endpoint generator adds its serializers there");
  await wire(changes, file("services.py"), "service", [
    `def ${fn}(${[...params.map((param) => `${param}: str`), ...(body ? ["data: dict[str, Any]"] : [])].join(", ")}) -> dict[str, bool]:`,
    `    """${route.method} ${apiPath}: write the business rule here."""`,
    "    return {\"ok\": True}",
    "",
    "",
  ], "the endpoint generator adds its service function there");
  const viewLines = [
    `class ${Op}View(APIView):`,
    `    @extend_schema(operation_id="${op}", tags=["${resourceNames(feature).segment}"], ${body ? `request=serializers.${Op}Request, ` : ""}responses={200: serializers.${Op}Response})`,
    `    def ${route.method.toLowerCase()}(self, ${signature}) -> Response:`,
    ...(body
      ? [`        body = serializers.${Op}Request(data=request.data)`, "        body.is_valid(raise_exception=True)", `        return Response(services.${fn}(${[serviceArgs, "dict(body.validated_data)"].filter(Boolean).join(", ")}))`]
      : [`        return Response(services.${fn}(${serviceArgs}))`]),
    "",
    "",
  ];
  await wire(changes, file("views.py"), "endpoints", viewLines, "the endpoint generator adds its view there");
  await wire(changes, file("urls.py"), "routes", [`path("${django}", views.${Op}View.as_view(), name="${op}"),`], "the endpoint generator adds its route there");
  const testFile = file(`tests/test_${fn}.py`);
  const samplePath = `/${django.replace(/<str:[a-z0-9_]+>/g, "sample")}`;
  await changes.create(testFile, [
    `"""${route.method} ${apiPath}."""`,
    "",
    "from django.urls import resolve",
    "",
    `from modules.${feature} import services`,
    "",
    "",
    `def test_${fn}_is_routed() -> None:`,
    `    assert resolve("${samplePath}").url_name == "${op}"`,
    "",
    "",
    `def test_${fn}_service() -> None:`,
    `    assert services.${fn}(${[...params.map(() => '"sample"'), ...(body ? ["{}"] : [])].join(", ")}) == {"ok": True}`,
    "",
  ].join("\n"));
  return finishDjango("endpoint", project, changes, options, {
    module: feature,
    summary: { routes: [`${route.method} ${project.served(apiPath)}`] },
    notes: [],
    nextSteps: [
      `Write the rule in ${file("services.py")} (${fn}) and the body fields in ${file("serializers.py")} (${Op}Request).`,
      `Check the project: ${project.record.commands.verify}`,
    ],
    schema: true,
  });
}

/** "0 3 * * *" -> crontab(minute="0", hour="3", ...). */
function crontab(schedule: string): string {
  const [minute, hour, day, month, weekday] = schedule.split(" ");
  return `__import__("celery.schedules", fromlist=["crontab"]).crontab(minute="${minute}", hour="${hour}", day_of_month="${day}", month_of_year="${month}", day_of_week="${weekday}")`;
}

export async function generateDjangoJob(project: GeneratorProject, module: string, name: string, schedule: string | undefined, options: DjangoGeneratorOptions): Promise<GeneratorResult> {
  const feature = checkFeatureName(module, "module");
  const job = checkJobName(name);
  const changes = changesFor(project);
  const file = (relative: string) => project.path(`${project.modulesRoot}/${feature}/${relative}`);
  if (!project.features.includes(feature)) {
    throw new GeneratorError(
      "usage",
      `There is no module ${feature} in ${project.path(project.modulesRoot)}${project.features.length ? ` (modules: ${project.features.join(", ")})` : ""}. Create it with: praxiflow add resource ${feature}`,
    );
  }
  const fn = snakeCase(job);
  const taskName = `${feature}.${fn}`;
  const tasksFile = file("tasks.py");
  const existing = await changes.read(tasksFile);
  if (existing?.includes(`name="${taskName}"`)) throw alreadyExists(`The task ${taskName} in ${tasksFile}`, "Choose another job name.");
  const task = [
    `@shared_task(name="${taskName}", acks_late=True, autoretry_for=(Exception,), retry_backoff=True, max_retries=5)  # type: ignore[misc]`,
    `def ${fn}() -> str:`,
    `    """The ${taskName} job${schedule ? ` (${schedule}, UTC)` : ""}: make it idempotent; it can run twice."""`,
    '    return "done"',
    "",
    "",
  ];
  if (existing === undefined) {
    await changes.create(tasksFile, [
      `"""Background tasks ${feature} owns; the Celery worker runs them (autodiscovered from INSTALLED_APPS)."""`,
      "",
      "from celery import shared_task",
      "",
      "",
      ...task,
      "# @praxis:jobs",
      "",
    ].join("\n"));
  } else if (hasAnchor(existing, "jobs")) {
    await wire(changes, tasksFile, "jobs", task, "the job generator adds its task there");
  } else {
    throw new GeneratorError("missing_anchor", `${tasksFile} has no @praxis:jobs anchor; add the line "# @praxis:jobs" where generated tasks go. Nothing was written.`);
  }
  if (schedule) {
    await wire(changes, project.path(SETTINGS), "settings", [`CELERY_BEAT_SCHEDULE["${taskName}"] = {"task": "${taskName}", "schedule": ${crontab(schedule)}}`], "the job generator adds its schedule to CELERY_BEAT_SCHEDULE there");
  }
  await changes.create(file(`tests/test_${fn}_job.py`), [
    `"""The ${taskName} job."""`,
    "",
    `from modules.${feature}.tasks import ${fn}`,
    "",
    "",
    `def test_${fn}_runs() -> None:`,
    `    assert ${fn}.name == "${taskName}"`,
    `    assert ${fn}.run() == "done"`,
    "",
  ].join("\n"));
  return finishDjango("job", project, changes, options, {
    module: feature,
    summary: { job: taskName },
    notes: [],
    nextSteps: [
      `Write the job in ${tasksFile} (${fn}); queue it with ${fn}.delay() from a service.`,
      `Check the project: ${project.record.commands.verify}`,
    ],
    schema: false,
  });
}

export async function generateDjangoMigration(project: GeneratorProject, name: string, options: DjangoGeneratorOptions): Promise<GeneratorResult> {
  const migration = checkMigrationName(name);
  const changes = changesFor(project);
  const folder = project.path(CORE_MIGRATIONS);
  const existing = await migrationsOf(changes, folder);
  const reused = existing.find((item) => item.replace(/^\d{4}_/, "") === migration);
  if (reused) throw alreadyExists(`${folder}/${reused}.py`, "A migration name is used once; choose another name for a new migration.");
  const latest = existing[existing.length - 1];
  const number = String((latest ? Number(latest.slice(0, 4)) : 0) + 1).padStart(4, "0");
  const target = `${folder}/${number}_${migration}.py`;
  const migrate = project.record.commands.migrate ?? "pdm run migrate";
  await changes.create(target, [
    `"""Migration ${migration}, written by praxiflow add migration.`,
    "",
    "Write the operations below (migrations.RunSQL for SQL). Migrations run in order, once each, with:",
    `    ${migrate}`,
    "Never edit a migration that may have been applied somewhere: add a new one. Model changes belong",
    "in the owning module's migrations (python manage.py makemigrations <module>).",
    '"""',
    "",
    "from django.db import migrations",
    "",
    "",
    "class Migration(migrations.Migration):",
    `    dependencies = [${latest ? `("core", "${latest}")` : ""}]`,
    "",
    "    operations: list[migrations.operations.base.Operation] = []",
    "",
  ].join("\n"));
  return finishDjango("migration", project, changes, options, {
    module: null,
    summary: { migration: target },
    notes: [],
    nextSteps: [`Write the operations in ${target}.`, `Apply it: ${migrate}`, `Check the project: ${project.record.commands.verify}`],
    schema: false,
  });
}
