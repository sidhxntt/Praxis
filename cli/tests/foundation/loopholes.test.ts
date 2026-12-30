/**
 * The holes an agent could slip through while every check passed: the database
 * handed to a file that may not use it, an import doctor --architecture did not
 * read, and helpers copied from module to module.
 */
import { describe, expect, it } from "vitest";
import { ArchitectureRecord, runArchitectureChecks } from "../../src/foundation";
import { BackendKind } from "../../src/foundation/types";
import { recordFor } from "./fixtures";

const RELEASED = "2.7.0";
const RULES = ["database-outside-repository", "convex-db-outside-handler", "data-access", "layer-import", "module-internals", "call-order", "duplicate-function"];

/** The findings of the rules under test, for a project the new version generated. */
function check(kind: BackendKind, files: Record<string, string>, overrides: object = {}) {
  const record = { ...recordFor(kind), praxisVersion: RELEASED, ...overrides } as ArchitectureRecord;
  return runArchitectureChecks(record, files).filter((finding) => RULES.includes(finding.rule));
}

const SCHEMA = "model User {\n  id String @id\n}\n\nmodel OrderItem {\n  id String @id\n}\n";

describe("the database passed in as an argument (Express)", () => {
  const ROUTES = "src/modules/users/routes.ts";
  const express = (file: string, contents: string, overrides: object = {}) =>
    check("express", { "prisma/schema.prisma": SCHEMA, [file]: contents }, overrides);

  // Reported: a hand-written type and no import, so lint:architecture had nothing to see.
  it("finds a route that takes the client as a parameter, and says what to do", () => {
    const findings = express(ROUTES, [
      "interface Db { user: { findMany(args: object): Promise<unknown[]> } }",
      "export const list = (db: Db) =>",
      "  db.user.findMany({});",
    ].join("\n"));
    expect(findings).toEqual([{
      file: ROUTES,
      line: 3,
      rule: "database-outside-repository",
      severity: "error",
      message: expect.stringContaining("db.user.findMany(...)"),
      fix: expect.stringContaining("repository.ts"),
    }]);
  });

  it.each([
    ["another name, with an argument only Prisma takes", "store.user.findUnique({ where: { id } });"],
    ["a model in two words", "deps.db.orderItem.create({ data });"],
    ["a call over several lines", "deps.db\n  .user\n  .count();"],
    ["optional chaining", "db?.user?.deleteMany();"],
    ["a client cast to another type", "(db as any).user.findMany(); (deps.db as unknown as Db).orderItem.count();"],
    ["a transaction", "await store.$transaction(async (tx) => run(tx));"],
    ["raw SQL", "await store.$queryRaw`SELECT 1`;"],
    ["an indexed model", "db[model].findMany();"],
    ["a destructured model", "const { user } = deps.db;\nuser.findMany();"],
    ["a model kept in a variable", "const users = deps.db.user;"],
    ["a call inside a template literal", "log(`users: ${await db.user.count()}`);"],
    ["a call after a regular expression with a quote in it", "const quote = /[\"']/;\ndb.user.count();"],
  ])("finds %s", (_name, code) => {
    expect(express(ROUTES, code)).toHaveLength(1);
  });

  it.each([
    ["the repository", "src/modules/users/repository.ts", "db.user.findMany();"],
    ["a test", "src/modules/users/users.test.ts", "db.user.findMany();"],
    ["a platform adapter", "src/platform/locks.ts", "db.$transaction(run);"],
    ["index.ts handing the client to the repository", "src/modules/users/index.ts", "createUsersService({ users: createUsersRepository(deps.db) });"],
    ["a repository in an object, named like a model", ROUTES, "repositories.user.create(input); repositories.user.update(id, input); repositories.user.count();"],
    ["a repository or a service whose arguments look like Prisma's", ROUTES, "deps.repositories.user.findMany({ where, take: 20 }); usersRepository.user.create({ data }); services.user.update({ data });"],
    ["the database's configuration", ROUTES, "const user = config.database.user;"],
    ["a comment", ROUTES, "// db.user.findMany() belongs in repository.ts\n/* db.$transaction */"],
    ["a string", ROUTES, 'log("db.user.findMany() is slow", `db.$queryRaw`);'],
    ["other clients", ROUTES, "cache.user.get(id); queue.add(job); new Map().delete(id); request.user.delete(id);"],
    ["a name that is no model", ROUTES, "db.invoice.findMany();"],
  ])("leaves %s alone", (_name, file, code) => {
    expect(express(file, code)).toEqual([]);
  });

  it("is a warning in a project an older version generated, upgraded or not", () => {
    const severity = (overrides: object) => express(ROUTES, "db.user.findMany();", overrides).map((finding) => finding.severity);
    expect(severity({ praxisVersion: "2.6.0" })).toEqual(["warning"]);
    expect(severity({ praxisVersion: "2.6.1" })).toEqual(["error"]);
    expect(severity({ praxisVersion: "3.0.0", upgradedFrom: "2.5.2" })).toEqual(["warning"]);
  });
});

