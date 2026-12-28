import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { ARCHITECTURE_RECORD_FILE, buildArchitectureRecord, parseArchitectureRecord, renderAgentsMd } from "../../src/foundation";
import { generateEndpoint, generateJob, generateMigration, generateResource, GeneratorError, GeneratorResult } from "../../src/generators";
import { parseYaml } from "../../src/lifecycle/client/yaml";
import { generateClient, parseDocument } from "../../src/lifecycle/client/openapi";
import { cleanupScratch, expressProject, NOW, read, snapshot, stubPrisma } from "./helpers";
import { flowConfig, generate } from "../lifecycle/helpers";
import { validateConfig } from "../../src/config/schema";

afterAll(cleanupScratch);

async function refusal(run: Promise<unknown>): Promise<GeneratorError> {
  try {
    await run;
  } catch (error) {
    if (error instanceof GeneratorError) return error;
    throw error;
  }
  throw new Error("expected the generator to refuse");
}

const ORDERS = "title:string,price:int,ownerId:ref(users)";

describe("add resource", () => {
  it("writes the module, model, migration, OpenAPI, router registration and record, and regenerates the client", async () => {
    const project = await expressProject();
    const prisma = stubPrisma();
    await generateResource("users", { cwd: project, fields: "email:string,name:string?", now: NOW, prisma });
    const result = await generateResource("orders", { cwd: project, fields: ORDERS, now: NOW, prisma });

    expect(result).toMatchObject({
      ok: true,
      generator: "resource",
      status: "written",
      root: project,
      module: "orders",
      summary: {
        routes: ["GET /api/v1/orders", "POST /api/v1/orders", "GET /api/v1/orders/{id}", "PATCH /api/v1/orders/{id}", "DELETE /api/v1/orders/{id}"],
        model: "Order",
        migration: "prisma/migrations/20261222000001_create_orders",
        job: null,
      },
    });
    expect(result.changes).toEqual([
      { path: "AGENTS.md", action: "update" },
      { path: "openapi/openapi.yaml", action: "update" },
      { path: "praxis.architecture.json", action: "update" },
      { path: "prisma/migrations/20261222000001_create_orders/migration.sql", action: "create" },
      { path: "prisma/schema.prisma", action: "update" },
      { path: "src/http/router.ts", action: "update" },
      { path: "src/modules/orders/errors.ts", action: "create" },
      { path: "src/modules/orders/index.ts", action: "create" },
      { path: "src/modules/orders/orders.test.ts", action: "create" },
      { path: "src/modules/orders/repository.ts", action: "create" },
      { path: "src/modules/orders/routes.ts", action: "create" },
      { path: "src/modules/orders/schemas.ts", action: "create" },
      { path: "src/modules/orders/service.ts", action: "create" },
      { path: "test/integration/orders.test.ts", action: "create" },
    ]);
    expect(prisma.generated).toEqual([project, project]);

    const router = await read(project, "src/http/router.ts");
    expect(router).toContain('import { createUsersRouter } from "../modules/users/index.js";\nimport { createOrdersRouter } from "../modules/orders/index.js";\n// @praxis:imports');
    expect(router).toContain("  router.use(createUsersRouter(deps));\n  router.use(createOrdersRouter(deps));\n  // @praxis:routes");

    const schema = await read(project, "prisma/schema.prisma");
    expect(schema).toMatch(/model User \{[\s\S]*orders\s+Order\[\]\s+@relation\("OrderOwner"\)\n\n  @@index/);
    expect(schema).toContain('  owner     User     @relation("OrderOwner", fields: [ownerId], references: [id], onDelete: Restrict)');
    expect(schema).toContain('  @@map("orders")\n}\n');
    // The migration is prisma migrate diff of the schema before and after.
    const migration = await read(project, "prisma/migrations/20261222000001_create_orders/migration.sql");
    expect(migration).toMatch(/^-- praxiflow add resource orders: the orders table \(model Order in prisma\/schema\.prisma\)\.\n/);
    expect(migration).toContain("-- stub migrate diff");
    expect(prisma.diffs[1].to).toBe(schema);

    // The OpenAPI document stays valid YAML, and its paths are the routes.
    const document = parseYaml(await read(project, "openapi/openapi.yaml")) as { paths: Record<string, Record<string, unknown>>; components: { schemas: Record<string, unknown> } };
    expect(Object.keys(document.paths["/api/v1/orders"])).toEqual(["get", "post"]);
    expect(Object.keys(document.paths["/api/v1/orders/{id}"])).toEqual(["parameters", "get", "patch", "delete"]);
    expect(document.components.schemas).toHaveProperty("OrderPage");
    expect((document.components.schemas.OrderCreate as { required: string[] }).required).toEqual(["title", "price", "ownerId"]);
    expect((document.components.schemas.UserCreate as { required: string[] }).required).toEqual(["email"]);
    expect(() => parseDocument(JSON.stringify(document))).not.toThrow();

    // The record lists the features, and AGENTS.md is the foundation's rendering of it.
    const record = parseArchitectureRecord(JSON.parse(await read(project, ARCHITECTURE_RECORD_FILE)));
    expect(record.features).toEqual(["orders", "users"]);
    expect(await read(project, "AGENTS.md")).toBe(renderAgentsMd(record, { projectName: "app" }));

    // The module follows the layout contract: routes -> service -> repository, a public index.
    const routes = await read(project, "src/modules/orders/routes.ts");
    expect(routes).not.toContain("repository");
    expect(routes).toContain('  router.get("/orders/:id", async (request, response) => {');
    expect(await read(project, "src/modules/orders/service.ts")).not.toContain("platform/database");
    expect(await read(project, "src/modules/orders/repository.ts")).toContain('export type OrdersDatabase = Pick<Database, "order">;');
    expect(await read(project, "src/modules/orders/errors.ts")).toContain('"reference_not_found", "A referenced record does not exist (ownerId)."');
    // users is referenced now: the orders integration test checks its 409.
    const integration = await read(project, "test/integration/orders.test.ts");
    expect(integration).toContain("userId = (await database.client.user.create({ data: { email: `fixture-${randomUUID()}` }, select: { id: true } })).id;");
    expect(integration).toContain('expect((await readError(refused)).code).toBe("user_in_use");');
  });

  it("is idempotent: a second run refuses with exit code 4 and changes nothing", async () => {
    const project = await expressProject();
    await generateResource("orders", { cwd: project, now: NOW, prisma: stubPrisma() });
    const before = await snapshot(project);
    const error = await refusal(generateResource("orders", { cwd: project, fields: "title:string", now: NOW, prisma: stubPrisma() }));
    expect(error.code).toBe("conflict");
    expect(error.exitCode).toBe(4);
    expect(error.message).toContain("src/modules/orders already exists");
    expect(error.message).toContain("praxiflow add endpoint orders <METHOD> <path>");
    expect(await snapshot(project)).toEqual(before);
  });

  it("refuses a model, table or path that exists, before writing anything", async () => {
    const project = await expressProject({ backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "none" } });
    const before = await snapshot(project);
    // auth.jwt owns model User (table users).
    const taken = await refusal(generateResource("users", { cwd: project, now: NOW, prisma: stubPrisma() }));
    expect(taken.code).toBe("conflict");
    expect(taken.message).toContain("Model User (table users) in prisma/schema.prisma already exists");
    const missing = await refusal(generateResource("orders", { cwd: project, fields: "productId:ref(products)", now: NOW, prisma: stubPrisma() }));
    expect(missing.code).toBe("usage");
    expect(missing.message).toContain("Create it first: praxiflow add resource products");
    const self = await refusal(generateResource("categories", { cwd: project, fields: "parentId:ref(categories)", now: NOW, prisma: stubPrisma() }));
    expect(self.message).toContain("Make it optional: parentId:ref(categories)?");
    expect(await snapshot(project)).toEqual(before);
  });

  it("references a model another module owns (the auth module's User)", async () => {
    const project = await expressProject({ backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "none" } });
    await generateResource("orders", { cwd: project, fields: ORDERS, now: NOW, prisma: stubPrisma() });
    const integration = await read(project, "test/integration/orders.test.ts");
    expect(integration).toContain("data: { email: `fixture-${randomUUID()}`, passwordHash: `fixture-${randomUUID()}` }");
    // The auth module has no generated DELETE route, so there is no 409 check against it.
    expect(integration).not.toContain("_in_use");
  });

  it("--dry-run lists the same changes and writes nothing", async () => {
    const project = await expressProject();
    const before = await snapshot(project);
    const prisma = stubPrisma();
    const dry = await generateResource("orders", { cwd: project, fields: "title:string", now: NOW, prisma, dryRun: true });
    expect(dry.status).toBe("dry-run");
    expect(dry.notes).toContain("--dry-run does not run prisma migrate diff, so prisma/migrations/20261222000000_create_orders/migration.sql is listed without its SQL.");
    expect(await snapshot(project)).toEqual(before);
    expect(prisma.diffs).toEqual([]);
    expect(prisma.generated).toEqual([]);
    const real = await generateResource("orders", { cwd: project, fields: "title:string", now: NOW, prisma });
    expect(real.changes).toEqual(dry.changes);
  });

  it("is deterministic: the same runs on two fresh projects write the same bytes", async () => {
    const run = async () => {
      const project = await expressProject();
      const prisma = stubPrisma();
      await generateResource("users", { cwd: project, fields: "email:string", now: NOW, prisma });
      await generateResource("orders", { cwd: project, fields: ORDERS, now: NOW, prisma });
      await generateEndpoint("orders", "POST", "/orders/{id}/cancel", { cwd: project, now: NOW, prisma });
      await generateMigration("add_order_status", { cwd: project, now: NOW, prisma });
      return snapshot(project);
    };
    const [first, second] = [await run(), await run()];
    // Generation itself writes the decision record's date and nothing else that varies.
    expect(second).toEqual(first);
  });

  it("works in a full-stack project, where the backend is in backend/", async () => {
    const project = await generate(flowConfig({
      projectType: "fullstack",
      frontend: { framework: "next", styling: "tailwind-shadcn", ui: { mode: "starter" } },
      backend: { framework: "express", database: "postgres", auth: "none", cache: "none" },
    }));
    const prisma = stubPrisma();
    const result = await generateResource("orders", { cwd: path.join(project, "frontend"), fields: "title:string", now: NOW, prisma });
    expect(result.root).toBe(project);
    expect(result.changes.map((change) => change.path)).toEqual(expect.arrayContaining([
      "backend/src/modules/orders/index.ts",
      "backend/prisma/migrations/20261222000000_create_orders/migration.sql",
      "backend/test/integration/orders.test.ts",
      "praxis.architecture.json",
    ]));
    expect(prisma.generated).toEqual([path.join(project, "backend")]);
    expect(result.nextSteps[0]).toBe("Apply the migration to the database at DATABASE_URL: cd backend && npm run migrate");
    // The contract changed, so the frontend's committed typed client follows it (spec 8.2).
    expect(result.changes.map((change) => change.path)).toEqual(expect.arrayContaining(["backend/openapi/openapi.yaml", "frontend/lib/api-client/index.ts"]));
    const client = await read(project, "frontend/lib/api-client/index.ts");
    expect(client).toContain("/api/v1/orders");
    const scratchDir = await mkdtemp(path.join(os.tmpdir(), "praxis-client-"));
    try {
      const { file } = await generateClient({ input: "backend/openapi/openapi.yaml", outDir: path.join(scratchDir, "client"), cwd: project });
      expect(await readFile(file, "utf8")).toBe(client);
    } finally {
      await rm(scratchDir, { recursive: true, force: true });
    }
  });

  it("leaves an agent file edited by hand alone, with a note", async () => {
    const project = await expressProject();
    await writeFile(path.join(project, "AGENTS.md"), "# My own notes\n");
    const result = await generateResource("orders", { cwd: project, now: NOW, prisma: stubPrisma() });
    expect(await read(project, "AGENTS.md")).toBe("# My own notes\n");
    expect(result.notes.join("\n")).toContain("AGENTS.md was edited by hand, so it was left as it is; praxis.architecture.json now lists orders.");
  });

  it("refuses when Prisma is not installed (exit code 3) and writes nothing", async () => {
    const project = await expressProject();
    const before = await snapshot(project);
    const error = await refusal(generateResource("orders", { cwd: project, now: NOW }));
    expect(error.code).toBe("missing_tools");
    expect(error.exitCode).toBe(3);
    expect(error.message).toContain("Install the project's dependencies first");
    expect(await snapshot(project)).toEqual(before);
  });

  it("refuses when an anchor is gone (exit code 4)", async () => {
    const project = await expressProject();
    const router = path.join(project, "src/http/router.ts");
    await writeFile(router, (await readFile(router, "utf8")).replace("  // @praxis:routes\n", ""));
    const before = await snapshot(project);
    const error = await refusal(generateResource("orders", { cwd: project, now: NOW, prisma: stubPrisma() }));
    expect(error.code).toBe("missing_anchor");
    expect(error.exitCode).toBe(4);
    expect(error.message).toContain("src/http/router.ts has no @praxis:routes anchor");
    expect(await snapshot(project)).toEqual(before);
  });
});

