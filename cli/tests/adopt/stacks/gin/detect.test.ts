import { readFileSync } from "node:fs";
import path from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { adopt, cleanupScratch, commit, read, scratch, snapshot, write } from "../../helpers";
import { FLAT, shed, withGoose } from "./handAdopted";

/* Which Gin repositories praxiflow adopt takes, what it reads from them, and the reason for each it refuses. */

afterAll(cleanupScratch);

const flat = (file: string) => readFileSync(path.join(FLAT, file), "utf8");
const goMod = (change: (text: string) => string) => ({ "go.mod": change(flat("go.mod")) });
const codes = (data: { blockers: Array<{ code: string }> }) => data.blockers.map((item) => item.code);

describe("a Gin backend that can be adopted", () => {
  it("is read as it is: versions, commands, port, variables, routes and migrations", async () => {
    const root = await shed();
    const before = await snapshot(root);
    const { data, exitCode } = await adopt(root, "--check");
    expect(data.blockers).toEqual([]);
    expect(exitCode).toBe(0);
    expect(data.detected).toEqual({
      stack: "gin",
      name: "toolshed",
      folder: null,
      packageManager: "go",
      versions: { go: "1.25.0", gin: "v1.12.0", pgx: "v5.13.0" },
      app: {
        entry: "cmd/server/main.go", build: "go build -o ./.praxis-adopt/app ./cmd/server", start: "./.praxis-adopt/app", test: "go test ./...",
        portVariable: "PORT", port: 9000, databaseVariables: ["DATABASE_URL", "TEST_DATABASE_URL"], postgresImage: null,
      },
      environment: ["ADMIN_NAME", "DATABASE_URL", "PORT", "TEST_DATABASE_URL"],
      migrations: ["000001_init.up.sql", "000002_loans.up.sql"],
      deployment: [".github/workflows/test.yml", "Dockerfile"],
      routes: [
        ["GET", "/api/loans", 34], ["POST", "/api/loans/:id/return", 35], ["POST", "/api/login", 27], ["POST", "/api/members", 26], ["GET", "/api/tools", 30],
        ["POST", "/api/tools", 32], ["GET", "/api/tools/:id", 31], ["POST", "/api/tools/:id/loans", 33], ["GET", "/healthz", 23],
      ].map(([method, address, line]) => ({ method, path: address, source: `internal/api/router.go:${line}` })),
      module: "github.com/acme/toolshed",
      migrationTool: { name: "golang-migrate" },
      migrationToolVersion: null,
      migrationFolder: "migrations",
      migratesAtStart: false,
      databaseVariable: "DATABASE_URL",
      settings: { server: { ReadHeaderTimeout: "10 * time.Second", IdleTimeout: "120 * time.Second" }, engine: {}, trustedProxies: null, pool: {} },
      commands: [],
      outside: [],
      readme: true,
    });
    expect(data.config).toMatchObject({ name: "toolshed", shape: "backend", backend: { architecture: "server", stack: "gin", auth: { provider: "none" } } });
    // The library of the tool comes with the files that use it; the migration comes after the project's last.
    expect(data.changes.dependencies).toEqual(["github.com/golang-migrate/migrate/v4@v4.20.1"]);
    expect(data.changes.files).toEqual(expect.arrayContaining(["internal/config/config.go", "internal/http/server.go", "internal/platform/database/migrate.go", "openapi/openapi.yaml"]));
    expect(data.changes.files.filter((file: string) => file.startsWith("migrations/"))).toEqual([expect.stringMatching(/^migrations\/000003_praxis_core\.down\.sql$/), expect.stringMatching(/^migrations\/000003_praxis_core\.up\.sql$/)]);
    expect(data.changes.files.filter((file: string) => /_test\.go$|^cmd\/|^db\//.test(file))).toEqual([]);
    expect(await snapshot(root)).toEqual(before);
  });

  it("is read with goose too: embedded, applied at start, in a table of its own", async () => {
    const { data } = await adopt(await shed(withGoose("shed_versions")), "--check");
    expect(data.blockers).toEqual([]);
    expect(data.detected).toMatchObject({ migrationTool: { name: "goose", table: "shed_versions" }, migrationToolVersion: "v3.30.2", migrationFolder: "internal/store/migrations", migratesAtStart: true, migrations: ["00001_init.sql", "00002_loans.sql"] });
    expect(data.changes.dependencies).toEqual([]);
    expect(data.changes.files.filter((file: string) => file.endsWith(".sql"))).toEqual([expect.stringMatching(/^internal\/store\/migrations\/00003_praxis_core\.sql$/)]);
  });

  it("is adopted in its folder of a larger repository", async () => {
    const root = await shed({}, { folder: "server", others: { "Makefile": "api:\n\tcd server && go run ./cmd/server\n" } });
    const { data } = await adopt(root, "--check");
    expect(data.blockers).toEqual([]);
    expect(data.detected).toMatchObject({ folder: "server", name: "toolshed", deployment: expect.arrayContaining(["../Makefile"]) });
    const top = await adopt(path.dirname(root), "--check");
    expect(top.data.blockers).toMatchObject([{ code: "several-applications", message: expect.stringContaining("The Gin application is in server."), fix: expect.stringContaining("--project server") }]);
  });

  it("names the files elsewhere that name a path inside its folder, but never one with values", async () => {
    const root = await shed({}, { folder: "server", others: { "web/guide.tsx": 'import rules from "../server/internal/fees/rules.md";\n', "notes.md": "The server/ folder.\n", ".env.local": "X=server/internal/\n" } });
    expect((await adopt(root, "--check")).data.detected.outside).toEqual(["../web/guide.tsx"]);
  });

  it("knows the variable of the database, and the server of the API beside one for metrics", async () => {
    const main = flat("cmd/server/main.go").replace('os.Getenv("DATABASE_URL")', 'os.Getenv("SHED_DB_URL")').replace("	server := &http.Server{", '	side := &http.Server{Addr: ":" + os.Getenv("METRICS_PORT"), Handler: http.DefaultServeMux, WriteTimeout: time.Second}\n	go side.ListenAndServe()\n	server := &http.Server{');
    const { data } = await adopt(await shed({ "cmd/server/main.go": main }), "--check");
    expect(data.detected).toMatchObject({ databaseVariable: "SHED_DB_URL", settings: { server: { ReadHeaderTimeout: "10 * time.Second", IdleTimeout: "120 * time.Second" } } });
    expect(data.detected.app.databaseVariables).toContain("SHED_DB_URL");
  });

  it.each<[string, (main: string) => string, Record<string, unknown>]>([
    ["an address in a variable", (main) => main.replace('os.Getenv("PORT")', 'os.Getenv("HTTP_ADDR")').replace('port = "9000"', 'port = ":9100"').replace('":" + port', "port"), { start: 'HTTP_ADDR=":$PORT" ./.praxis-adopt/app', portVariable: "PORT", port: 9100 }],
    ["a port that is written down", (main) => main.replace(/\tport := [\s\S]*?\n\t\}\n/, "").replace('":" + port', '":7000"').replace('log.Println("listening on", port)\n', ""), { portVariable: null, port: 7000 }],
    ["r.Run(), which reads PORT", (main) => main.replace(/\tport := [\s\S]*?\n\t\}\n/, "").replace(/\tserver := &http[\s\S]*ListenAndServe\(\)\)/, "\tlog.Fatal(api.NewRouter(store.New(pool), admin).Run())"), { portVariable: "PORT", port: 8080 }],
  ])("starts on the port adopt chooses: %s", async (_name, change, app) => {
    const { data } = await adopt(await shed({ "cmd/server/main.go": change(flat("cmd/server/main.go")) }), "--check");
    expect(data.detected.app).toMatchObject(app);
  });

  it.each<[string, string, string]>([
    ["with the image's arguments", 'ENTRYPOINT ["/usr/local/bin/toolshed", "serve", "--verbose"]', "./.praxis-adopt/app serve --verbose"],
    ["without a shell's", 'CMD ["sh", "-c", "toolshed serve"]', "./.praxis-adopt/app"],
  ])("starts %s", async (_name, line, start) => {
    const { data } = await adopt(await shed({ Dockerfile: flat("Dockerfile").replace('CMD ["toolshed"]', line) }), "--check");
    expect(data.detected.app.start).toBe(start);
  });

  it("knows a worker from the server, and says what it cannot see", async () => {
    const root = await shed({
      "cmd/worker/main.go": 'package main\n\nimport "github.com/acme/toolshed/internal/store"\n\nfunc main() { _ = store.New(nil) }\n',
      "internal/api/extra.go": 'package api\n\nimport "github.com/gin-gonic/gin"\n\n// Extra is mounted by nobody.\nfunc Extra(r *gin.RouterGroup, names []string) {\n\tr.GET("/extra", func(c *gin.Context) {})\n\tfor _, name := range names {\n\t\tr.GET("/by/"+name, func(c *gin.Context) {})\n\t}\n}\n',
      "internal/api/dev.go": "//go:build demo\n\npackage api\n",
      "prod.env": "DATABASE_URL=postgres://x\n",
    });
    const { data } = await adopt(root, "--check");
    expect(data.blockers).toEqual([]);
    expect(data.detected).toMatchObject({ commands: ["cmd/worker/main.go"], app: { entry: "cmd/server/main.go" } });
    expect(data.notes.join("\n")).toMatch(/GET \/extra \(internal\/api\/extra\.go:7\)/);
    expect(data.notes.join("\n")).toMatch(/built only with a tag: demo/);
    expect(data.notes.join("\n")).toMatch(/Committed to Git: prod\.env/);
  });

  it("finds the command that serves through packages between, and not a worker further away", async () => {
    const root = await shed({
      "cmd/server/main.go": 'package main\n\nimport "github.com/acme/toolshed/internal/app"\n\nfunc main() { app.Run() }\n',
      "internal/app/app.go": `package app\n\n${flat("cmd/server/main.go").replace(/^[\s\S]*?package main\n/, "").replace("func main()", "func Run()")}`,
      "internal/tasks/tasks.go": 'package tasks\n\nimport _ "github.com/acme/toolshed/internal/app"\n\nfunc Work() {}\n',
      "cmd/worker/main.go": 'package main\n\nimport "github.com/acme/toolshed/internal/tasks"\n\nfunc main() { tasks.Work() }\n',
    });
    const { data } = await adopt(root, "--check");
    expect(data.blockers).toEqual([]);
    expect(data.detected).toMatchObject({ app: { entry: "cmd/server/main.go", portVariable: "PORT", port: 9000 }, commands: ["cmd/worker/main.go"], settings: { server: { IdleTimeout: "120 * time.Second" } } });
    expect(data.detected.routes).toHaveLength(9);
  });

  it("starts with a state of its own, which names what it does not know", async () => {
    const root = await shed();
    const { data } = await adopt(root);
    expect(data).toMatchObject({ ok: true, stage: "behaviour", files: ["praxis.adoption.json"] });
    const state = JSON.parse(await read(root, "praxis.adoption.json"));
    expect(state).toMatchObject({ module: "github.com/acme/toolshed", migrationFolder: "migrations", lastMigration: "2", migratesAtStart: false, environment: { ADMIN_NAME: "" }, apiPrefix: "/api" });
    commit(root);
    for (const [change, message] of [[{ lastMigration: undefined }, "- lastMigration: "], [{ migrationTool: { name: "tern" } }, "- migrationTool.name: "], [{ extra: 1 }, "Unrecognized key"], [{ environment: { X: "postgres://a@db.acme.io/x" } }, "must not hold a database address (X)"]] as const) {
      await write(root, { "praxis.adoption.json": JSON.stringify({ ...state, ...change }) });
      const wrong = await adopt(root, "--next");
      expect(wrong.exitCode).toBe(2);
      expect(wrong.data.error.message).toContain(message);
    }
  });

  it("takes a configuration that only names the project", async () => {
    const root = await shed();
    const folder = await scratch();
    const config = (backend: object) => JSON.stringify({ schemaVersion: 4, name: "shed", shape: "backend", backend: { architecture: "server", stack: "gin", auth: { provider: "none" }, ...backend } });
    await write(folder, { "ok.json": config({}), "jwt.json": config({ auth: { provider: "jwt" } }), "express.json": config({ stack: "express" }).replace(/\}$/, ',"packageManager":"npm"}') });
    for (const [file, message] of [["jwt.json", "with praxiflow add"], ["express.json", "does not describe a Gin backend"]]) {
      const { data, exitCode } = await adopt(root, "--check", "--config", path.join(folder, file));
      expect(exitCode).toBe(2);
      expect(data.error.message).toContain(message);
    }
    expect((await adopt(root, "--check", "--config", path.join(folder, "ok.json"))).data.config.name).toBe("shed");
  });
});