describe("the database outside the data-access file on the other stacks", () => {
  it("Django: a model's manager, however the model was reached, and a cursor", () => {
    const files = {
      "backend/modules/orders/views.py": "def index(request):\n    return get_user_model().objects.filter(active=True)\n",
      "backend/modules/orders/services.py": 'def total(model):\n    # model.objects.all()\n    """model.objects.all()"""\n    with connection.cursor() as cursor:\n        pass\n',
      "backend/modules/orders/serializers.py": "class OrderInput(serializers.Serializer):\n    customer = serializers.PrimaryKeyRelatedField(\n        queryset=Customer.objects.all(),\n    )\n\n    def validate(self, data):\n        return Order.objects.get(pk=data)\n",
      "backend/modules/orders/repositories.py": "rows = Order.objects.all()\n",
      "backend/modules/orders/models/order.py": "class Order(models.Model):\n    def siblings(self):\n        return Order.objects.all()\n",
      "backend/modules/orders/repositories/orders.py": "rows = Order.objects.all()\n",
      "backend/modules/orders/migrations/0002_fill.py": "Order.objects.update(total=0)\n",
      "backend/modules/orders/tests/test_views.py": "Order.objects.all()\n",
    };
    expect(check("django", files).map(({ file, line, severity }) => [file, line, severity])).toEqual([
      ["backend/modules/orders/serializers.py", 7, "error"],
      ["backend/modules/orders/services.py", 4, "error"],
      ["backend/modules/orders/views.py", 2, "error"],
    ]);
  });

  it("Gin: queries through a type another file of the package names, not Gin's c.Query or a Redis pipeline", () => {
    const handler = (body: string) => ({ "internal/modules/orders/handler.go": `package orders\n\nfunc (h handler) list(c *gin.Context) {\n\t${body}\n}\n` });
    for (const body of ["h.repo.db.QueryRow(ctx, sql)", "rows, err := h.db.Query(c.Request.Context(), `SELECT 1`)", "_, err := db.Exec(ctx, sql, id)", "tx, err := db.Begin(ctx)"]) {
      expect(check("gin", handler(body)).map((finding) => [finding.line, finding.severity]), body).toEqual([[4, "error"]]);
    }
    for (const body of ['c.Query("limit")', "pipe.Exec(ctx)", "h.service.List(ctx, page)", "h.service.Query(c.Request.Context(), filter)", "s.repo.Query(ctx, filter)", "s.ordersRepository.Begin(ctx)", "s.github.Query(ctx, &query, variables)", "// db.QueryRow(ctx, sql)"]) {
      expect(check("gin", handler(body)), body).toEqual([]);
    }
    expect(check("gin", { "internal/modules/orders/repository.go": "package orders\n\nvar row = r.db.QueryRow(ctx, sql)\n" })).toEqual([]);
  });

  it("Convex: leaves other clients alone, whose first argument is no table name", () => {
    for (const code of ['pool.query("SELECT 1 FROM tasks");', "pool.query(`SELECT 1`, [id]);", "index.query('hello world', { topK: 5 });", "editor.insert('some text');", 'const text = "store.query(tasks)";']) {
      expect(check("convex", { "convex/tasks/helpers.ts": code }), code).toEqual([]);
    }
    expect(check("convex", { "convex/tasks/helpers.ts": 'store.insert("tasks", { title });' })).toHaveLength(1);
  });

  it("Convex: a database handed on under another name", () => {
    const code = 'export const list = (store: Store) =>\n  store.query("tasks").withIndex("by_owner", (q) => q.eq("ownerId", id)).collect();\n';
    expect(check("convex", { "convex/tasks/helpers.ts": code })).toEqual([
      expect.objectContaining({ file: "convex/tasks/helpers.ts", line: 2, rule: "convex-db-outside-handler", severity: "error" }),
    ]);
    expect(check("convex", { "convex/tasks/helpers.ts": code }, { praxisVersion: "2.6.0" })).toEqual([expect.objectContaining({ severity: "warning" })]);
    expect(check("convex", {
      "convex/tasks/handler.ts": code,
      "convex/tasks/queries.ts": "export const a = (ctx) => ctx.runQuery(internal.tasks.internal.list, {});\n",
    })).toEqual([]);
  });
});

