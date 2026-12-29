import { ChangeSet, hasAnchor, insertAtAnchor } from "./changes";
import { Fixture, ModulePaths, renderErrors, renderIndex, renderIntegrationTest, renderPrismaModel, renderRepository, renderRoutes, renderSchemas, renderService, renderUnitTest } from "./express/resourceFiles";
import { RefTarget, ResolvedField, ResourceModel } from "./express/model";
import { componentNames, operationIds, pathItems, pathShape, requireComponents, resourcePaths, resourceSchemas } from "./express/openapi";
import { FieldSpec, parseFields, relationFieldName } from "./fields";
import { camelCase, checkFeatureName, kebabCase, pascalCase, resourceNames, ResourceNames } from "./names";
import { addBackRelation, findReferencedModel, idColumn, isScalarType, migrationsNamed, nextMigrationTimestamp, parsePrismaModels, PrismaModel, generatorClock } from "./prisma";
import { ginResource } from "./gin";
import { folders, GeneratorProject, isConvexProject, loadGeneratorProject } from "./project";
import { generateConvexResource } from "./convex/generate";
import { recordFeature } from "./record";
import { alreadyExists, anchorFile, finish, GeneratorOptions, importPath, layerFolder, wireAt } from "./shared";
import { defaultPrismaTools, migrateDiffOrError } from "./tools";
import { generateDjangoResource, isDjango } from "./django";
import { isSupabaseProject } from "./supabase/project";
import { GeneratorError, GeneratorResult } from "./types";

export interface ResourceOptions extends GeneratorOptions {
  /** --fields: "title:string,price:int,ownerId:ref(users)". */
  fields?: string;
}

/**
 * `praxiflow add resource <name> [--fields …]` on Express: a feature module
 * (index, routes, service, repository, schemas, errors and a unit test), an
 * integration test against PostgreSQL, the Prisma model and its migration
 * (from `prisma migrate diff`), the OpenAPI paths and schemas, the router
 * registration and the record's features, then the agent files.
 */