describe("what is refused, and why", () => {
  const pgx = "	github.com/jackc/pgx/v5 v5.13.0\n";
  const only = (up: string) => ({ migrations: null, "migrations/001_init.sql": up });
  it.each<[string, Record<string, string | null>, string[], RegExp]>([
    ["GORM", goMod((text) => text.replace(pgx, "	gorm.io/gorm v1.31.0\n")), ["no-pgx"], /it uses GORM/],
    ["database/sql with lib/pq", goMod((text) => text.replace(pgx, "	github.com/lib/pq v1.11.0\n")), ["no-pgx"], /it uses lib\/pq/],
    ["MongoDB", goMod((text) => text.replace(pgx, "	go.mongodb.org/mongo-driver/v2 v2.5.0\n")), ["mongodb"], /PostgreSQL only/],
    ["pgx 4", goMod((text) => text.replace(pgx, "	github.com/jackc/pgx/v4 v4.18.3\n")), ["pgx-version"], /pgx v4\.18\.3/],
    ["an old Go", goMod((text) => text.replace("go 1.25.0", "go 1.21")), ["go-version"], /go 1\.21, .* need Go 1\.25/],
    ["an old Gin", goMod((text) => text.replace("gin v1.12.0", "gin v1.7.7")), ["gin-version"], /Gin v1\.7\.7/],
    ["no go.sum", { "go.sum": null }, ["no-lockfile"], /no go\.sum/],
    ["a second module", { "tools/go.mod": "module example.com/tools\n\ngo 1.25\n" }, ["several-applications"], /tools\/go\.mod/],
    ["a frontend beside it", { "web/package.json": '{"dependencies":{"react-dom":"19"}}\n' }, ["frontend-present"], /web\/package\.json is a React project/],
    ["two servers", { "cmd/admin/main.go": flat("cmd/server/main.go") }, ["several-applications"], /cmd\/admin\/main\.go, cmd\/server\/main\.go/],
    ["no migrations", { migrations: null }, ["no-migrations"], /no migration history/],
    ["Atlas", { "atlas.hcl": "env {}\n" }, ["migration-tool"], /are Atlas's/],
    ["tern", only("CREATE TABLE a ();\n---- create above / drop below ----\nDROP TABLE a;\n"), ["migration-tool"], /are tern's/],
    ["dbmate", only("-- migrate:up\nCREATE TABLE a ();\n-- migrate:down\nDROP TABLE a;\n"), ["migration-tool"], /are dbmate's/],
    ["sql-migrate", only("-- +migrate Up\nCREATE TABLE a ();\n"), ["migration-tool"], /are sql-migrate's/],
    ["Flyway", { migrations: null, "sql/V1__init.sql": "CREATE TABLE a ();\n" }, ["migration-tool"], /are Flyway's/],
    ["migrations in two folders", { "more/000003_more.up.sql": "SELECT 1;\n" }, ["migration-folders"], /migrations, more/],
    ["migrations in Go", { ...withGoose(), "internal/store/seed.go": 'package store\n\nimport "github.com/pressly/goose/v3"\n\nfunc init() { goose.AddMigrationContext(nil, nil) }\n' }, ["go-migrations"], /written in Go/],
    ["a table with Praxis's name", { "migrations/000003_keys.up.sql": "CREATE TABLE IF NOT EXISTS public.idempotency_keys (id int);\n" }, ["idempotency-table"], /idempotency_keys/],
    ["a real database address in the code", { "internal/store/dev.go": 'package store\n\nconst dev = "postgres://app:secret@db.acme.io/app"\n' }, ["database-address"], /real host/],
    ["an address made of parts", { ".env.example": "DB_HOST=\n", "cmd/server/main.go": flat("cmd/server/main.go").replace('os.Getenv("DATABASE_URL")', '"postgres://" + os.Getenv("DB_HOST")') }, ["database-parts"], /DB_HOST/],
    ["a Praxis project", { "praxis.config.json": "{}\n" }, ["already-praxis"], /Praxis project/],
  ])("%s", async (_name, changes, expected, message) => {
    const { data, exitCode } = await adopt(await shed(changes), "--check");
    expect(codes(data)).toEqual(expected);
    expect(data.blockers[0].message).toMatch(message);
    expect(exitCode).toBe(1);
    expect(data.blockers[0].message).not.toContain("secret");
  });

  it("a module outside the folder, and a workspace that holds it", async () => {
    const root = await shed({ ...goMod((text) => `${text}\nreplace github.com/acme/shared => ../shared\n`) }, { folder: "server", others: { "go.work": "go 1.25\n\nuse (\n\t./server\n\t./shared\n)\n" } });
    const { data } = await adopt(root, "--check");
    expect(codes(data)).toEqual(["workspace", "outside-code"]);
  });

  it("another Go framework, by name", async () => {
    const root = await shed({ ...goMod((text) => text.replace("github.com/gin-gonic/gin v1.12.0", "github.com/labstack/echo/v4 v4.13.0")) });
    const { data } = await adopt(root, "--check");
    expect(data.blockers).toMatchObject([{ code: "stack-unsupported", message: expect.stringContaining("Praxis's Go stack is Gin") }]);
  });
});