describe("Express imports, without dependency-cruiser", () => {
  const express = (file: string, contents: string, more: Record<string, string> = {}) => check("express", {
    "src/platform/database.ts": "export type Database = object;\n",
    "src/modules/users/index.ts": "export {};\n",
    "src/modules/users/repository.ts": "export const users = 1;\n",
    ...more,
    [file]: contents,
  });

  // Reported: lint:architecture failed on this and doctor --architecture said 0 errors.
  it("finds a type-only import of the database in routes.ts", () => {
    expect(express("src/modules/auth/routes.ts", 'import { Router } from "express";\nimport type { Database } from "../../platform/database.js";\n')).toEqual([{
      file: "src/modules/auth/routes.ts",
      line: 2,
      rule: "data-access",
      severity: "error",
      message: "src/modules/auth/routes.ts imports src/platform/database.ts: Only repository.ts touches the database (src/platform/database.ts, src/generated/**, @prisma/client).",
      fix: "Add a repository function and call it from the service.",
    }]);
  });

  it.each([
    ["the generated client before it is generated", "src/modules/auth/routes.ts", 'import {\n  PrismaClient,\n} from "../../generated/prisma/client.js";', "data-access"],
    ["the Prisma package", "src/modules/auth/service.ts", 'const { Prisma } = require("@prisma/client");', "data-access"],
    ["a dynamic import", "src/modules/auth/service.ts", 'await import("../../platform/database.js");', "data-access"],
    ["an import type expression", "src/modules/auth/service.ts", 'type Db = import("../../platform/database.js").Database;', "data-access"],
    ["a re-export of another module's file", "src/modules/auth/index.ts", 'export { users } from "../users/repository.js";', "module-internals"],
    ["a skipped step in the call order", "src/modules/users/routes.ts", 'import { users } from "./repository.js";', "call-order"],
    ["a layer that may not be imported", "src/platform/mailer.ts", 'import "../modules/users/index.js";', "layer-import"],
  ])("finds %s", (_name, file, contents, rule) => {
    expect(express(file, contents).map((finding) => finding.rule)).toEqual([rule]);
  });

  it("follows the aliases of tsconfig.json", () => {
    const tsconfig = '{\n  // aliases\n  "compilerOptions": { "paths": { "@/*": ["./src/*"], } }\n}\n';
    expect(express("src/modules/auth/service.ts", 'import { db } from "@/platform/database.js";', { "tsconfig.json": tsconfig }).map((finding) => finding.rule)).toEqual(["data-access"]);
  });

  it("reads no import from a comment or a string, and leaves tests alone", () => {
    expect(express("src/modules/auth/routes.ts", '// import { db } from "../../platform/database.js";\nconst text = \'import { db } from "../../platform/database.js"\';\n')).toEqual([]);
    expect(express("src/modules/auth/auth.test.ts", 'import type { Database } from "../../platform/database.js";\n')).toEqual([]);
  });

  it("checks prisma/ too, which lint:architecture does not read: an older project gets a warning", () => {
    const files = { "src/modules/users/index.ts": "export {};\n", "prisma/seed.ts": 'import "../src/modules/users/index.js";\n' };
    expect(check("express", files)).toEqual([expect.objectContaining({ file: "prisma/seed.ts", rule: "layer-import", severity: "error" })]);
    expect(check("express", files, { praxisVersion: "2.6.0" })).toEqual([expect.objectContaining({ severity: "warning" })]);
  });

  it("only warns when the project edited .dependency-cruiser.cjs, which may allow the import", () => {
    const findings = express("src/modules/auth/routes.ts", 'import "../../platform/database.js";', { ".dependency-cruiser.cjs": "module.exports = { forbidden: [] };\n" });
    expect(findings).toEqual([expect.objectContaining({ severity: "warning", fix: expect.stringContaining("npm run lint:architecture") })]);
  });
});