describe("generated code against the template it extends", () => {
  it("imports only names the template's files export (spec 16: generators and templates must not drift)", async () => {
    const project = await expressProject();
    const prisma = stubPrisma();
    await generateResource("users", { cwd: project, fields: "email:string", now: NOW, prisma });
    await generateResource("orders", { cwd: project, fields: ORDERS, now: NOW, prisma });
    await generateEndpoint("orders", "POST", "/orders/{id}/cancel", { cwd: project });
    const files = Object.keys(await snapshot(project)).filter((file) =>
      file.endsWith(".ts") && (file.startsWith("src/modules/orders/") || file === "test/integration/orders.test.ts" || file === "src/http/router.ts"));
    expect(files.length).toBeGreaterThan(8);
    const checked: string[] = [];
    for (const file of files) {
      const text = await read(project, file);
      const imports = /import\s+(?:type\s+)?\{([^}]+)\}\s+from\s+"(\.[^"]+)";/g;
      for (let match = imports.exec(text); match; match = imports.exec(text)) {
        const target = path.posix.join(path.posix.dirname(file), match[2]).replace(/\.js$/, ".ts");
        const source = await read(project, target);
        for (const raw of match[1].split(",")) {
          const name = raw.trim().replace(/^type\s+/, "");
          if (!name) continue;
          expect(source, `${file} imports ${name} from ${target}`).toMatch(new RegExp(`export\\s+(?:async\\s+)?(?:function|class|const|type|interface)\\s+${name}\\b|export\\s+(?:type\\s+)?\\{[^}]*\\b${name}\\b`));
          checked.push(`${target}:${name}`);
        }
      }
    }
    expect(checked).toEqual(expect.arrayContaining([
      "src/http/pagination.ts:toPage",
      "src/http/pagination.ts:parsePageRequest",
      "src/http/validation.ts:parse",
      "src/http/errors.ts:NotFoundError",
      "src/platform/database.ts:Database",
      "test/support/app.ts:buildApp",
      "test/integration/support.ts:connect",
      "src/modules/orders/index.ts:createOrdersRouter",
    ]));
  });
});

