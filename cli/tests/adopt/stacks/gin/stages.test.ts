import { existsSync, readFileSync } from "node:fs";
import { chmod } from "node:fs/promises";
import net from "node:net";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { referenceFolder } from "../../../../src/adopt/handover";
import { adopt, cleanupScratch, commit, git, read, scratch, snapshot, write } from "../../helpers";
import { shed, withGoose } from "./handAdopted";

/*
 * Stages 1 and 2 and the start of 3, run for real except for two programs
 * found first on PATH: docker, and go, which "builds" fake/server.mjs. The
 * schema the migrations make is in fake/schema.sql. e2e.test.ts does the same
 * with the real ones.
 */

afterAll(cleanupScratch);

const ROUTER = `package api

import (
	"github.com/gin-gonic/gin"

	"github.com/acme/toolshed/internal/store"
)

func NewRouter(s *store.Store, admin string) *gin.Engine {
	r := gin.New()
	r.GET("/api/tools", list)
	r.POST("/api/members", list)
	return r
}

func list(c *gin.Context) {}
`;
const SERVER = `#!/usr/bin/env node
import http from "node:http";
if (process.env.PGSERVICEFILE !== undefined) { console.error("PGSERVICEFILE not supported"); process.exit(2); }
if (!process.env.ADMIN_NAME) { console.error("ADMIN_NAME is required"); process.exit(1); }
http.createServer((request, response) => {
  const { pathname } = new URL(request.url, "http://localhost");
  response.setHeader("content-type", "application/json");
  if (request.method === "GET" && pathname === "/api/tools") return response.end('{"tools":[{"title":"Saw","dailyFee":5}]}');
  if (request.method === "GET" && pathname === "/api/tools/") return response.writeHead(301, { location: "/api/tools" }).end();
  if (request.method === "POST" && pathname === "/api/members") return response.writeHead(201).end('{"id":"1"}');
  response.writeHead(404).end('{"error":"nothing here"}');
}).listen(process.env.PORT);
`;
const table = (name: string, columns: string) => `--\n-- Name: ${name}; Type: TABLE; Schema: public; Owner: -\n--\n\nCREATE TABLE public.${name} (\n${columns}\n);\n\n`;
const SCHEMA = `--\n-- PostgreSQL database dump\n--\n\\restrict x\nSET x = 1;\n\n${table("tools", "    id uuid NOT NULL,\n    title text NOT NULL")}--\n-- Name: loans own_loans; Type: POLICY; Schema: public; Owner: -\n--\n\nCREATE POLICY own_loans ON public.loans USING ((member_id = 1));\n\n`;
const TEST = `import assert from "node:assert/strict";
import { test } from "node:test";
test("lists tools", async () => {
  const response = await fetch(process.env.BASE_URL + "/api/tools");
  assert.equal(response.status, 200);
  assert.equal((await response.json()).tools.length, 1);
});
test("registers", async () => {
  assert.equal((await fetch(process.env.BASE_URL + "/api/members", { method: "POST" })).status, 201);
});
`;

let tools: string;
let before: NodeJS.ProcessEnv;
let sockets: net.Server[];
const calls = () => readFileSync(path.join(tools, "log"), "utf8").split("\n").filter(Boolean);

beforeEach(async () => {
  before = { ...process.env };
  tools = await scratch("praxis-adopt-tools-");
  const listener = net.createServer((socket) => { socket.on("error", () => undefined).end(); });
  sockets = [listener];
  await new Promise<void>((resolve) => listener.listen(0, "127.0.0.1", resolve));
  const { port } = listener.address() as net.AddressInfo;
  const log = path.join(tools, "log");
  await write(tools, {
    log: "",
    docker: `#!/bin/sh
case "$1" in
  port) echo "127.0.0.1:${port}";;
  ps) echo "abc123 127.0.0.1:${port}->5432/tcp";;
  exec) case "$*" in *pg_dump*) cat fake/schema.sql; [ -f fake/migrated ] || ls internal/store/migrations migrations db/migrations 2>/dev/null | grep -q praxis_core && printf '%s' '${table("idempotency_keys", "    scope text")}';; esac;;
esac
exit 0
`,
    go: `#!/bin/sh
echo "go $*" | sed 's#postgresql://[^ ]*/#DB/#g' >> "${log}"
case "$1" in
  build) [ -f fake/broken ] && { echo "internal/store/store.go:1:1: undefined: x" >&2; exit 1; }
    [ "$2" = -o ] && { mkdir -p .praxis-adopt; cp fake/server.mjs .praxis-adopt/app; chmod +x .praxis-adopt/app; };;
  test) [ -f fake/failing ] && { cat fake/failing; exit 1; };;
esac
exit 0
`,
  });
  for (const tool of ["docker", "go"]) await chmod(path.join(tools, tool), 0o755);
  Object.assign(process.env, { TMPDIR: tools, PATH: `${tools}${path.delimiter}${process.env.PATH}`, DATABASE_URL: "postgresql://app:sekrit@db.acme.io/live" });
});
afterEach(async () => {
  process.env = before;
  await Promise.all(sockets.map((socket) => new Promise((resolve) => socket.close(resolve))));
});

