import { cp } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { GIN } from "../../../../src/adopt/stacks/gin/index";
import { failedTests, withoutEdits } from "../../../../src/adopt/stacks/gin/checks";
import type { GinPlan } from "../../../../src/adopt/stacks/gin/foundation";
import type { GinState } from "../../../../src/adopt/stacks/gin/state";
import { validateConfig } from "../../../../src/config/schema";
import { parseArchitectureRecord } from "../../../../src/foundation";
import { generateEndpoint, generateMigration, generateResource } from "../../../../src/generators";
import { withImport } from "../../../../src/generators/gin";
import { addModule } from "../../../../src/lifecycle/add";
import { runArchitectureCheck } from "../../../../src/lifecycle/architecture";
import { runDoctor } from "../../../../src/lifecycle/doctor";
import { gooseMigration, nextVersion, withGoModule } from "../../../../src/lifecycle/goProject";
import { runUpgrade } from "../../../../src/lifecycle/upgrade";
import { readProject } from "../../../../src/adopt/repository";
import { cleanupScratch, commit, git, read, scratch, snapshot, write } from "../../helpers";
import { adoptedByHand, withGoose } from "./handAdopted";

/*
 * The flat Gin API adopted by hand, as stage 3 sees it, with what somebody
 * can leave wrong; and what the Praxis commands do on it afterwards.
 */

afterAll(cleanupScratch);

const NOW = new Date(Date.UTC(2026, 11, 30, 9, 0, 0));
let adopted: string;
let state: GinState;
let plan: GinPlan;

beforeAll(async () => {
  const done = await adoptedByHand();
  adopted = done.root;
  commit(adopted, "adopted");
  state = { ...done.state, startCommit: git(adopted, "rev-parse", "main").trim(), app: { ...done.state.app, build: "go build -o ./.praxis-adopt/app ./cmd/api" } };
  state.started = { start: state.app.start, portVariable: state.app.portVariable, port: state.app.port, environment: ["ADMIN_NAME"] };
  state.environment = { ADMIN_NAME: "the-keeper" };
  plan = await GIN.plan(adopted, validateConfig(state.config), done.detected, state) as GinPlan;
}, 120_000);

const copy = async () => {
  const root = path.join(await scratch(), "toolshed");
  await cp(adopted, root, { recursive: true });
  return root;
};
const edit = async (root: string, file: string, from: string, to: string) => {
  const text = await read(root, file);
  expect(text.split(from), `${file}: ${from}`).toHaveLength(2);
  await write(root, { [file]: text.replace(from, () => to) });
};
const rules = async (root: string, given = state) => (await GIN.inspect(root, given, plan)).map((item) => `${item.rule.replace("adopt/", "")} ${item.file}`);