describe("add endpoint", () => {
  async function withOrders(): Promise<string> {
    const project = await expressProject();
    await generateResource("orders", { cwd: project, fields: "title:string", now: NOW, prisma: stubPrisma() });
    return project;
  }

  it("adds the route, service function, schemas, OpenAPI operation and a test", async () => {
    const project = await withOrders();
    const result = await generateEndpoint("orders", "post", "/orders/:id/cancel", { cwd: project });
    expect(result).toMatchObject({ generator: "endpoint", module: "orders", summary: { routes: ["POST /api/v1/orders/{id}/cancel"] } });
    expect(result.changes).toEqual([
      { path: "openapi/openapi.yaml", action: "update" },
      { path: "src/modules/orders/post-orders-by-id-cancel.test.ts", action: "create" },
      { path: "src/modules/orders/routes.ts", action: "update" },
      { path: "src/modules/orders/schemas.ts", action: "update" },
      { path: "src/modules/orders/service.ts", action: "update" },
    ]);
    const routes = await read(project, "src/modules/orders/routes.ts");
    // Before the resource's own routes, so /orders/:id does not take it.
    expect(routes.indexOf('router.post("/orders/:id/cancel"')).toBeLessThan(routes.indexOf('router.get("/orders/:id"'));
    expect(routes).toContain("      params: parse(postOrdersByIdCancelParams, request.params),\n      body: parse(postOrdersByIdCancelBody, request.body),\n");
    expect(await read(project, "src/modules/orders/service.ts")).toContain("    async postOrdersByIdCancel(input: PostOrdersByIdCancelInput): Promise<PostOrdersByIdCancelResult> {\n      void input;\n      return { ok: true };\n    },\n\n    // @praxis:service");
    const document = parseYaml(await read(project, "openapi/openapi.yaml")) as { paths: Record<string, Record<string, { operationId: string; parameters?: unknown[] }>> };
    expect(document.paths["/api/v1/orders/{id}/cancel"].post.operationId).toBe("postOrdersByIdCancel");
    expect(document.paths["/api/v1/orders/{id}/cancel"].post.parameters).toHaveLength(2);
  });

  it("adds a method to an existing path item, using its path parameters", async () => {
    const project = await withOrders();
    await generateEndpoint("orders", "PUT", "/orders/{id}", { cwd: project });
    const document = parseYaml(await read(project, "openapi/openapi.yaml")) as { paths: Record<string, Record<string, { parameters?: unknown[] }>> };
    expect(Object.keys(document.paths["/api/v1/orders/{id}"])).toEqual(["parameters", "get", "patch", "delete", "put"]);
    expect(document.paths["/api/v1/orders/{id}"].put.parameters).toBeUndefined();
    const different = await refusal(generateEndpoint("orders", "POST", "/orders/{orderId}", { cwd: project }));
    expect(different.message).toContain("Use the same parameter names (/api/v1/orders/{id})");
  });

  it("refuses a route that exists, a module that does not, and a module without anchors", async () => {
    const project = await expressProject({ backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "none" } });
    await generateResource("orders", { cwd: project, fields: ORDERS, now: NOW, prisma: stubPrisma() });
    await generateEndpoint("orders", "GET", "/orders/stats", { cwd: project });
    const before = await snapshot(project);
    const again = await refusal(generateEndpoint("orders", "GET", "/api/v1/orders/stats", { cwd: project }));
    expect([again.code, again.exitCode]).toEqual(["conflict", 4]);
    expect(again.message).toContain("GET /api/v1/orders/stats in openapi/openapi.yaml already exists");
    const crud = await refusal(generateEndpoint("orders", "GET", "/orders/{id}", { cwd: project }));
    expect(crud.code).toBe("conflict");
    const unknown = await refusal(generateEndpoint("payments", "GET", "/payments/x", { cwd: project }));
    expect(unknown.message).toContain("There is no module payments in src/modules (modules: auth, orders). Create it with: praxiflow add resource payments");
    const auth = await refusal(generateEndpoint("auth", "GET", "/auth/sessions", { cwd: project }));
    expect([auth.code, auth.exitCode]).toEqual(["missing_anchor", 4]);
    expect(auth.message).toContain("src/modules/auth/routes.ts (@praxis:endpoints)");
    expect(await snapshot(project)).toEqual(before);
  });
});