/** An adoption in stage 1, with its tests written and committed. */
async function started(changes: Record<string, string | null> = {}): Promise<string> {
  const root = await shed({ "internal/api/router.go": ROUTER, "internal/api/auth.go": null, "internal/api/tools.go": null, "internal/api/loans.go": null, "fake/server.mjs": SERVER, "fake/schema.sql": SCHEMA, ...changes });
  expect((await adopt(root)).exitCode).toBe(0);
  await correct(root, (state) => { state.environment.ADMIN_NAME = "the-keeper"; });
  await write(root, { "test/behaviour/tools.behaviour.mjs": TEST });
  commit(root, "behaviour tests");
  return root;
}
async function correct(root: string, change: (state: any) => void): Promise<void> {
  const state = JSON.parse(await read(root, "praxis.adoption.json"));
  change(state);
  await write(root, { "praxis.adoption.json": `${JSON.stringify(state, null, 2)}\n` });
}
/** The same after stage 1, with what it wrote committed. */
async function founded(changes?: Record<string, string | null>): Promise<string> {
  const root = await started(changes);
  const { data } = await adopt(root, "--next");
  expect(data.findings).toEqual([]);
  commit(root, "stage 2");
  return root;
}
const rules = (data: { findings: Array<{ rule: string }> }) => data.findings.map((item) => item.rule);

