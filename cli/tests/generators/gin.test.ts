import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { ARCHITECTURE_RECORD_FILE, ArchitectureRecord, parseArchitectureRecord, runArchitectureChecks } from "../../src/foundation";
import { checkGoImports, goImports } from "../../src/foundation/checks";
import { generateEndpoint, generateJob, generateMigration, generateResource, GeneratorError } from "../../src/generators";
import { checkOpenApiRoutes } from "../../src/lifecycle/architecture";
import { parseDocument } from "../../src/lifecycle/client/openapi";
import { goArchLintFindings, isGoArchLintOutput } from "../../src/verify/goarchlint";
import { cleanupScratch, NOW } from "./helpers";
import { generate, proConfig } from "../lifecycle/helpers";

// The generators, the architecture checks and the go-arch-lint reader on a
// server.gin project. The Go code they write is compiled, linted and tested
// by `praxiflow verify` (spec 15 acceptance, run against a real project).

afterAll(cleanupScratch);

const read = (project: string, file: string) => readFile(path.join(project, file), "utf8");

async function refusal(run: Promise<unknown>): Promise<GeneratorError> {
  try {
    await run;
  } catch (error) {
    if (error instanceof GeneratorError) return error;
    throw error;
  }
  throw new Error("expected the generator to refuse");
}

async function record(project: string): Promise<ArchitectureRecord> {
  return parseArchitectureRecord(JSON.parse(await read(project, ARCHITECTURE_RECORD_FILE)));
}

/** Every text file of the project the checks read, by project-relative path. */
async function sources(project: string, files: string[]): Promise<Map<string, string>> {
  const map = new Map<string, string>();
  for (const file of files) map.set(file, await read(project, file));
  return map;
}

async function goFiles(project: string): Promise<string[]> {
  const { readdir } = await import("node:fs/promises");
  const found: string[] = [];
  async function walk(relative: string): Promise<void> {
    for (const entry of await readdir(path.join(project, relative), { withFileTypes: true })) {
      const child = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await walk(child);
      else if (/\.(go|ya?ml|json|mod)$/.test(entry.name)) found.push(child);
    }
  }
  await walk("");
  return found;
}

describe("add resource on Gin", () => {
  it("writes a module, a migration, the OpenAPI paths and the Register call, and the checks pass", async () => {
    const project = await generate(proConfig("go-gin", []));
    const result = await generateResource("orders", { cwd: project, fields: "title:string,price:int", now: NOW });
    expect(result).toMatchObject({
      ok: true,
      generator: "resource",
      status: "written",
      module: "orders",
      summary: { routes: ["GET /api/v1/orders", "POST /api/v1/orders", "GET /api/v1/orders/{id}", "PATCH /api/v1/orders/{id}", "DELETE /api/v1/orders/{id}"] },
    });
    for (const file of ["module.go", "handler.go", "service.go", "repository.go", "dto.go", "errors.go", "orders_test.go", "orders_integration_test.go"]) {
      expect(existsSync(path.join(project, "internal/modules/orders", file)), file).toBe(true);
    }
    const migration = (result.changes ?? []).map((change) => change.path).find((file) => /^db\/migrations\/\d+_create_orders\.up\.sql$/.test(file));
    expect(migration).toBeDefined();
    expect(await read(project, migration!)).toMatch(/CREATE TABLE orders \(/);
    const routes = await read(project, "cmd/api/routes.go");
    expect(routes).toContain("\torders.Register(api, orders.NewService(orders.NewRepository(deps.DB)))\n");
    expect(routes).toContain('"example.com/service/internal/modules/orders"');
    const document = parseDocument(await read(project, "openapi/openapi.yaml"));
    expect(Object.keys(document.paths as object)).toEqual(expect.arrayContaining(["/api/v1/orders", "/api/v1/orders/{id}"]));
    expect((await record(project)).features).toEqual(["orders"]);

    // The repository is the only file that touches pgx; the module follows the layer rules.
    expect(await read(project, "internal/modules/orders/repository.go")).toContain("github.com/jackc/pgx/v5");
    expect(await read(project, "internal/modules/orders/handler.go")).not.toContain("pgx");
    const files = await sources(project, await goFiles(project));
    expect(runArchitectureChecks(await record(project), files).filter((finding) => finding.severity === "error")).toEqual([]);
    expect(checkOpenApiRoutes(await record(project), files)).toEqual([]);
  });

  it.each([undefined, "note:string?,n:int?"])("writes tests gofmt accepts when no field is required (%s)", async (fields) => {
    const project = await generate(proConfig("go-gin", []));
    await generateResource("orders", { cwd: project, fields, now: NOW });
    for (const file of ["orders_test.go", "orders_integration_test.go"]) {
      // gofmt keeps an empty composite literal on one line.
      expect(await read(project, `internal/modules/orders/${file}`), file).not.toMatch(/\{\n\s*\}\)?\n/);
    }
    expect(await read(project, "internal/modules/orders/orders_test.go")).toContain("\treturn map[string]any{}\n");
    expect(await read(project, "internal/modules/orders/orders_integration_test.go")).toContain("store.Create(ctx, OrderValues{})\n");
  });

  it("adds endpoints and migrations, and refuses a route Gin would refuse at startup", async () => {
    const project = await generate(proConfig("go-gin", []));
    await generateResource("orders", { cwd: project, fields: "title:string", now: NOW });
    const endpoint = await generateEndpoint("orders", "POST", "/orders/{id}/cancel", { cwd: project, now: NOW });
    expect(endpoint).toMatchObject({ ok: true, generator: "endpoint", summary: { routes: ["POST /api/v1/orders/{id}/cancel"] } });
    expect(await read(project, "internal/modules/orders/module.go")).toContain('"/orders/:id/cancel"');
    expect(Object.keys(parseDocument(await read(project, "openapi/openapi.yaml")).paths as object)).toContain("/api/v1/orders/{id}/cancel");

    // :orderId where :id already is: gin panics with "wildcard conflicts with existing children".
    const clash = await refusal(generateEndpoint("orders", "GET", "/orders/{orderId}/lines", { cwd: project, now: NOW }));
    expect(clash.message).toContain("Use {id}");
    expect(clash.message).toContain("Nothing was written.");

    const migration = await generateMigration("add_order_status", { cwd: project, now: NOW });
    expect(migration.changes?.map((change) => change.path)).toEqual(expect.arrayContaining([expect.stringMatching(/^db\/migrations\/\d+_add_order_status\.up\.sql$/)]));
    const files = await sources(project, await goFiles(project));
    expect(checkOpenApiRoutes(await record(project), files)).toEqual([]);
  });

  it("adds a job only where the worker exists, at its anchor", async () => {
    const without = await generate(proConfig("go-gin", []));
    await generateResource("orders", { cwd: without, fields: "title:string", now: NOW });
    await refusal(generateJob("orders", "send_receipt", { cwd: without, now: NOW }));

    const project = await generate(proConfig("go-gin", ["background-jobs"]));
    await generateResource("orders", { cwd: project, fields: "title:string", now: NOW });
    const job = await generateJob("orders", "send_receipt", { cwd: project, now: NOW });
    expect(job).toMatchObject({ ok: true, generator: "job" });
    const worker = await read(project, "cmd/worker/main.go");
    expect(worker).toContain("orders.");
    expect(worker).toContain("// @praxis:jobs");
  });
});