describe("add job", () => {
  async function withCapabilities(capabilities: string[]): Promise<string> {
    const project = await expressProject();
    await generateResource("orders", { cwd: project, fields: "title:string", now: NOW, prisma: stubPrisma() });
    const recordPath = path.join(project, ARCHITECTURE_RECORD_FILE);
    const record = JSON.parse(await readFile(recordPath, "utf8"));
    record.capabilities = capabilities;
    await writeFile(recordPath, `${JSON.stringify(record, null, 2)}\n`);
    // What the capabilities will write in phase 2: the worker and the scheduler with their anchors.
    await writeFile(path.join(project, "src/jobs/worker.ts"), "// @praxis:imports\n\nexport const JOBS = {\n  // @praxis:jobs\n};\n");
    await writeFile(path.join(project, "src/jobs/scheduler.ts"), "// @praxis:imports\n\nexport const SCHEDULES = [\n  // @praxis:schedules\n];\n");
    return project;
  }

  it("refuses without background-jobs, naming the capability, and writes nothing", async () => {
    const project = await expressProject();
    await generateResource("orders", { cwd: project, now: NOW, prisma: stubPrisma() });
    const before = await snapshot(project);
    const error = await refusal(generateJob("orders", "send-receipts", { cwd: project }));
    expect([error.code, error.exitCode]).toEqual(["capability_missing", 2]);
    expect(error.message).toContain("needs the background-jobs capability");
    expect(error.message).toContain("praxis.architecture.json lists: no capabilities");
    expect(error.message).toContain("Add it with: praxiflow add capability.background-jobs --dry-run");
    const scheduled = await refusal(generateJob("orders", "close-stale", { cwd: project, schedule: "0 3 * * *" }));
    expect(scheduled.message).toContain("needs the scheduled-jobs capability");
    expect(await snapshot(project)).toEqual(before);
  });

  it("writes the task, exports it, registers it with the worker and writes a test", async () => {
    const project = await withCapabilities(["background-jobs"]);
    const result = await generateJob("orders", "send-receipts", { cwd: project });
    expect(result.summary.job).toBe("orders.sendReceipts");
    expect(result.changes).toEqual([
      { path: "src/jobs/worker.ts", action: "update" },
      { path: "src/modules/orders/index.ts", action: "update" },
      { path: "src/modules/orders/jobs.ts", action: "create" },
      { path: "src/modules/orders/send-receipts.job.test.ts", action: "create" },
    ]);
    expect(await read(project, "src/jobs/worker.ts")).toBe(
      'import { ordersJobs } from "../modules/orders/index.js";\n// @praxis:imports\n\nexport const JOBS = {\n  "orders.sendReceipts": ordersJobs.sendReceipts,\n  // @praxis:jobs\n};\n',
    );
    expect(await read(project, "src/modules/orders/index.ts")).toContain('export { ordersJobs, type JobContext } from "./jobs.js";\n// @praxis:exports');
    expect(await read(project, "src/modules/orders/jobs.ts")).toContain("  async sendReceipts(payload: unknown, context: JobContext): Promise<void> {");
    // A second job reuses the import and the export.
    await generateJob("orders", "archive", { cwd: project });
    expect((await read(project, "src/jobs/worker.ts")).match(/import /g)).toHaveLength(1);
    const again = await refusal(generateJob("orders", "sendReceipts", { cwd: project }));
    expect(again.code).toBe("conflict");
    expect((await refusal(generateJob("orders", "nightly", { cwd: project, schedule: "0 3 * * *" }))).code).toBe("capability_missing");
  });

  it("with --schedule, also lists the job in the scheduler", async () => {
    const project = await withCapabilities(["background-jobs", "scheduled-jobs"]);
    await generateJob("orders", "close-stale", { cwd: project, schedule: "0 3 * * *" });
    expect(await read(project, "src/jobs/scheduler.ts")).toContain('  { name: "orders.closeStale", cron: "0 3 * * *", run: ordersJobs.closeStale },\n  // @praxis:schedules');
  });

  it("wires into the worker and the scheduler the Express jobs capabilities write", async () => {
    const project = await generate(validateConfig({
      schemaVersion: 4,
      name: "app",
      shape: "backend",
      backend: { architecture: "server", stack: "express", auth: { provider: "none" }, capabilities: { requested: ["scheduled-jobs", "email-tasks"] } },
      packageManager: "npm",
    }));
    const record = parseArchitectureRecord(JSON.parse(await read(project, ARCHITECTURE_RECORD_FILE)));
    expect(record.generators).toContain("job");
    expect(record.anchors["src/jobs/worker.ts"]).toEqual(["imports", "platform", "jobs"]);
    expect(record.anchors["src/jobs/scheduler.ts"]).toEqual(["imports", "platform", "schedules"]);
    expect(record.envAccess).toEqual(expect.arrayContaining(["src/jobs/worker.ts", "src/jobs/scheduler.ts"]));
    expect(record.commands).toMatchObject({ worker: "npm run worker", scheduler: "npm run scheduler" });

    await generateResource("orders", { cwd: project, fields: "title:string", now: NOW, prisma: stubPrisma() });
    await generateJob("orders", "send-receipts", { cwd: project });
    await generateJob("orders", "close-stale", { cwd: project, schedule: "0 3 * * *" });
    const worker = await read(project, "src/jobs/worker.ts");
    expect(worker).toContain('import { ordersJobs } from "../modules/orders/index.js";\n// @praxis:imports');
    expect(worker).toContain('  "example.process": exampleJobs.process,\n  "notifications.sendEmail": notificationsJobs.sendEmail,\n  "orders.sendReceipts": ordersJobs.sendReceipts,\n  "orders.closeStale": ordersJobs.closeStale,\n  // @praxis:jobs');
    const scheduler = await read(project, "src/jobs/scheduler.ts");
    expect(scheduler).toContain('  { name: "example.tick", everyMs: 5 * 60_000, run: exampleJobs.tick },\n  { name: "orders.closeStale", cron: "0 3 * * *", run: ordersJobs.closeStale },\n  // @praxis:schedules');

    // A module a capability wrote takes new jobs the same way, without a second export.
    await generateJob("notifications", "send-digest", { cwd: project, schedule: "0 8 * * 1" });
    const jobs = await read(project, "src/modules/notifications/jobs.ts");
    expect(jobs).toContain("  async sendDigest(payload: unknown, context: JobContext): Promise<void> {");
    expect((await read(project, "src/modules/notifications/index.ts")).match(/export \{ notificationsJobs/g)).toHaveLength(1);
    expect((await read(project, "src/jobs/worker.ts")).match(/import \{ notificationsJobs \}/g)).toHaveLength(1);
  });
});

describe("add migration", () => {
  it("writes an empty migration with a header, numbered after the newest", async () => {
    const project = await expressProject();
    const first: GeneratorResult = await generateMigration("Add order status", { cwd: project, now: NOW });
    expect(first.summary.migration).toBe("prisma/migrations/20261222000000_add_order_status");
    const sql = await read(project, "prisma/migrations/20261222000000_add_order_status/migration.sql");
    expect(sql).toMatch(/^-- Migration add_order_status, written by praxiflow add migration\.\n/);
    expect(sql).toContain("--   npm run migrate\n");
    const second = await generateMigration("backfill", { cwd: project, now: NOW });
    expect(second.summary.migration).toBe("prisma/migrations/20261222000001_backfill");
    const again = await refusal(generateMigration("add_order_status", { cwd: project, now: new Date(Date.UTC(2027, 0, 1)) }));
    expect([again.code, again.exitCode]).toEqual(["conflict", 4]);
  });
});

describe("projects the generators do not cover", () => {
  it("refuses a project without praxis.architecture.json, and a Django one", async () => {
    const project = await expressProject();
    await rm(path.join(project, ARCHITECTURE_RECORD_FILE));
    const missing = await refusal(generateMigration("x", { cwd: project }));
    expect([missing.code, missing.exitCode]).toEqual(["not_available", 2]);
    const elsewhere = await refusal(generateMigration("x", { cwd: path.parse(project).root }));
    expect(elsewhere.code).toBe("project_not_found");
  });

  it("refuses a generator that does not apply to the backend, naming the one to use", async () => {
    const project = await expressProject();
    await generateMigration("first", { cwd: project, now: NOW });
    const recordPath = path.join(project, ARCHITECTURE_RECORD_FILE);
    const serverless = buildArchitectureRecord({ platform: "convex", capabilities: [], features: [], praxisVersion: parseArchitectureRecord(JSON.parse(await readFile(recordPath, "utf8"))).praxisVersion, packageManager: "npm" });
    await writeFile(recordPath, `${JSON.stringify(serverless, null, 2)}\n`);
    const error = await refusal(generateEndpoint("orders", "GET", "/orders/stats", { cwd: project, now: NOW }));
    expect([error.code, error.exitCode]).toEqual(["not_available", 2]);
    expect(error.message).toContain("praxiflow add endpoint does not apply to a Convex project. On Convex, add a function to a feature with");
  });
});