export async function generateResource(name: string, options: ResourceOptions = {}): Promise<GeneratorResult> {
  if (await isSupabaseProject(options.cwd ?? process.cwd())) {
    return (await import("./supabase/generators")).generateSupabaseResource(name, options);
  }
  const project = await loadGeneratorProject(options.cwd ?? process.cwd(), "resource");
  if (isDjango(project)) return generateDjangoResource(project, name, options);
  if (isConvexProject(project)) return generateConvexResource(project, name, options);
  const feature = checkFeatureName(name);
  const names = resourceNames(feature);
  const specs = parseFields(options.fields);
  if (project.record.architecture === "server" && project.record.stack === "gin") return ginResource(project, feature, specs, options);
  const changes = new ChangeSet(project.root, project.served);
  const notes: string[] = [];
  const moduleDir = `${project.modulesRoot}/${feature}`;
  if (project.features.includes(feature)) {
    throw alreadyExists(
      project.path(moduleDir),
      `A resource is generated once; add a route to it with: praxiflow add endpoint ${feature} <METHOD> <path>.`,
    );
  }

  // The model and its relations.
  const schemaFile = project.path(project.schema);
  const before = await changes.require(schemaFile, "the resource generator adds its model there");
  if (!hasAnchor(before, "models")) {
    insertAtAnchor(before, "models", "", schemaFile);
  }
  const models = parsePrismaModels(before);
  const clash = models.find((model) => model.name === names.model || model.table === feature);
  if (clash) {
    throw alreadyExists(
      `Model ${clash.name} (table ${clash.table}) in ${schemaFile}`,
      `Choose another resource name, or remove the model first.`,
    );
  }
  const fields = resolveRefs(specs, names, models, schemaFile);
  const model: ResourceModel = { names, fields };
  const selfRows = fields
    .filter((field) => field.ref?.self)
    .map((field): [string, string, string] => [field.ref!.backField, `${names.model}[]`, `@relation("${field.ref!.relationName}")`]);
  let after = before;
  for (const field of fields) {
    if (!field.ref || field.ref.self) continue;
    const target = parsePrismaModels(after).find((item) => item.name === field.ref!.model)!;
    after = addBackRelation(after, target, [field.ref.backField, `${names.model}[]`, `@relation("${field.ref.relationName}")`]);
  }
  after = `${after.replace(/\n*$/, "\n")}\n${renderPrismaModel(model, selfRows)}\n`;
  await changes.update(schemaFile, after);

  // The migration.
  const migrationsDir = project.path(project.migrations);
  const existing = await folders(changes.absolute(migrationsDir));
  const migrationName = `create_${feature}`;
  const reused = migrationsNamed(existing, migrationName);
  if (reused.length) {
    throw alreadyExists(`${migrationsDir}/${reused[0]}`, "Remove it, or choose another resource name.");
  }
  const migrationFolder = `${migrationsDir}/${nextMigrationTimestamp(existing, options.now ?? generatorClock())}_${migrationName}`;
  const migrationFile = `${migrationFolder}/migration.sql`;
  const header = [
    `-- praxiflow add resource ${feature}: the ${feature} table (model ${names.model} in ${project.schema}).`,
    `-- Written by prisma migrate diff. Apply it with: ${project.record.commands.migrate ?? "prisma migrate deploy"}`,
    "",
    "",
  ].join("\n");
  if (options.dryRun) {
    await changes.create(migrationFile, header);
  } else {
    const sql = await migrateDiffOrError(options.prisma ?? defaultPrismaTools, { backendDir: project.backendDir, from: before, to: after, schemaFile });
    await changes.create(migrationFile, `${header}${sql.replace(/\n*$/, "\n")}`);
  }

  // The OpenAPI document.
  const openapiFile = project.path(project.openapi);
  const document = await changes.require(openapiFile, "the resource generator adds its paths there");
  requireComponents(document, openapiFile);
  const collection = `${project.apiPrefix}/${names.segment}`;
  const taken = pathItems(document).find((item) => pathShape(item.path) === collection || pathShape(item.path) === `${collection}/{}`);
  if (taken) throw alreadyExists(`The path ${taken.path} in ${openapiFile}`, "Choose another resource name.");
  const schemaNames = [names.model, `${names.model}Create`, `${names.model}Update`, `${names.model}Page`];
  const components = componentNames(document);
  const takenSchema = schemaNames.find((schema) => components.has(`schemas/${schema}`));
  if (takenSchema) throw alreadyExists(`components/schemas/${takenSchema} in ${openapiFile}`, "Choose another resource name.");
  const ids = operationIds(document);
  const takenId = [`list${names.pluralPascal}`, `create${names.model}`, `get${names.model}`, `update${names.model}`, `delete${names.model}`].find((id) => ids.has(id));
  if (takenId) throw alreadyExists(`operationId ${takenId} in ${openapiFile}`, "Choose another resource name.");
  let openapi = insertAtAnchor(document, "openapi-paths", project.served(resourcePaths(model)), openapiFile);
  openapi = insertAtAnchor(openapi, "openapi-schemas", resourceSchemas(model), openapiFile);
  await changes.update(openapiFile, openapi);

  // The router registration.
  const routerFile = anchorFile(project, "routes", "src/http/router.ts");
  const routerPath = project.path(routerFile);
  const why = "the resource generator mounts the module's router there";
  await wireAt(changes, routerPath, "imports", [`import { create${names.pluralPascal}Router } from "${importPath(routerFile, `${moduleDir}/index.js`)}";`], why);
  await wireAt(changes, routerPath, "routes", [`router.use(create${names.pluralPascal}Router(deps));`], why);

  // The module and its tests.
  const httpDir = layerFolder(project, "http", "src/http");
  const platformDir = layerFolder(project, "platform", "src/platform");
  const testSupport = "test/support/app.ts";
  const integrationSupport = "test/integration/support.ts";
  await changes.require(project.path(testSupport), "the generated tests import buildApp and withServer from it");
  await changes.require(project.path(integrationSupport), "the generated integration test connects through it");
  const paths: ModulePaths = {
    http: importPath(`${moduleDir}/index.ts`, httpDir),
    platform: importPath(`${moduleDir}/index.ts`, platformDir),
    testSupport: importPath(`${moduleDir}/index.ts`, testSupport.replace(/\.ts$/, ".js")),
  };
  const integrationFile = `test/integration/${feature}.test.ts`;
  const file = (name: string) => project.path(`${moduleDir}/${name}`);
  await changes.create(file("index.ts"), renderIndex(model));
  // An adopted project may not mind a trailing slash or the letter case; src/http/router.ts says so.
  const matching = /\bRouter\(\s*(\{[^}]*\})?\s*\)/.exec(await changes.require(routerPath, why));
  await changes.create(file("routes.ts"), renderRoutes(model, paths, matching ? matching[1] ?? "" : undefined));
  await changes.create(file("service.ts"), renderService(model, paths));
  await changes.create(file("repository.ts"), renderRepository(model, paths, project.schema));
  await changes.create(file("schemas.ts"), renderSchemas(model, project.openapi));
  await changes.create(file("errors.ts"), renderErrors(model, paths));
  await changes.create(file(`${feature}.test.ts`), renderUnitTest(model, paths, integrationFile));
  await changes.create(project.path(integrationFile), renderIntegrationTest(model, await integrationOptions(project, changes, model, models, document)));

  await recordFeature(changes, project, feature, notes);

  const commands = project.record.commands;
  return finish("resource", project, changes, options, {
    module: feature,
    summary: {
      routes: [
        `GET ${collection}`,
        `POST ${collection}`,
        `GET ${collection}/{id}`,
        `PATCH ${collection}/{id}`,
        `DELETE ${collection}/{id}`,
      ],
      model: names.model,
      migration: migrationFolder,
    },
    notes: options.dryRun
      ? [...notes, `--dry-run does not run prisma migrate diff, so ${migrationFile} is listed without its SQL.`]
      : notes,
    nextSteps: [
      `Apply the migration to the database at DATABASE_URL: ${commands.migrate ?? "prisma migrate deploy"}`,
      `Write the business rules in ${project.path(`${moduleDir}/service.ts`)}; keep ${openapiFile} in step with the routes.`,
      `Check the project: ${commands.verify}`,
    ],
    regenerateClient: true,
  });
}