describe("stage 1, record behaviour", () => {
  it("runs the old code with its own tool, records the answers and the schema, and adds files beside the project's", async () => {
    const root = await started();
    const old = await snapshot(root);
    const { data, exitCode } = await adopt(root, "--next");
    expect(data.findings).toEqual([]);
    expect(exitCode).toBe(0);
    const tool = "go run -tags=postgres github.com/golang-migrate/migrate/v4/cmd/migrate@v4.20.1 -path migrations -database DB";
    expect(calls()).toEqual(["go mod download", "go build -o ./.praxis-adopt/app ./cmd/server", `${tool}/tests?sslmode=disable up`, `${tool}/behaviour?sslmode=disable up`, "go test ./...", `${tool}/again?sslmode=disable up`]);
    const answers = JSON.parse(await read(root, "praxis.adoption.answers.json"));
    expect(answers.schema).toEqual({ "POLICY public.loans own_loans": "CREATE POLICY own_loans ON public.loans USING ((member_id = 1));", "TABLE public.tools": "CREATE TABLE public.tools (\n    id uuid NOT NULL,\n    title text NOT NULL\n);" });
    expect(answers.answers["GET /api/tools 200"].fields).toMatchObject({ "tools[].title": "string" });
    const now = await snapshot(root);
    for (const [file, hash] of Object.entries(old)) if (!["go.mod", "praxis.adoption.json"].includes(file)) expect(now[file], file).toBe(hash);
    expect(await read(root, "go.mod")).toBe(`${git(root, "show", "HEAD:go.mod")}\nrequire (\n\tgithub.com/golang-migrate/migrate/v4 v4.20.1\n)\n`);
    // The new files belong to this module, and use its tool.
    expect(await read(root, "internal/http/server.go")).toContain('"github.com/acme/toolshed/internal/config"');
    expect(await read(root, "internal/platform/database/migrate.go")).toContain("golang-migrate/migrate/v4/source/iofs");
    expect(Object.keys(now).filter((file) => /"example\.com\//.test(readFileSync(path.join(root, file), "utf8")) && file.endsWith(".go"))).toEqual([]);
    expect(data.steps.map((step: { do: string }) => step.do).join("\n")).toContain("Run go mod tidy and commit both files.");
  }, 120_000);

  it("leaves the database of an application that migrates at start empty", async () => {
    const root = await started(withGoose("shed_versions"));
    expect((await adopt(root, "--next")).data.findings).toEqual([]);
    const tool = calls().filter((line) => line.includes("cmd/goose"));
    expect(tool).toEqual([expect.stringMatching(/cmd\/goose@v3\.30\.2 -dir internal\/store\/migrations -table shed_versions postgres DB\/tests\?sslmode=disable up$/)]);
    expect(await read(root, "internal/platform/database/migrate.go")).toContain('const migrationsTable = "shed_versions"');
  }, 120_000);

  it.each<[string, Record<string, string>, string, RegExp]>([
    ["a project that does not build", { "fake/broken": "" }, "adopt/build", /undefined: x/],
    ["its own tests, by the name of the one that fails", { "fake/failing": `=== RUN\n--- FAIL: TestFee (0.00s)\n    fees_test.go:9: got 1\n--- PASS: TestOther (0.00s)\n    said something\nFAIL\nFAIL\tgithub.com/acme/toolshed/internal/fees\t0.1s\n${"ok  \tgithub.com/acme/toolshed/internal/x\t0.1s\n".repeat(30)}FAIL\n` }, "adopt/tests", /failed: --- FAIL: TestFee[\s\S]*got 1\n\s*FAIL\tgithub\.com\/acme\/toolshed\/internal\/fees[^\n]*$/],
  ])("stops at %s", async (_name, files, rule, message) => {
    const root = await started(files);
    const { data } = await adopt(root, "--next");
    expect(rules(data)).toEqual([rule]);
    expect(data.findings[0].message).toMatch(message);
  }, 120_000);
});

describe("stage 2, add what is missing", () => {
  it("passes when nothing changed, and gives stage 3 a reference in this project's words", async () => {
    const root = await founded({ ".env.example": "PORT=\nDATABASE_URL=\nLOG_LEVEL=\nRATE_LIMIT_MAX=\n" });
    const { data } = await adopt(root, "--next");
    expect(data.findings).toEqual([]);
    expect(data).toMatchObject({ ok: true, stage: "move" });
    expect(calls()).toContain("go build ./...");
    const reference = (file: string) => read(referenceFolder(root), file);
    const server = await reference("internal/http/server.go");
    expect(server).toContain("ReadHeaderTimeout: 10 * time.Second,\n		IdleTimeout:       120 * time.Second,\n	}\n}");
    expect(server).not.toMatch(/WriteTimeout|SetTrustedProxies|RedirectTrailingSlash/);
    expect(server).toContain("if !opts.Without.SecurityHeaders {");
    expect(await reference("cmd/api/main.go")).toContain("Without: httpx.Without{AccessLog: true, SecurityHeaders: true, CORS: true, RateLimits: true, BodyLimit: true, RequestIDHeader: true, NotFound: true}");
    // Nothing in it waits to change this API: no store of answers, no limit for statements, its port, its own variables.
    expect(await reference("cmd/api/main.go")).not.toMatch(/idempotencyStore|platform\/idempotency/);
    expect(await reference("cmd/api/main.go")).toContain('config.Load(config.Except(os.Getenv, "LOG_LEVEL", "RATE_LIMIT_MAX"))');
    expect(await reference("internal/config/config.go")).toMatch(/const DefaultPort = 9000[\s\S]*DATABASE_POOL_MAX", 0,[\s\S]*DATABASE_STATEMENT_TIMEOUT_MS", 0,[\s\S]*DATABASE_CONNECT_TIMEOUT_MS", 0,/);
    expect(await reference("internal/platform/database/database.go")).toContain("if cfg.StatementTimeout > 0 {");
    expect(await reference("internal/http/server_test.go")).toContain("http.StatusMovedPermanently");
    expect(await reference("internal/modules/examples/module.go")).toContain('api.GET("/examples/:id", h.get)');
    expect(await reference("internal/modules/examples/service.go")).toContain('"github.com/acme/toolshed/internal/http"');
    expect(JSON.parse(await reference("praxis.architecture.json"))).toMatchObject({ apiPrefix: "/api", migrationTool: { name: "golang-migrate" } });
    expect(await reference("AGENTS.md")).toContain("cmd/migrate applies it with golang-migrate.");
    const state = JSON.parse(await read(root, "praxis.adoption.json"));
    expect(state.exclude).toEqual([".github/workflows/ci.yml", "/README.md"]);
    // Every step names what it is about, and none asks for an edit of the logic.
    expect(data.steps[0].do).toContain("Do not change business logic");
    expect(data.steps.map((step: { do: string }) => step.do).join("\n")).toContain("git mv migrations/* db/migrations/");
  }, 120_000);

  it("catches what somebody changed: an answer, the schema, a policy, a migration, a test, the module, a timeout", async () => {
    const root = await founded();
    const good = git(root, "rev-parse", "HEAD").trim();
    const attempt = async (files: Record<string, string | null>) => {
      git(root, "reset", "--quiet", "--hard", good);
      await write(root, files);
      commit(root);
      return (await adopt(root, "--next")).data;
    };
    const answer = await attempt({ "fake/server.mjs": SERVER.replace('"dailyFee":5', '"daily_fee":5') });
    expect(rules(answer)).toEqual(["adopt/answer-changed"]);
    expect(answer.findings[0].message).toContain("the field tools[].dailyFee (number) is gone");
    const slash = await attempt({ "fake/server.mjs": SERVER.replace('pathname === "/api/tools/"', "false") });
    expect(slash.findings).toMatchObject([{ rule: "adopt/path-matching", fix: expect.stringContaining("engine.RedirectTrailingSlash in internal/http/server.go") }]);

    const column = await attempt({ "fake/schema.sql": SCHEMA.replace("title text NOT NULL", "title text") });
    expect(column.findings).toMatchObject([{ rule: "adopt/schema-changed", message: expect.stringContaining("- TABLE public.tools changed, was: title text NOT NULL, is: title text") }]);
    const policy = await attempt({ "fake/schema.sql": SCHEMA.replace("(member_id = 1)", "true") });
    expect(policy.findings[0].message).toContain("POLICY public.loans own_loans changed");
    const migrator = await attempt({ "fake/schema.sql": `${SCHEMA}${table("schema_versions", "    version bigint")}` });
    expect(migrator.findings).toMatchObject([{ rule: "adopt/schema-changed", message: expect.stringContaining("TABLE public.schema_versions is new"), fix: expect.stringMatching(/^schema_versions is Praxis's own migrator/) }]);

    expect(rules(await attempt({ "migrations/000001_init.up.sql": "-- tidied\n" }))).toEqual(["adopt/migration-changed"]);
    expect(rules(await attempt({ "migrations/000002_loans.up.sql": null }))).toEqual(["adopt/migration-changed"]);
    expect(rules(await attempt({ "test/behaviour/tools.behaviour.mjs": TEST.replace("201", "200") }))).toEqual(["adopt/behaviour-changed"]);
    // With another module path, its own imports lead nowhere.
    expect((await attempt({ "go.mod": (await read(root, "go.mod")).replace("acme/toolshed", "acme/shed") })).blockers).toMatchObject([{ code: "no-command" }]);
    expect(rules(await attempt({ "cmd/server/main.go": null, "cmd/api/main.go": git(root, "show", `${good}:cmd/server/main.go`) }))).toEqual(["adopt/entry-changed"]);
    const timeout = await attempt({ "cmd/server/main.go": git(root, "show", `${good}:cmd/server/main.go`).replace("IdleTimeout: ", "WriteTimeout: 30 * time.Second,\n		IdleTimeout: ") });
    expect(timeout.findings).toMatchObject([{ rule: "adopt/settings-changed", message: expect.stringContaining("- http.Server.WriteTimeout: not set before, 30 * time.Second now") }]);
    expect(rules(await attempt({ "internal/platform/locks/locks.go": null }))).toEqual(["adopt/foundation-missing"]);
    expect(rules(await attempt({ "fake/broken": "" }))).toEqual(["adopt/build"]);
    const record = JSON.parse(await read(root, "praxis.adoption.answers.json"));
    expect(rules(await attempt({ "praxis.adoption.answers.json": JSON.stringify({ ...record, schema: {} }) }))).toEqual(["adopt/answers-changed"]);
  }, 300_000);

  it("notices an application that no longer migrates when it starts", async () => {
    const root = await founded(withGoose());
    expect((await adopt(root, "--next")).data.findings).toEqual([]);
    git(root, "reset", "--quiet", "--hard");
    // The fake database has Praxis's tables only while nothing says otherwise.
    await write(tools, { docker: readFileSync(path.join(tools, "docker"), "utf8").replace("grep -q praxis_core", "grep -q nothing") });
    await correct(root, (state) => { state.stage = "foundation"; });
    commit(root);
    expect((await adopt(root, "--next")).data.findings).toMatchObject([{ rule: "adopt/migrates-at-start", file: "cmd/api/main.go" }]);
  }, 120_000);

  it("waits with a package the project has too, and says which", async () => {
    const root = await started({ "internal/config/settings.go": "package config\n\n// Config is the project's own.\ntype Config struct{}\n" });
    const { data } = await adopt(root, "--next");
    expect(data.findings).toEqual([]);
    expect(existsSync(path.join(root, "internal/config/config.go"))).toBe(false);
    expect(data.changes.files.filter((file: string) => file.endsWith(".go")).map((file: string) => path.dirname(file))).toEqual(["idempotency", "lifecycle", "locks", "logger"].map((name) => `internal/platform/${name}`));
    expect(data.changes.later.find((item: { path: string }) => item.path === "internal/config/config.go").reason).toContain("a package of its own in internal/config");
    expect(data.steps.map((step: { do: string }) => step.do).join("\n")).toMatch(/Leave these for stage 3 too[^\n]*internal\/config/);
  }, 120_000);
});