describe("likely copies of a function", () => {
  const BODY = '{\n  const cleaned = value.trim().toLowerCase();\n  if (!cleaned) throw new Error("empty");\n  return cleaned.replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");\n}';
  const REFORMATTED = "{ const cleaned = value.trim().toLowerCase()\n    // reformatted\n    if (!cleaned) throw new Error('empty')\n    return cleaned.replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') }";
  const SLUG = `export function slug(value: string): string ${BODY}\n`;

  it("notes the same body in two modules, however it is formatted, and never as an error or a warning", () => {
    expect(check("express", {
      "src/modules/orders/service.ts": `export {};\n${SLUG}`,
      "src/modules/users/service.ts": `const toSlug = (value: string) => ${REFORMATTED};\n`,
    })).toEqual([{
      file: "src/modules/users/service.ts",
      line: 1,
      rule: "duplicate-function",
      severity: "info",
      message: "toSlug in src/modules/users/service.ts looks like a copy of slug in src/modules/orders/service.ts:2.",
      fix: expect.stringContaining("import it"),
    }]);
  });

  it("points at the shared layer's copy when there is one", () => {
    const findings = check("express", { "src/http/slug.ts": SLUG, "src/modules/orders/service.ts": SLUG });
    expect(findings.map((finding) => [finding.file, finding.fix])).toEqual([["src/modules/orders/service.ts", expect.stringContaining("src/http/slug.ts")]]);
  });

  it("reads Python and Go", () => {
    const python = 'def slug(value: str) -> str:\n    cleaned = value.strip().lower()\n    if not cleaned:\n        raise ValueError("empty")\n    return re.sub(r"[^a-z0-9]+", "-", cleaned).strip("-")\n';
    expect(check("django", { "backend/modules/orders/services.py": python, "backend/modules/users/services.py": `import re\n\n\n${python}` })).toHaveLength(1);
    const go = 'func slug(value string) (string, error) {\n\tcleaned := strings.ToLower(strings.TrimSpace(value))\n\tif cleaned == "" {\n\t\treturn "", errors.New("empty")\n\t}\n\treturn strings.ReplaceAll(cleaned, " ", "-"), nil\n}\n';
    const gin = (more = "") => check("gin", {
      "internal/modules/orders/service.go": `package orders\n\n${go}`,
      "internal/modules/orders/errors.go": `package orders\n\nvar (\n\terrGone = errors.New("gone")\n${more})\n`,
      "internal/modules/users/service.go": `package users\n\n${go}`,
    });
    expect(gin()).toHaveLength(1);
    // Another file of the package defines a name the function uses.
    expect(gin("\tcleaned = 1\n")).toEqual([]);
  });

  it("leaves small functions, tests, one module and functions that use their own file's names alone", () => {
    const two = (contents: string, first = "src/modules/orders/service.ts", second = "src/modules/users/service.ts") => check("express", { [first]: contents, [second]: contents });
    expect(two(SLUG)).toHaveLength(1);
    expect(two("export function first(rows: string[]) { return rows[0]; }\n")).toEqual([]);
    expect(two(SLUG, "src/modules/orders/orders.test.ts", "src/modules/users/users.test.ts")).toEqual([]);
    expect(two(SLUG, "src/modules/orders/service.ts", "src/modules/orders/schemas.ts")).toEqual([]);
    expect(two(`const LIMIT = 5;\n${SLUG.replace("(!cleaned)", "(cleaned.length > LIMIT)")}`)).toEqual([]);
  });
});