/** Resolves each ref(<resource>) to the model it points at, and names the relation on both sides. */
function resolveRefs(specs: FieldSpec[], names: ResourceNames, models: PrismaModel[], schemaFile: string): ResolvedField[] {
  const ownFields = new Set(["id", "createdAt", "updatedAt", ...specs.map((spec) => spec.name), ...specs.filter((spec) => spec.type === "ref").map(relationFieldName)]);
  const backFields = new Map<string, Set<string>>();
  return specs.map((spec): ResolvedField => {
    if (spec.type !== "ref") return spec;
    const relationField = relationFieldName(spec);
    const relationName = `${names.model}${pascalCase(relationField)}`;
    const sameTarget = specs.filter((other) => other.type === "ref" && other.target === spec.target).length;
    const backField = sameTarget > 1 ? `${names.pluralCamel}As${pascalCase(relationField)}` : names.pluralCamel;
    const targetNames = resourceNames(/^[a-z][a-z0-9_]*$/.test(spec.target!) ? spec.target! : spec.target!.toLowerCase());
    if (spec.target === names.feature) {
      if (!spec.optional) {
        throw new GeneratorError(
          "usage",
          `${spec.name}:ref(${spec.target}) makes every ${names.label} require another ${names.label}, so the first one could never be created. Make it optional: ${spec.name}:ref(${spec.target})?`,
        );
      }
      if (ownFields.has(backField)) {
        throw new GeneratorError("usage", `${spec.name}:ref(${spec.target}) needs a field named ${backField} for the other side of the relation, which another field uses. Rename that field.`);
      }
      ownFields.add(backField);
      const ref: RefTarget = {
        model: names.model,
        delegate: names.delegate,
        table: names.feature,
        id: { field: "id", type: "String", native: "@db.Uuid", uuid: true },
        relationField,
        relationName,
        backField,
        label: names.label,
        self: true,
      };
      return { ...spec, ref };
    }
    const target = findReferencedModel(models, spec.target!, targetNames.model);
    if (!target) {
      throw new GeneratorError(
        "usage",
        `${spec.name}:ref(${spec.target}) points at ${spec.target}, but ${schemaFile} has no model for it (no table ${spec.target}, no model ${targetNames.model}). Create it first: praxiflow add resource ${spec.target}`,
      );
    }
    const id = idColumn(target);
    if (!id) {
      throw new GeneratorError("usage", `${spec.name}:ref(${spec.target}): model ${target.name} has no single String or Int @id column to reference.`);
    }
    const used = backFields.get(target.name) ?? new Set(target.fields.map((field) => field.name));
    if (used.has(backField)) {
      throw new GeneratorError(
        "conflict",
        `${spec.name}:ref(${spec.target}) needs a back-relation field ${backField} on model ${target.name}, which already has one with that name. Nothing was written.`,
      );
    }
    used.add(backField);
    backFields.set(target.name, used);
    const label = resourceNames(target.table).label;
    return {
      ...spec,
      ref: { model: target.name, delegate: camelCase(target.name), table: target.table, id, relationField, relationName, backField, label, self: false },
    };
  });
}

const ENUM_BLOCK = /^enum\s+([A-Za-z][A-Za-z0-9_]*)\s*\{([^}]*)\}/gm;

