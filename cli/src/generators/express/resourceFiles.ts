import { alignFields } from "../prisma";
import { apiType, changedValue, prismaRows, recordType, ResolvedField, ResourceModel, sampleExpression, zodFor } from "./model";

/**
 * The files of a resource module on Express (spec 5.2), rendered from the
 * resource model. The shape follows the auth module server.express ships
 * (src/modules/auth): routes.ts → service.ts → repository.ts, zod schemas,
 * AppError subclasses, a public index.ts, and a test beside the module.
 *
 * Each file keeps @praxis: anchors where later generators insert code:
 * routes.ts (imports, endpoints), service.ts (imports, service),
 * schemas.ts (schemas), index.ts (exports).
 */

export interface ModulePaths {
  /** Relative import from a module file to src/http (../../http). */
  http: string;
  /** Relative import from a module file to src/platform (../../platform). */
  platform: string;
  /** Relative import from a module file to test/support/app.js. */
  testSupport: string;
}

const COMMENT_WIDTH = 78;

function columns(model: ResourceModel): string[] {
  return ["id", ...model.fields.map((field) => field.name), "createdAt", "updatedAt"];
}

function refFields(model: ResourceModel): ResolvedField[] {
  return model.fields.filter((field) => field.type === "ref");
}

function comment(lines: string[], indent = ""): string {
  return [`${indent}/**`, ...lines.map((line) => (line ? `${indent} * ${line}` : `${indent} *`)), `${indent} */`].join("\n");
}