describe("architecture checks on Gin", () => {
  it("reads Go imports with their lines, single and grouped", () => {
    expect(goImports('package a\n\nimport "fmt"\n\nimport (\n\t"os"\n\thttpx "example.com/x/internal/http"\n)\n')).toEqual([
      { path: "fmt", line: 3 },
      { path: "os", line: 6 },
      { path: "example.com/x/internal/http", line: 7 },
    ]);
  });

  it("reports a forbidden layer import and data access outside repository.go, at their lines", async () => {
    const project = await generate(proConfig("go-gin", []));
    await generateResource("orders", { cwd: project, fields: "title:string", now: NOW });
    const files = await sources(project, await goFiles(project));
    files.set("internal/platform/locks/bad.go", 'package locks\n\nimport httpx "example.com/service/internal/http"\n\nvar Prefix = httpx.APIPrefix\n');
    files.set("internal/modules/orders/leak.go", 'package orders\n\nimport "github.com/jackc/pgx/v5"\n\nvar leak = pgx.ErrNoRows\n');
    const findings = checkGoImports(await record(project), files);
    expect(findings).toEqual(expect.arrayContaining([
      expect.objectContaining({ file: "internal/platform/locks/bad.go", line: 3, rule: "layer-import", severity: "error", fix: expect.any(String) }),
      expect.objectContaining({ file: "internal/modules/orders/leak.go", line: 3, rule: "data-access", severity: "error", fix: expect.any(String) }),
    ]));
  });

  it("reports an operation the router does not serve and a module that is never mounted", async () => {
    const project = await generate(proConfig("go-gin", []));
    await generateResource("orders", { cwd: project, fields: "title:string", now: NOW });
    const files = await sources(project, await goFiles(project));
    const routes = files.get("cmd/api/routes.go")!;
    // The mount, not the commented example above the anchor.
    files.set("cmd/api/routes.go", routes.replace(/^\torders\.Register\(api, .*\n/m, ""));
    const findings = checkOpenApiRoutes(await record(project), files);
    expect(findings.map((finding) => finding.rule)).toEqual(expect.arrayContaining(["openapi-route-unserved"]));
    expect(findings.some((finding) => finding.file === "internal/modules/orders/module.go" && /does not mount it/.test(finding.message))).toBe(true);
  });
});

describe("the go-arch-lint reader", () => {
  it("turns each violation into a finding with the project-relative file, the line and a fix", () => {
    const output = [
      "\u001b[31mComponent platform shouldn't depend on example.com/shop/internal/http in /work/shop/internal/platform/logger/bad.go:3\u001b[0m",
      "total notices: 1",
    ].join("\n");
    expect(isGoArchLintOutput(output)).toBe(true);
    expect(goArchLintFindings(output, { root: "/work/shop", cwd: "/work/shop", display: "go run github.com/fe3dback/go-arch-lint@v1.19.3 check" })).toEqual([
      expect.objectContaining({
        file: "internal/platform/logger/bad.go",
        line: 3,
        rule: "go-arch-lint/platform",
        fix: expect.stringContaining("go-arch-lint@v1.19.3 check"),
      }),
    ]);
    expect(isGoArchLintOutput("ok  example.com/shop/internal/config\n")).toBe(false);
  });
});