function enumValues(schema: string): Map<string, string> {
  const values = new Map<string, string>();
  ENUM_BLOCK.lastIndex = 0;
  for (let match = ENUM_BLOCK.exec(schema); match; match = ENUM_BLOCK.exec(schema)) {
    const first = match[2].split("\n").map((line) => line.trim()).find((line) => /^[A-Za-z_][A-Za-z0-9_]*/.test(line) && !line.startsWith("//"));
    if (first) values.set(match[1], /^[A-Za-z_][A-Za-z0-9_]*/.exec(first)![0]);
  }
  return values;
}

/**
 * The rows the integration test creates first so every ref has a row to
 * point at, deepest first, from the models' required columns. null when a
 * required column has a type the test cannot fill (then the test checks
 * only what needs no row).
 */
function buildFixtures(models: PrismaModel[], schema: string, roots: string[]): Fixture[] | null {
  const enums = enumValues(schema);
  const fixtures: Fixture[] = [];
  const visit = (modelName: string, depth: number): string | null => {
    const existing = fixtures.find((fixture) => fixture.delegate === camelCase(modelName));
    if (existing) return existing.variable;
    if (depth > 4) return null;
    const model = models.find((item) => item.name === modelName);
    if (!model) return null;
    const foreignKeys = new Map<string, string>();
    for (const field of model.fields) {
      const relation = /@relation\([^)]*fields:\s*\[([^\]]+)\]/.exec(field.attributes);
      if (relation) for (const key of relation[1].split(",")) foreignKeys.set(key.trim(), field.type);
    }
    const data: Array<[string, string]> = [];
    for (const field of model.fields) {
      if (field.list || field.optional || /@default\(|@updatedAt/.test(field.attributes)) continue;
      if (!isScalarType(field.type) && !enums.has(field.type)) continue; // a relation field
      const target = foreignKeys.get(field.name);
      if (target) {
        if (target === modelName) return null;
        const variable = visit(target, depth + 1);
        if (!variable) return null;
        data.push([field.name, variable]);
        continue;
      }
      const value = fixtureValue(field.type, field.attributes, enums);
      if (value === null) return null;
      data.push([field.name, value]);
    }
    const variable = `${camelCase(modelName)}Id`;
    fixtures.push({ delegate: camelCase(modelName), variable, data });
    return variable;
  };
  for (const root of roots) if (visit(root, 0) === null) return null;
  return fixtures;
}

function fixtureValue(type: string, attributes: string, enums: Map<string, string>): string | null {
  if (enums.has(type)) return JSON.stringify(enums.get(type));
  switch (type) {
    case "String":
      return /@db\.Uuid\b/.test(attributes) ? "randomUUID()" : "`fixture-${randomUUID()}`";
    case "Int":
      return "1";
    case "BigInt":
      return "1n";
    case "Float":
      return "1.5";
    case "Decimal":
      return "\"1.5\"";
    case "Boolean":
      return "false";
    case "DateTime":
      return "new Date()";
    case "Json":
      return "{}";
    default:
      return null;
  }
}

async function integrationOptions(
  project: GeneratorProject,
  changes: ChangeSet,
  model: ResourceModel,
  models: PrismaModel[],
  document: string,
): Promise<{ fixtures: Fixture[] | null; refVariables: Record<string, string>; inUse: Array<{ field: string; url: string; code: string }> }> {
  const refs = model.fields.filter((field) => field.ref);
  const external = refs.filter((field) => !field.ref!.self);
  const schema = await changes.read(project.path(project.schema)) ?? "";
  const fixtures = buildFixtures(models, schema, [...new Set(external.map((field) => field.ref!.model))]);
  const refVariables: Record<string, string> = {};
  for (const field of refs) {
    refVariables[field.name] = field.ref!.self ? "null" : `${camelCase(field.ref!.model)}Id`;
  }
  // A referenced resource the generator wrote has a DELETE route that answers 409 while rows reference it.
  const inUse: Array<{ field: string; url: string; code: string }> = [];
  for (const field of external) {
    if (field.optional) continue;
    const ref = field.ref!;
    const targetNames = resourceNames(ref.table);
    const url = `/api/v1/${kebabCase(ref.table)}`;
    const item = pathItems(document).find((entry) => pathShape(entry.path) === `${project.served(url)}/{}`);
    if (!item?.methods.includes("delete")) continue;
    const code = `${targetNames.singularSnake}_in_use`;
    const errors = await changes.read(project.path(`${project.modulesRoot}/${ref.table}/errors.ts`));
    if (!errors?.includes(`"${code}"`)) continue;
    if (inUse.some((check) => check.url === url)) continue;
    inUse.push({ field: field.name, url, code });
  }
  return { fixtures, refVariables, inUse };
}