describe("the checks of stage 3", () => {
  it("find nothing in a finished move", async () => {
    expect(await rules(adopted)).toEqual([]);
    expect(GIN.frozen(adopted, state)).toEqual([]);
    expect(await GIN.anchors(adopted)).toEqual([]);
  });

  it("name what is left, with the file and the fix", async () => {
    const root = await copy();
    await write(root, { "cmd/server/main.go": "package main\n\nfunc main() {}\n", "cmd/migrate": null, "migrations/000001_init.up.sql": await read(root, "db/migrations/000001_init.up.sql") });
    commit(root);
    // Migrations in two folders are for the check to explain, not a reason to refuse the project.
    expect((await GIN.detect(await readProject(root))).blockers.map((item) => item.code).filter((code) => !GIN.caused("move").includes(code))).toEqual(["already-praxis"]);
    expect(await rules(root)).toEqual(["entry-left cmd/server/main.go", "migrate-missing cmd/migrate/main.go", "migrations-moved migrations/000001_init.up.sql"]);
    await write(root, { "db/migrations/000002_loans.up.sql": null, "go.mod": (await read(root, "go.mod")).replace("module github.com/acme/toolshed", "module github.com/acme/other") });
    commit(root);
    expect(await rules(root)).toEqual(expect.arrayContaining(["module-changed go.mod", "migrations-moved db/migrations"]));
    expect(GIN.frozen(root, state)).toMatchObject([{ rule: "adopt/migration-changed", file: "migrations/000002_loans.up.sql" }]);
  });

  it("do not let an old migration change where it is now", async () => {
    const root = await copy();
    await edit(root, "db/migrations/000002_loans.up.sql", "late_fee integer NOT NULL DEFAULT 0", "late_fee bigint NOT NULL DEFAULT 0");
    commit(root);
    expect(GIN.frozen(root, state)).toMatchObject([{ rule: "adopt/migration-changed", message: expect.stringContaining("may be applied on a live database") }]);
  });

  it("keep the start command, the port, the variables, the timeouts and Gin's settings", async () => {
    const app = (change: Partial<GinState["app"]>) => ({ ...state, app: { ...state.app, ...change } });
    expect(await rules(adopted, app({ start: "./.praxis-adopt/app serve" }))).toEqual(["start-changed praxis.adoption.json"]);
    expect(await rules(adopted, app({ portVariable: "HTTP_PORT" }))).toEqual(["start-changed praxis.adoption.json"]);
    expect(await rules(adopted, { ...state, environment: { ADMIN_NAME: "x", NEW: "y" } })).toEqual(["start-changed praxis.adoption.json"]);
    const root = await copy();
    await edit(root, "internal/http/server.go", "		IdleTimeout:       120 * time.Second,\n", "		IdleTimeout:       120 * time.Second,\n		WriteTimeout:      cfg.RequestTimeout,\n");
    await edit(root, "internal/http/server.go", "	engine := gin.New()\n", "	engine := gin.New()\n	engine.RedirectTrailingSlash = false\n");
    const [found] = await GIN.inspect(root, state, plan);
    expect(found).toMatchObject({ rule: "adopt/settings-changed" });
    expect(found.message).toMatch(/http\.Server\.WriteTimeout: not set before, cfg\.RequestTimeout now\n- engine\.RedirectTrailingSlash: true before, false now/);
  });

  it("take the server the API listens on, not another one, and a service field however it is laid out", async () => {
    const root = await copy();
    await edit(root, "cmd/api/main.go", "	// @praxis:startup\n", '	numbers := &http.Server{Addr: ":" + metricsPort, Handler: router, ReadHeaderTimeout: time.Second}\n	_ = numbers\n	// @praxis:startup\n');
    expect(await rules(root)).toEqual([]);
    await edit(root, "internal/modules/tools/handler.go", "type handler struct {\n	service *Service\n}", "type handler struct{ service   *Service }");
    expect(await GIN.anchors(root)).toEqual([]);
  });

  it("stop what comes with the reference and changes what a request gets: a limit for statements, a store of answers, headers", async () => {
    const root = await copy();
    await edit(root, "internal/config/config.go", 'r.milliseconds("DATABASE_STATEMENT_TIMEOUT_MS", 0,', 'r.milliseconds("DATABASE_STATEMENT_TIMEOUT_MS", 5_000,');
    expect((await GIN.inspect(root, state, plan)).map((item) => item.message).join()).toContain("RuntimeParams[statement_timeout]: not set before, 5000 ms");
    const second = await copy();
    await edit(second, "cmd/api/main.go", "		Log:            log,\n", "		Log:            log,\n		Idempotency:    store,\n");
    await edit(second, "cmd/api/main.go", "SecurityHeaders: true, ", "");
    const [found] = await GIN.inspect(second, state, plan);
    expect(found).toMatchObject({ rule: "adopt/baseline-added", file: "cmd/api/main.go" });
    expect(found.message).toMatch(/Idempotency store.*; Praxis's security headers\./);
  });

  it("want the variable the hosting gives the database's address in", async () => {
    expect(await rules(adopted, { ...state, databaseVariable: "SHED_DB_URL" })).toEqual(["database-variable internal/config/config.go"]);
  });

  it("do not let the exclude list hide what the commands work on", async () => {
    expect(await rules(adopted, { ...state, exclude: ["internal/", "docs/"] })).toEqual(expect.arrayContaining(["exclude praxis.adoption.json"]));
    expect(await rules(adopted, { ...state, exclude: ["docs/", ".golangci.yml"] })).toEqual([]);
  });

  it("want modules the endpoint generator's code compiles in", async () => {
    const root = await copy();
    await edit(root, "internal/modules/tools/handler.go", "// @praxis:handlers\n", "");
    await edit(root, "internal/modules/loans/module.go", "	h := handler{service: service}\n", "	handlers := handler{service: service}\n");
    await edit(root, "internal/modules/members/members_test.go", "func testEngine(", "func engineFor(");
    const found = await GIN.anchors(root);
    expect(found.map((item) => item.file)).toEqual(["internal/modules/loans", "internal/modules/members", "internal/modules/tools"]);
    expect(found[0].message).toContain("h := handler{service: service}, before @praxis:endpoints (module.go)");
    expect(found[1].message).toContain("func testEngine(t *testing.T, ...)");
    expect(found[2].message).toContain("@praxis:handlers");
  });

  it("list the commands a host may have", async () => {
    const changed = await GIN.commands(adopted, state);
    expect(changed).toEqual(expect.arrayContaining([
      { name: "the package to build", before: "go build ./cmd/server", after: "go build ./cmd/api" },
      { name: "make migrate", before: 'migrate -path migrations -database "$(DATABASE_URL)" up', after: "go run ./cmd/migrate" },
    ]));
    // The image still starts as it did.
    expect(changed.map((item) => item.name)).not.toContain("Dockerfile, CMD");
    const root = await copy();
    await edit(root, "Dockerfile", 'CMD ["toolshed"]', 'ENTRYPOINT ["/api"]');
    expect(await GIN.commands(root, state)).toContainEqual({ name: "Dockerfile, CMD", before: '["toolshed"]', after: null });
  });

  it("never ask to edit what the linter finds in code that was there", () => {
    const finding = { file: "a.go", line: 1, rule: "lint/error", message: "G404: weak random", fix: "Fix the lint error at a.go:1" };
    expect(withoutEdits([finding, { ...finding, rule: "go-arch-lint/http" }]).map((item) => item.fix)).toEqual([expect.stringMatching(/do not change it: .*linters\.exclusions\.rules/), "Fix the lint error at a.go:1"]);
    expect(failedTests({ code: 1, output: "exit status 1" }).output).toBe("exit status 1");
  });
});

describe("an adopted project", () => {
  it("has no error in doctor and the architecture check, and says which tool it keeps", async () => {
    const report = await runDoctor({ cwd: adopted });
    expect(report.findings.filter((item) => item.severity !== "info").map((item) => `${item.code} ${item.file} ${item.message}`)).toEqual([]);
    const check = await runArchitectureCheck(adopted);
    expect(check.findings.filter((item) => item.severity !== "info")).toEqual([]);
    expect(parseArchitectureRecord(JSON.parse(await read(adopted, "praxis.architecture.json")))).toMatchObject({ apiPrefix: "/api", migrationTool: { name: "golang-migrate" }, features: ["loans", "members", "tools"] });
    const decision = await read(adopted, "docs/decisions/0002-adopt-praxis.md");
    expect(decision).toContain("The migrations stay golang-migrate's, with its table `schema_migrations`");
    expect(decision).toContain("the Go module stays `github.com/acme/toolshed`");
  });

  it("breaks the rules like any project when somebody does", async () => {
    const root = await copy();
    await edit(root, "internal/modules/tools/service.go", 'import (\n	"context"\n', 'import (\n	"context"\n	"os"\n\n	"github.com/acme/toolshed/internal/platform/database"\n');
    await edit(root, "internal/modules/tools/service.go", "// List is the newest tools.\n", 'var _, _ = os.Getenv("X"), database.New\n\n// List is the newest tools.\n');
    const found = (await runArchitectureCheck(root)).findings.filter((item) => item.severity === "error").map((item) => `${item.rule} ${item.file}`);
    expect(found).toEqual(expect.arrayContaining(["env-outside-config internal/modules/tools/service.go"]));
    expect(found.length).toBeGreaterThan(1);
  });

  it("takes generated code in its own module path, prefix and migration format", async () => {
    const root = await copy();
    const result = await generateResource("invoices", { cwd: root, fields: "title:string,toolId:ref(tools)", now: NOW });
    expect(result.summary.migration).toBe("db/migrations/000004_create_invoices.up.sql");
    expect(await read(root, "internal/modules/invoices/service.go")).toContain('httpx "github.com/acme/toolshed/internal/http"');
    const endpoint = await generateEndpoint("tools", "GET", "/tools/{id}/history", { cwd: root });
    // It cannot know this application's sign-in, and says so.
    for (const { notes } of [result, endpoint]) expect(notes).toEqual([expect.stringContaining("anybody can call it")]);
    expect(await read(root, "internal/modules/tools/module.go")).toContain('api.GET("/tools/:id/history", h.');
    expect((await runArchitectureCheck(root)).findings.filter((item) => item.severity === "error")).toEqual([]);
  });

  it("gets the imports a new endpoint needs in a module that had no use for them", async () => {
    const root = await copy();
    const handler = "package tools\n\nimport (\n	\"strings\"\n\n	\"github.com/gin-gonic/gin\"\n)\n\ntype handler struct{ service *Service }\n\nfunc (h handler) get(c *gin.Context) { _ = strings.ToLower(c.Param(\"id\")) }\n\n// @praxis:handlers\n";
    await write(root, { "internal/modules/tools/handler.go": handler });
    await generateEndpoint("tools", "POST", "/tools/{id}/check", { cwd: root });
    expect(await read(root, "internal/modules/tools/handler.go")).toMatch(/^package tools\n\nimport \(\n\t"net\/http"\n\t"strings"\n\n\t"github.com\/gin-gonic\/gin"\n\n\thttpx "github.com\/acme\/toolshed\/internal\/http"\n\)\n/);
  });

  it("finds a place for an import in every layout", () => {
    expect(withImport("package a\n\nfunc b() {}\n", "net/http", "http")).toBe('package a\n\nimport "net/http"\n\nfunc b() {}\n');
    expect(withImport('package a\n\nimport "fmt"\n\nfunc b() {}\n', "net/http", "http")).toBe('package a\n\nimport "fmt"\nimport "net/http"\n\nfunc b() {}\n');
    const own = 'package a\n\nimport (\n	"example.com/x/internal/config"\n	"example.com/x/internal/platform"\n)\n';
    expect(withImport(own, "example.com/x/internal/http", "httpx")).toContain('config"\n	httpx "example.com/x/internal/http"\n	"example.com/x/internal/platform"\n)');
    // There under that name, or under another one the new code does not use.
    expect(withImport('package a\n\nimport (\n	httpx "example.com/x/internal/http"\n)\n', "example.com/x/internal/http", "httpx").match(/httpx/g)).toHaveLength(1);
    expect(withImport('package a\n\nimport web "net/http"\n', "net/http", "http")).toContain('import "net/http"');
  });

  it("takes a capability: its files import this module, and its migration comes after the last", async () => {
    const root = await copy();
    const result = await addModule("capability.fine-grained-auth", { cwd: root, install: false });
    const files = result.changes.map((change) => change.path);
    const migrations = files.filter((file) => file.startsWith("db/migrations/")).map((file) => path.basename(file));
    expect(migrations.map((file) => file.slice(0, 6))).toEqual(["000004", "000004", "000005", "000005"]);
    expect(migrations.map((file) => file.replace(/^\d+/, "")).sort()).toEqual(["_auth.down.sql", "_auth.up.sql", "_roles.down.sql", "_roles.up.sql"]);
    for (const file of files.filter((name) => name.endsWith(".go"))) expect(await read(root, file), file).not.toMatch(/"example\.com\//);
    // Once they are there they are the same files, whatever today is.
    expect((await runDoctor({ cwd: root })).findings.filter((item) => item.severity === "error" && item.file?.startsWith("db/"))).toEqual([]);
  }, 60_000);

  it("refuses a capability whose table or migration the project has itself, and writes nothing", async () => {
    const root = await copy();
    await write(root, { "db/migrations/000004_people.up.sql": "-- the shed's own\nCREATE TABLE IF NOT EXISTS public.users (id int);\n", "db/migrations/000005_auth.up.sql": "SELECT 1;\n" });
    const old = await snapshot(root, [".git"]);
    const error = await addModule("capability.jwt-auth", { cwd: root, install: false }).catch((reason: Error) => reason) as Error;
    expect(error.message).toContain("The project has a table users of its own (db/migrations/000004_people.up.sql)");
    expect(error.message).toContain("db/migrations/000005_auth.up.sql is the project's own migration");
    expect(await snapshot(root, [".git"])).toEqual(old);
  }, 60_000);

  it("is left as it is by an upgrade to the same version", async () => {
    const root = await copy();
    commit(root);
    const old = await snapshot(root, [".git"]);
    await runUpgrade({ cwd: root });
    expect(await snapshot(root, [".git"])).toEqual(old);
  }, 60_000);
});

describe("an adopted project with goose", () => {
  it("gets every new migration in goose's format, after its last one", async () => {
    const { root } = await adoptedByHand(withGoose("shed_versions"));
    expect((await runDoctor({ cwd: root })).findings.filter((item) => item.severity === "error")).toEqual([]);
    const record = JSON.parse(await read(root, "praxis.architecture.json"));
    expect(record.migrationTool).toEqual({ name: "goose", table: "shed_versions", atStart: true });
    // It migrates as it starts, and nothing Praxis writes says otherwise.
    expect(await read(root, "AGENTS.md")).toContain("cmd/migrate applies it with goose, and the API does as it starts.");
    for (const file of ["AGENTS.md", "ARCHITECTURE.md", "Makefile", "docs/operations.md", "cmd/migrate/main.go"]) expect(await read(root, file), file).not.toMatch(/never (at API start|migrates at start|when the API)|only way migrations/i);
    expect(await read(root, "ARCHITECTURE.md")).toContain("db/migrations/<version>_<name>.sql, with -- +goose Up and -- +goose Down in it");
    const resource = await generateResource("invoices", { cwd: root, fields: "title:string,toolId:ref(tools)", now: NOW });
    expect(resource.summary.migration).toBe("db/migrations/00004_create_invoices.sql");
    expect(await read(root, resource.summary.migration!)).toMatch(/^-- \+goose Up\n[\s\S]*CREATE TABLE invoices \([\s\S]*\n-- \+goose Down\nDROP TABLE invoices;\n$/);
    const empty = await generateMigration("note_the_shelf", { cwd: root, now: NOW });
    const text = await read(root, empty.summary.migration!);
    expect(empty.summary.migration).toBe("db/migrations/00005_note_the_shelf.sql");
    // goose reads every comment with +goose in it as an instruction.
    expect(text.match(/\+goose .*/g)).toEqual(["+goose Up", "+goose Down"]);
    await expect(generateMigration("note_the_shelf", { cwd: root, now: NOW })).rejects.toThrow("00005_note_the_shelf.sql");
  }, 60_000);
});

describe("migrations of another tool", () => {
  it("are numbered the way the project numbers them, after the last, also when its number is larger than today's", () => {
    expect(nextVersion(["000001_a.up.sql", "000001_a.down.sql", "000002_b.up.sql"], NOW)).toBe("000003");
    expect(nextVersion(["9_a.sql", "10_b.sql"], NOW)).toBe("11");
    expect(nextVersion([], NOW)).toBe("20261230000000");
    expect(nextVersion(["20261229_a.sql"], NOW)).toBe("20261230000000");
    expect(nextVersion(["20301231235959_x.sql"], NOW)).toBe("20310101000000");
    expect(nextVersion(["1798620000000000000_nano.sql"], NOW)).toBe("1798620000000000001");
  });

  it("keep a function's body whole in goose, and a name that only starts alike", () => {
    expect(gooseMigration("CREATE FUNCTION a() AS $$ BEGIN; END; $$;\n", "DROP FUNCTION a();\n")).toBe("-- +goose Up\n-- +goose StatementBegin\nCREATE FUNCTION a() AS $$ BEGIN; END; $$;\n-- +goose StatementEnd\n\n-- +goose Down\nDROP FUNCTION a();\n");
    expect(withGoModule('"example.com/shop/x" "example.com/shop-admin/x" example.com/shop', { template: "example.com/shop", module: "acme.dev/shop" })).toBe('"acme.dev/shop/x" "example.com/shop-admin/x" acme.dev/shop');
  });
});