/** Wraps prose to the comment width. */
function wrap(text: string, width = COMMENT_WIDTH - 3): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
    if (line && line.length + word.length + 1 > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

export function renderSchemas(model: ResourceModel, openapiFile: string): string {
  const { names, fields } = model;
  const M = names.model;
  const lower = names.delegate;
  const out: string[] = [];
  out.push('import { z } from "zod";', "");
  out.push(comment(wrap(
    `Request and response shapes of the ${names.feature} module. ${openapiFile} describes the same contract (${M}, ${M}Create, ${M}Update, ${M}Page): change both together.`,
  )), "");
  out.push(`/** The :id path parameter. */`);
  out.push(`export const ${lower}IdSchema = z.object({ id: z.uuid() });`, "");
  out.push(`/** The list cursor: the last row's createdAt and id (newest first). Clients treat it as opaque. */`);
  out.push(`export const ${lower}CursorSchema = z.object({ createdAt: z.iso.datetime(), id: z.uuid() });`);
  out.push(`export type ${M}Cursor = z.output<typeof ${lower}CursorSchema>;`, "");
  if (fields.length) {
    out.push("const fields = {");
    for (const field of fields) out.push(`  ${field.name}: ${zodFor(field)},`);
    out.push("};", "");
  }
  out.push(`/** POST body: every field; optional ones may be left out or null. Unknown fields are refused. */`);
  out.push(`export const create${M}Schema = z.strictObject({${fields.length ? "" : "});"}`);
  if (fields.length) {
    for (const field of fields) out.push(`  ${field.name}: fields.${field.name}${field.optional ? ".nullable().optional()" : ""},`);
    out.push("});");
  }
  out.push("");
  out.push(`/** PATCH body: any of the fields; null clears an optional one. */`);
  out.push(`export const update${M}Schema = z.strictObject({${fields.length ? "" : "});"}`);
  if (fields.length) {
    for (const field of fields) out.push(`  ${field.name}: fields.${field.name}${field.optional ? ".nullable()" : ""}.optional(),`);
    out.push("});");
  }
  out.push("");
  out.push(`export type Create${M}Input = z.output<typeof create${M}Schema>;`);
  out.push(`export type Update${M}Input = z.output<typeof update${M}Schema>;`, "");
  out.push(`/** ${names.label[0].toUpperCase()}${names.label.slice(1)}, as the API returns it. */`);
  out.push(`export interface ${M} {`);
  out.push("  id: string;");
  for (const field of fields) out.push(`  ${field.name}: ${apiType(field)};`);
  out.push("  createdAt: string;", "  updatedAt: string;", "}", "");
  out.push("// @praxis:schemas", "");
  return out.join("\n");
}

export function renderRepository(model: ResourceModel, paths: ModulePaths, schemaFile: string): string {
  const { names, fields } = model;
  const M = names.model;
  const lower = names.delegate;
  const out: string[] = [];
  out.push(`import type { Database } from "${paths.platform}/database.js";`);
  out.push(`import type { Create${M}Input, ${M}Cursor, Update${M}Input } from "./schemas.js";`);
  out.push("// @praxis:imports", "");
  out.push(comment(wrap(
    `Data access for ${names.labelPlural}: the only file of the ${names.feature} module that touches the database (the ${names.feature} table, model ${M} in ${schemaFile}).`,
  )), "");
  out.push("/** The database the module needs; src/http/router.ts passes the Prisma client. */");
  out.push(`export type ${names.pluralPascal}Database = Pick<Database, "${lower}">;`, "");
  out.push(`export interface ${M}Record {`);
  out.push("  id: string;");
  for (const field of fields) out.push(`  ${field.name}: ${recordType(field)};`);
  out.push("  createdAt: Date;", "  updatedAt: Date;", "}", "");
  out.push(comment([
    "Why a write did not happen: no row has the id (not_found), a reference",
    "names no row (missing_reference), or other rows still reference this one",
    "(referenced).",
  ]));
  out.push('export type WriteRefusal = "not_found" | "missing_reference" | "referenced";', "");
  out.push(`const COLUMNS = { ${columns(model).map((column) => `${column}: true`).join(", ")} } as const;`, "");
  out.push(`export function create${names.pluralPascal}Repository(db: ${names.pluralPascal}Database) {`);
  out.push("  return {");
  out.push("    /** Newest first. Fetches limit + 1 rows: the extra one only says that another page follows. */");
  out.push(`    list(limit: number, cursor: ${M}Cursor | undefined): Promise<${M}Record[]> {`);
  out.push(`      return db.${lower}.findMany({`);
  out.push("        where: cursor");
  out.push("          ? { OR: [{ createdAt: { lt: new Date(cursor.createdAt) } }, { createdAt: new Date(cursor.createdAt), id: { lt: cursor.id } }] }");
  out.push("          : {},");
  out.push('        orderBy: [{ createdAt: "desc" }, { id: "desc" }],');
  out.push("        take: limit + 1,");
  out.push("        select: COLUMNS,");
  out.push("      });");
  out.push("    },", "");
  out.push(`    findById(id: string): Promise<${M}Record | null> {`);
  out.push(`      return db.${lower}.findUnique({ where: { id }, select: COLUMNS });`);
  out.push("    },", "");
  out.push(`    async create(input: Create${M}Input): Promise<${M}Record | WriteRefusal> {`);
  out.push("      try {");
  out.push(`        return await db.${lower}.create({ data: input, select: COLUMNS });`);
  out.push("      } catch (error) {");
  out.push('        return refusalOf(error, "write");');
  out.push("      }");
  out.push("    },", "");
  out.push(`    async update(id: string, input: Update${M}Input): Promise<${M}Record | WriteRefusal> {`);
  out.push("      try {");
  out.push(`        return await db.${lower}.update({ where: { id }, data: input, select: COLUMNS });`);
  out.push("      } catch (error) {");
  out.push('        return refusalOf(error, "write");');
  out.push("      }");
  out.push("    },", "");
  out.push("    /** Deletes the row: undefined when it is gone, else why it could not be deleted. */");
  out.push("    async remove(id: string): Promise<WriteRefusal | undefined> {");
  out.push("      try {");
  out.push(`        await db.${lower}.delete({ where: { id }, select: { id: true } });`);
  out.push("        return undefined;");
  out.push("      } catch (error) {");
  out.push('        return refusalOf(error, "delete");');
  out.push("      }");
  out.push("    },");
  out.push("  };");
  out.push("}", "");
  out.push(`export type ${names.pluralPascal}Repository = ReturnType<typeof create${names.pluralPascal}Repository>;`, "");
  out.push(comment([
    "Prisma errors that are answers, not failures: P2025 (no row has the id)",
    "and P2003 (a foreign key refused the write, or the delete). Anything else",
    "is rethrown and becomes a 500.",
  ]));
  out.push('function refusalOf(error: unknown, operation: "write" | "delete"): WriteRefusal {');
  out.push('  const code = typeof error === "object" && error !== null ? (error as { code?: unknown }).code : undefined;');
  out.push('  if (code === "P2025") return "not_found";');
  out.push('  if (code === "P2003") return operation === "delete" ? "referenced" : "missing_reference";');
  out.push("  throw error;");
  out.push("}", "");
  return out.join("\n");
}

export function renderErrors(model: ResourceModel, paths: ModulePaths): string {
  const { names } = model;
  const M = names.model;
  const refs = refFields(model).map((field) => field.name);
  const out: string[] = [];
  out.push(`import { AppError, ConflictError, NotFoundError } from "${paths.http}/errors.js";`, "");
  out.push(`/** No ${names.label} has the id (404). */`);
  out.push(`export class ${M}NotFoundError extends NotFoundError {`);
  out.push("  constructor() {");
  out.push(`    super("The ${names.label} does not exist.", "${names.singularSnake}_not_found");`);
  out.push("  }", "}", "");
  out.push(`/** A reference${refs.length ? ` (${refs.join(", ")})` : ""} names a row that does not exist (422). */`);
  out.push(`export class ${M}ReferenceNotFoundError extends AppError {`);
  out.push("  constructor() {");
  out.push(`    super(422, "reference_not_found", "A referenced record does not exist${refs.length ? ` (${refs.join(", ")})` : ""}.");`);
  out.push("  }", "}", "");
  out.push(`/** Other rows still reference the ${names.label}, so it cannot be deleted (409). */`);
  out.push(`export class ${M}InUseError extends ConflictError {`);
  out.push("  constructor() {");
  out.push(`    super("Other records still reference this ${names.label}; delete or change them first.", "${names.singularSnake}_in_use");`);
  out.push("  }", "}", "");
  return out.join("\n");
}

export function renderService(model: ResourceModel, paths: ModulePaths): string {
  const { names, fields } = model;
  const M = names.model;
  const repo = names.pluralCamel;
  const out: string[] = [];
  out.push(`import { toPage, type Page, type PageRequest } from "${paths.http}/pagination.js";`);
  out.push(`import { ${M}InUseError, ${M}NotFoundError, ${M}ReferenceNotFoundError } from "./errors.js";`);
  out.push(`import type { ${M}Record, ${names.pluralPascal}Repository, WriteRefusal } from "./repository.js";`);
  out.push(`import type { Create${M}Input, ${M}, ${M}Cursor, Update${M}Input } from "./schemas.js";`);
  out.push("// @praxis:imports", "");
  out.push(`export interface ${names.pluralPascal}ServiceDependencies {`);
  out.push(`  ${repo}: ${names.pluralPascal}Repository;`);
  out.push("}", "");
  out.push(`/** Business rules of ${names.labelPlural}. Knows nothing about HTTP: routes.ts calls it, and it calls the repository. */`);
  out.push(`export function create${names.pluralPascal}Service({ ${repo} }: ${names.pluralPascal}ServiceDependencies) {`);
  out.push("  return {");
  out.push(`    async list(request: PageRequest<${M}Cursor>): Promise<Page<${M}>> {`);
  out.push(`      const page = toPage(await ${repo}.list(request.limit, request.cursor), request.limit, (row) => ({ createdAt: row.createdAt.toISOString(), id: row.id }));`);
  out.push(`      return { items: page.items.map(to${M}), nextCursor: page.nextCursor };`);
  out.push("    },", "");
  out.push(`    async get(id: string): Promise<${M}> {`);
  out.push(`      const row = await ${repo}.findById(id);`);
  out.push(`      if (!row) throw new ${M}NotFoundError();`);
  out.push(`      return to${M}(row);`);
  out.push("    },", "");
  out.push(`    async create(input: Create${M}Input): Promise<${M}> {`);
  out.push(`      return to${M}(accepted(await ${repo}.create(input)));`);
  out.push("    },", "");
  out.push(`    async update(id: string, input: Update${M}Input): Promise<${M}> {`);
  out.push(`      return to${M}(accepted(await ${repo}.update(id, input)));`);
  out.push("    },", "");
  out.push("    async remove(id: string): Promise<void> {");
  out.push(`      const refusal = await ${repo}.remove(id);`);
  out.push("      if (refusal) refuse(refusal);");
  out.push("    },", "");
  out.push("    // @praxis:service");
  out.push("  };");
  out.push("}", "");
  out.push(`export type ${names.pluralPascal}Service = ReturnType<typeof create${names.pluralPascal}Service>;`, "");
  out.push(`/** A row as the API returns it (${M} in schemas.ts and the OpenAPI document). */`);
  out.push(`function to${M}(row: ${M}Record): ${M} {`);
  out.push("  return {");
  out.push("    id: row.id,");
  for (const field of fields) {
    if (field.type === "datetime") {
      out.push(`    ${field.name}: ${field.optional ? `row.${field.name}?.toISOString() ?? null` : `row.${field.name}.toISOString()`},`);
    } else {
      out.push(`    ${field.name}: row.${field.name}${field.optional ? " ?? null" : ""},`);
    }
  }
  out.push("    createdAt: row.createdAt.toISOString(),");
  out.push("    updatedAt: row.updatedAt.toISOString(),");
  out.push("  };");
  out.push("}", "");
  out.push(`function accepted(result: ${M}Record | WriteRefusal): ${M}Record {`);
  out.push('  if (typeof result === "string") refuse(result);');
  out.push("  return result;");
  out.push("}", "");
  out.push("/** Throws the module error for why the repository refused a write. */");
  out.push("function refuse(refusal: WriteRefusal): never {");
  out.push(`  if (refusal === "missing_reference") throw new ${M}ReferenceNotFoundError();`);
  out.push(`  if (refusal === "referenced") throw new ${M}InUseError();`);
  out.push(`  throw new ${M}NotFoundError();`);
  out.push("}", "");
  return out.join("\n");
}

/** `matching`: the options of the project's own routers, so a new module matches paths as the others do. */
export function renderRoutes(model: ResourceModel, paths: ModulePaths, matching = "{ strict: true, caseSensitive: true }"): string {
  const { names } = model;
  const M = names.model;
  const lower = names.delegate;
  const base = `/${names.segment}`;
  const out: string[] = [];
  out.push('import { Router } from "express";');
  out.push(`import { parsePageRequest } from "${paths.http}/pagination.js";`);
  out.push(`import { parse } from "${paths.http}/validation.js";`);
  out.push(`import { create${M}Schema, ${lower}CursorSchema, ${lower}IdSchema, update${M}Schema } from "./schemas.js";`);
  out.push(`import type { ${names.pluralPascal}Service } from "./service.js";`);
  out.push("// @praxis:imports", "");
  const width = `/api/v1${base}/:id`.length;
  const route = (method: string, path: string, result: string) => ` *   ${method.padEnd(6)} ${`/api/v1${path}`.padEnd(width)}  ${result}`;
  out.push("/**");
  out.push(" * Transport only: parse and validate, call the service, map the result.");
  out.push(" *");
  out.push(route("GET", base, "200 { items, nextCursor }  (?limit=&cursor=)"));
  out.push(route("POST", base, `201 ${M}`));
  out.push(route("GET", `${base}/:id`, `200 ${M}`));
  out.push(route("PATCH", `${base}/:id`, `200 ${M}`));
  out.push(route("DELETE", `${base}/:id`, "204"));
  out.push(" *");
  out.push(" * Express matches routes in the order they are registered. Endpoints added");
  out.push(" * at the anchor below come first, so a fixed path such as");
  out.push(` * ${base}/summary is not taken for an id.`);
  out.push(" */");
  out.push(`export function create${names.pluralPascal}Routes(service: ${names.pluralPascal}Service): Router {`);
  out.push(`  const router = Router(${matching});`, "");
  out.push("  // @praxis:endpoints", "");
  out.push(`  router.get("${base}", async (request, response) => {`);
  out.push(`    response.json(await service.list(parsePageRequest(request.query, ${lower}CursorSchema)));`);
  out.push("  });", "");
  out.push(`  router.post("${base}", async (request, response) => {`);
  out.push(`    response.status(201).json(await service.create(parse(create${M}Schema, request.body)));`);
  out.push("  });", "");
  out.push(`  router.get("${base}/:id", async (request, response) => {`);
  out.push(`    response.json(await service.get(parse(${lower}IdSchema, request.params).id));`);
  out.push("  });", "");
  out.push(`  router.patch("${base}/:id", async (request, response) => {`);
  out.push(`    response.json(await service.update(parse(${lower}IdSchema, request.params).id, parse(update${M}Schema, request.body)));`);
  out.push("  });", "");
  out.push(`  router.delete("${base}/:id", async (request, response) => {`);
  out.push(`    await service.remove(parse(${lower}IdSchema, request.params).id);`);
  out.push("    response.status(204).end();");
  out.push("  });", "");
  out.push("  return router;");
  out.push("}", "");
  return out.join("\n");
}

export function renderIndex(model: ResourceModel): string {
  const { names } = model;
  const P = names.pluralPascal;
  const out: string[] = [];
  out.push('import type { Router } from "express";');
  out.push(`import { create${P}Repository, type ${P}Database } from "./repository.js";`);
  out.push(`import { create${P}Routes } from "./routes.js";`);
  out.push(`import { create${P}Service } from "./service.js";`, "");
  out.push(comment(wrap(
    `The ${names.feature} module's public entry: the only file other modules, the router and the jobs import. src/http/router.ts mounts its router under /api/v1.`,
  )), "");
  out.push(`export interface ${P}ModuleDependencies {`);
  out.push(`  db: ${P}Database;`);
  out.push("}", "");
  out.push(`export function create${P}Router(deps: ${P}ModuleDependencies): Router {`);
  out.push(`  return create${P}Routes(create${P}Service({ ${names.pluralCamel}: create${P}Repository(deps.db) }));`);
  out.push("}", "");
  out.push(`export type { ${names.model} } from "./schemas.js";`);
  out.push("// @praxis:exports", "");
  return out.join("\n");
}

/** The Prisma model block. */
export function renderPrismaModel(model: ResourceModel, extraRows: Array<[string, string, string]> = []): string {
  const { names, fields } = model;
  const rows: Array<[string, string, string]> = [
    ["id", "String", "@id @default(uuid()) @db.Uuid"],
    ...fields.flatMap(prismaRows),
    ["createdAt", "DateTime", '@default(now()) @map("created_at") @db.Timestamptz(3)'],
    ["updatedAt", "DateTime", '@updatedAt @map("updated_at") @db.Timestamptz(3)'],
    ...extraRows,
  ];
  const indexes = ["  @@index([createdAt, id])", ...refFields(model).map((field) => `  @@index([${field.name}])`)];
  return [
    `/// ${names.labelPlural[0].toUpperCase()}${names.labelPlural.slice(1)} (src/modules/${names.feature}), written by praxiflow add resource.`,
    `model ${names.model} {`,
    ...alignFields(rows),
    "",
    ...indexes,
    `  @@map("${names.feature}")`,
    "}",
  ].join("\n");
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

/** The sample(variant) helper both tests use: a valid request body. */
function sampleFunction(model: ResourceModel, refValue: (field: ResolvedField) => string): string[] {
  const out = ["/** A valid request body; `variant` makes each one different. */", "function sample(variant: number): Record<string, unknown> {"];
  if (model.fields.length === 0) {
    out.push("  void variant;", "  return {};");
  } else {
    out.push("  return {");
    for (const field of model.fields) out.push(`    ${field.name}: ${sampleExpression(field, refValue(field))},`);
    out.push("  };");
  }
  out.push("}");
  return out;
}

export function renderUnitTest(model: ResourceModel, paths: ModulePaths, integrationTest: string): string {
  const { names, fields } = model;
  const lower = names.delegate;
  const url = `/api/v1/${names.segment}`;
  const required = fields.filter((field) => !field.optional).map((field) => field.name).sort();
  const changed = changedValue(fields);
  const out: string[] = [];
  out.push('import { randomUUID } from "node:crypto";');
  out.push('import { describe, expect, it } from "vitest";');
  out.push(`import type { Database } from "${paths.platform}/database.js";`);
  out.push(`import { buildApp, readError, withServer } from "${paths.testSupport}";`, "");
  out.push(comment(wrap(
    `The ${names.feature} table in memory: the Prisma calls repository.ts makes, newest first, with Prisma's not-found error (P2025). ${integrationTest} runs the same routes against PostgreSQL.`,
  )));
  out.push("function fakeDatabase(): Database {");
  out.push("  type Row = { id: string; createdAt: Date; updatedAt: Date } & Record<string, unknown>;");
  out.push("  const rows: Row[] = [];");
  out.push("  let clock = Date.UTC(2026, 0, 1);");
  out.push('  const missing = () => Object.assign(new Error("No record was found."), { code: "P2025" });');
  out.push("  const newestFirst = (left: Row, right: Row) => right.createdAt.getTime() - left.createdAt.getTime() || (left.id < right.id ? 1 : -1);");
  out.push(`  const ${lower} = {`);
  out.push("    async findMany({ where, take }: { where: { OR?: [unknown, { createdAt: Date; id: { lt: string } }] }; take: number }) {");
  out.push("      const after = where.OR?.[1];");
  out.push("      return [...rows]");
  out.push("        .sort(newestFirst)");
  out.push("        .filter((row) => !after || row.createdAt < after.createdAt || (row.createdAt.getTime() === after.createdAt.getTime() && row.id < after.id.lt))");
  out.push("        .slice(0, take);");
  out.push("    },");
  out.push("    async findUnique({ where }: { where: { id: string } }) {");
  out.push("      return rows.find((row) => row.id === where.id) ?? null;");
  out.push("    },");
  out.push("    async create({ data }: { data: Record<string, unknown> }) {");
  out.push("      const now = new Date((clock += 1000));");
  out.push("      const row: Row = { ...data, id: randomUUID(), createdAt: now, updatedAt: now };");
  out.push("      rows.push(row);");
  out.push("      return row;");
  out.push("    },");
  out.push("    async update({ where, data }: { where: { id: string }; data: Record<string, unknown> }) {");
  out.push("      const row = rows.find((item) => item.id === where.id);");
  out.push("      if (!row) throw missing();");
  out.push("      return Object.assign(row, data, { updatedAt: new Date((clock += 1000)) });");
  out.push("    },");
  out.push("    async delete({ where }: { where: { id: string } }) {");
  out.push("      const index = rows.findIndex((row) => row.id === where.id);");
  out.push("      if (index < 0) throw missing();");
  out.push("      return rows.splice(index, 1)[0];");
  out.push("    },");
  out.push("  };");
  out.push(`  return { ${lower} } as unknown as Database;`);
  out.push("}", "");
  out.push(...sampleFunction(model, (field) => (field.ref?.id.type === "Int" ? "variant" : "randomUUID()")), "");
  out.push("const send = (method: string, body: unknown): RequestInit => ({");
  out.push("  method,");
  out.push('  headers: { "Content-Type": "application/json" },');
  out.push("  body: JSON.stringify(body),");
  out.push("});", "");
  out.push(`describe("${names.feature} module", () => {`);
  out.push(`  it("creates, reads, updates and deletes ${names.labelPlural}", async () => {`);
  out.push("    const { app } = buildApp({ db: fakeDatabase() });");
  out.push("    await withServer(app, async (base) => {");
  out.push("      const input = sample(1);");
  out.push(`      const created = await fetch(\`\${base}${url}\`, send("POST", input));`);
  out.push("      expect(created.status).toBe(201);");
  out.push("      const row = (await created.json()) as { id: string } & Record<string, unknown>;");
  out.push("      expect(row).toMatchObject(input);", "");
  out.push(`      const read = await fetch(\`\${base}${url}/\${row.id}\`);`);
  out.push("      expect(read.status).toBe(200);");
  out.push("      expect(await read.json()).toEqual(row);", "");
  const patch = changed ? `{ ${changed[0]}: ${changed[1]} }` : "{}";
  out.push(`      const updated = await fetch(\`\${base}${url}/\${row.id}\`, send("PATCH", ${patch}));`);
  out.push("      expect(updated.status).toBe(200);");
  out.push(`      expect(await updated.json()).toMatchObject({ ...input, ${changed ? `${changed[0]}: ${changed[1]}, ` : ""}id: row.id });`, "");
  out.push(`      const removed = await fetch(\`\${base}${url}/\${row.id}\`, { method: "DELETE" });`);
  out.push("      expect(removed.status).toBe(204);");
  out.push(`      const gone = await fetch(\`\${base}${url}/\${row.id}\`);`);
  out.push("      expect(gone.status).toBe(404);");
  out.push(`      expect((await readError(gone)).code).toBe("${names.singularSnake}_not_found");`);
  out.push("    });");
  out.push("  });", "");
  out.push(`  it("lists ${names.labelPlural} newest first, one page at a time", async () => {`);
  out.push("    const { app } = buildApp({ db: fakeDatabase() });");
  out.push("    await withServer(app, async (base) => {");
  out.push("      const ids: string[] = [];");
  out.push("      for (const variant of [1, 2, 3]) {");
  out.push(`        const response = await fetch(\`\${base}${url}\`, send("POST", sample(variant)));`);
  out.push("        ids.push(((await response.json()) as { id: string }).id);");
  out.push("      }");
  out.push("      type Page = { items: Array<{ id: string }>; nextCursor: string | null };");
  out.push(`      const first = await fetch(\`\${base}${url}?limit=2\`);`);
  out.push("      expect(first.status).toBe(200);");
  out.push("      const page = (await first.json()) as Page;");
  out.push("      expect(page.items.map((item) => item.id)).toEqual([ids[2], ids[1]]);");
  out.push("      expect(page.nextCursor).toEqual(expect.any(String));");
  out.push(`      const second = (await (await fetch(\`\${base}${url}?limit=2&cursor=\${page.nextCursor}\`)).json()) as Page;`);
  out.push("      expect(second.items.map((item) => item.id)).toEqual([ids[0]]);");
  out.push("      expect(second.nextCursor).toBeNull();");
  out.push("    });");
  out.push("  });", "");
  out.push(`  it("validates the body, the id and the cursor", async () => {`);
  out.push("    const { app } = buildApp({ db: fakeDatabase() });");
  out.push("    await withServer(app, async (base) => {");
  if (required.length) {
    out.push(`      const empty = await fetch(\`\${base}${url}\`, send("POST", {}));`);
    out.push("      expect(empty.status).toBe(422);");
    out.push(`      expect(Object.keys((await readError(empty)).details ?? {}).sort()).toEqual(${JSON.stringify(required).replace(/,/g, ", ")});`);
  }
  out.push(`      const unknown = await fetch(\`\${base}${url}\`, send("POST", { ...sample(1), unexpected: true }));`);
  out.push("      expect(unknown.status).toBe(422);");
  out.push('      expect((await readError(unknown)).code).toBe("validation_failed");');
  out.push(`      expect((await fetch(\`\${base}${url}/not-an-id\`)).status).toBe(422);`);
  out.push(`      expect((await fetch(\`\${base}${url}?cursor=not-a-cursor\`)).status).toBe(422);`);
  out.push("    });");
  out.push("  });");
  out.push("});", "");
  return out.join("\n");
}

/** How the integration test creates a row another resource references. */
export interface Fixture {
  /** Client delegate and the variable holding the new row's id: user, userId. */
  delegate: string;
  variable: string;
  /** `data` of the create call, as [field, TypeScript expression]. */
  data: Array<[string, string]>;
}

export interface IntegrationOptions {
  /** Rows to create first, in order, so the refs have something to point to; null when one cannot be built. */
  fixtures: Fixture[] | null;
  /** The variable that holds the id each ref field uses. */
  refVariables: Record<string, string>;
  /** Referenced resources with a generated DELETE route, to check the 409 while a row references them. */
  inUse: Array<{ field: string; url: string; code: string }>;
}

export function renderIntegrationTest(model: ResourceModel, options: IntegrationOptions): string {
  const { names, fields } = model;
  const lower = names.delegate;
  const url = `/api/v1/${names.segment}`;
  const refs = fields.filter((field) => field.type === "ref");
  const canCreate = options.fixtures !== null;
  const fixtures = options.fixtures ?? [];
  const out: string[] = [];
  out.push('import { randomUUID } from "node:crypto";');
  out.push('import { afterAll, beforeAll, describe, expect, it } from "vitest";');
  out.push('import type { DatabaseAdapter } from "../../src/platform/database.js";');
  out.push('import { buildApp, readError, withServer } from "../support/app.js";');
  out.push('import { connect } from "./support.js";', "");
  out.push(comment(wrap(
    `The ${names.feature} routes against the PostgreSQL at DATABASE_URL (migrated first). Rows this file creates are deleted afterwards.`,
  )));
  out.push("let database: DatabaseAdapter;");
  out.push("const created: string[] = [];");
  for (const fixture of fixtures) out.push(`let ${fixture.variable}: string;`);
  out.push("");
  out.push("beforeAll(async () => {");
  out.push("  database = await connect();");
  for (const fixture of fixtures) {
    const data = fixture.data.map(([field, value]) => `${field}: ${value}`).join(", ");
    out.push(`  ${fixture.variable} = (await database.client.${fixture.delegate}.create({ data: { ${data} }, select: { id: true } })).id;`);
  }
  out.push("});", "");
  out.push("afterAll(async () => {");
  out.push("  if (database) {");
  out.push(`    await database.client.${lower}.deleteMany({ where: { id: { in: created } } });`);
  for (const fixture of [...fixtures].reverse()) {
    out.push(`    if (${fixture.variable}) await database.client.${fixture.delegate}.deleteMany({ where: { id: ${fixture.variable} } });`);
  }
  out.push("    await database.stop!();");
  out.push("  }");
  out.push("});", "");
  if (canCreate) {
    out.push(...sampleFunction(model, (field) => options.refVariables[field.name] ?? "randomUUID()"), "");
  }
  if (canCreate) {
    out.push("const send = (method: string, body: unknown): RequestInit => ({");
    out.push("  method,");
    out.push('  headers: { "Content-Type": "application/json" },');
    out.push("  body: JSON.stringify(body),");
    out.push("});", "");
  }
  out.push(`describe("${names.feature} against PostgreSQL", () => {`);
  if (canCreate) {
    const changed = changedValue(fields);
    out.push(`  it("stores, reads, updates and deletes ${names.labelPlural}", async () => {`);
    out.push("    const { app } = buildApp({ db: database.client });");
    out.push("    await withServer(app, async (base) => {");
    out.push("      const input = sample(1);");
    out.push(`      const response = await fetch(\`\${base}${url}\`, send("POST", input));`);
    out.push("      expect(response.status).toBe(201);");
    out.push("      const row = (await response.json()) as { id: string } & Record<string, unknown>;");
    out.push("      created.push(row.id);");
    out.push("      expect(row).toMatchObject(input);");
    out.push(`      expect((await fetch(\`\${base}${url}/\${row.id}\`)).status).toBe(200);`);
    const patch = changed ? `{ ${changed[0]}: ${changed[1]} }` : "{}";
    out.push(`      const updated = await fetch(\`\${base}${url}/\${row.id}\`, send("PATCH", ${patch}));`);
    out.push("      expect(updated.status).toBe(200);");
    out.push(`      expect(await updated.json()).toMatchObject({ ...input, ${changed ? `${changed[0]}: ${changed[1]}, ` : ""}id: row.id });`);
    out.push(`      expect((await fetch(\`\${base}${url}/\${row.id}\`, { method: "DELETE" })).status).toBe(204);`);
    out.push(`      expect((await fetch(\`\${base}${url}/\${row.id}\`)).status).toBe(404);`);
    out.push("    });");
    out.push("  });", "");
    out.push(`  it("pages through ${names.labelPlural} newest first without repeating one", async () => {`);
    out.push("    const { app } = buildApp({ db: database.client });");
    out.push("    await withServer(app, async (base) => {");
    out.push("      const ours: string[] = [];");
    out.push("      for (const variant of [1, 2, 3]) {");
    out.push(`        const response = await fetch(\`\${base}${url}\`, send("POST", sample(variant)));`);
    out.push("        expect(response.status).toBe(201);");
    out.push("        ours.push(((await response.json()) as { id: string }).id);");
    out.push("      }");
    out.push("      created.push(...ours);");
    out.push("      const seen: Array<{ id: string; createdAt: string }> = [];");
    out.push("      let cursor: string | null = null;");
    out.push("      do {");
    out.push(`        const response = await fetch(\`\${base}${url}?limit=2\${cursor ? \`&cursor=\${cursor}\` : ""}\`);`);
    out.push("        expect(response.status).toBe(200);");
    out.push("        const page = (await response.json()) as { items: Array<{ id: string; createdAt: string }>; nextCursor: string | null };");
    out.push("        expect(page.items.length).toBeLessThanOrEqual(2);");
    out.push("        seen.push(...page.items);");
    out.push("        cursor = page.nextCursor;");
    out.push("      } while (cursor);");
    out.push("      const ids = seen.map((item) => item.id);");
    out.push("      expect(new Set(ids).size).toBe(ids.length);");
    out.push("      expect(ids).toEqual(expect.arrayContaining(ours));");
    out.push("      const times = seen.map((item) => Date.parse(item.createdAt));");
    out.push("      expect(times).toEqual([...times].sort((left, right) => right - left));");
    out.push("    });");
    out.push("  });", "");
  }
  if (refs.length && canCreate) {
    out.push(`  it("refuses a reference to a row that does not exist", async () => {`);
    out.push("    const { app } = buildApp({ db: database.client });");
    out.push("    await withServer(app, async (base) => {");
    const missing = refs[0].ref?.id.type === "Int" ? "2147483647" : "randomUUID()";
    out.push(`      const response = await fetch(\`\${base}${url}\`, send("POST", { ...sample(1), ${refs[0].name}: ${missing} }));`);
    out.push("      expect(response.status).toBe(422);");
    out.push('      expect((await readError(response)).code).toBe("reference_not_found");');
    out.push("    });");
    out.push("  });", "");
  }
  if (canCreate) {
    for (const check of options.inUse) {
      out.push(`  it("keeps the row ${check.field} references while ${names.labelPlural} use it (409)", async () => {`);
      out.push("    const { app } = buildApp({ db: database.client });");
      out.push("    await withServer(app, async (base) => {");
      out.push(`      const response = await fetch(\`\${base}${url}\`, send("POST", sample(1)));`);
      out.push("      expect(response.status).toBe(201);");
      out.push("      created.push(((await response.json()) as { id: string }).id);");
      out.push(`      const refused = await fetch(\`\${base}${check.url}/\${${options.refVariables[check.field]}}\`, { method: "DELETE" });`);
      out.push("      expect(refused.status).toBe(409);");
      out.push(`      expect((await readError(refused)).code).toBe("${check.code}");`);
      out.push("    });");
      out.push("  });", "");
    }
  }
  out.push(`  it("answers 404 for an id no ${names.label} has", async () => {`);
  out.push("    const { app } = buildApp({ db: database.client });");
  out.push("    await withServer(app, async (base) => {");
  out.push(`      const response = await fetch(\`\${base}${url}/\${randomUUID()}\`);`);
  out.push("      expect(response.status).toBe(404);");
  out.push(`      expect((await readError(response)).code).toBe("${names.singularSnake}_not_found");`);
  out.push("    });");
  out.push("  });");
  out.push("});", "");
  return out.join("\n");
}
