import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { chmod, cp, rename } from "node:fs/promises";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { detect } from "../../../../src/adopt/detect";
import { EXPRESS_WEB } from "../../../../src/adopt/stacks/express-web/index";
import type { ExpressWebState } from "../../../../src/adopt/stacks/express-web/state";
import { validateConfig } from "../../../../src/config/schema";
import { adopt, cleanupScratch, commit, git, read, scratch, write } from "../../helpers";
import { json, onePackage, shop, text } from "./helpers";

/*
 * The stages of an Express backend with a frontend, run for real except for
 * Docker, npm ci and Prisma, which are found first on PATH, with applications
 * small enough to need no packages. Every rule about the two together is
 * broken once here; those about the backend alone are in ../../stages.test.ts.
 */

const API = `import http from "node:http";
const express = () => {
  const routes = [];
  return { get: (path, handler) => routes.push({ path, handler }), listen: (port) => http.createServer((req, res) => {
    const route = routes.find((item) => item.path === req.url.toLowerCase());
    res.setHeader("content-type", "application/json");
    if (route) return route.handler(req, res);
    res.writeHead(404).end('{"error":"nothing here"}');
  }).listen(port) };
};
// The real one, for whoever reads this: import express from "express";
const app = express();
app.get("/api/orders", (req, res) => res.end('{"orders":[],"total":0}'));
app.listen(process.env.PORT);
`;
/** Copies the site to dist/, with the API's address in it and names that depend on the contents, as a bundler does. */
const BUNDLE = `import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const code = ["src/App.tsx", "src/api.ts"].map((file) => readFileSync(file, "utf8")).join("\\n").replace("import.meta.env.VITE_API_URL", JSON.stringify(process.env.VITE_API_URL ?? null));
const name = "index-" + createHash("sha256").update(code).digest("hex").slice(0, 8) + ".js";
mkdirSync("dist/assets", { recursive: true });
writeFileSync("dist/assets/" + name, code + (process.env.NODE_ENV === "test" ? process.cwd() : ""));
writeFileSync("dist/index.html", readFileSync("index.html", "utf8").replace("/src/main.tsx", "/assets/" + name));
writeFileSync("dist/built.json", JSON.stringify({ at: process.hrtime.bigint().toString(), in: process.cwd() }));
`;
const TESTS = {
  "test/behaviour/orders.behaviour.mjs": `import assert from "node:assert/strict";
import { test } from "node:test";
test("lists orders", async () => {
  const response = await fetch(process.env.BASE_URL + "/api/orders");
  assert.equal(response.status, 200);
  assert.deepEqual((await response.json()).orders, []);
});
`,
};

let tools: string;
let before: NodeJS.ProcessEnv;
beforeEach(async () => {
  before = { ...process.env };
  tools = await scratch("praxis-adopt-tools-");
  const npm = spawnSync("which", ["npm"], { encoding: "utf8" }).stdout.trim();
  await write(tools, {
    log: "",
    docker: `#!/bin/sh\n[ "$1" = port ] && echo "127.0.0.1:1"\nexit 0\n`,
    npm: `#!/bin/sh\nif [ "$1" = ci ]; then mkdir -p node_modules/.bin && cp "${tools}/prisma" node_modules/.bin/prisma; echo "npm ci in $(basename "$PWD")" >> "${tools}/log"; exit 0; fi\nexec "${npm}" "$@"\n`,
    prisma: `#!/bin/sh\necho "prisma $* in $(basename "$PWD")" >> "${tools}/log"\n`,
  });
  for (const tool of ["docker", "npm", "prisma"]) await chmod(path.join(tools, tool), 0o755);
  Object.assign(process.env, { TMPDIR: tools, PATH: `${tools}${path.delimiter}${process.env.PATH}` });
});
afterEach(() => { process.env = before; });
afterAll(cleanupScratch);

const calls = () => readFileSync(path.join(tools, "log"), "utf8").split("\n").filter(Boolean);
const rules = (data: { findings: Array<{ rule: string }> }) => data.findings.map((item) => item.rule);

/** The shop with an API and a site that need no packages. */
async function smallShop(changes: Record<string, string | null> = {}, options: Parameters<typeof shop>[1] = {}): Promise<string> {
  const full = await shop();
  const [server, web] = [await json(full, "server/package.json"), await json(full, "web/package.json")];
  return shop({
    ...Object.fromEntries(["app.ts", "routes", "auth.ts", "errors.ts", "db.ts", "money.ts", "money.test.ts"].map((file) => [`server/src/${file}`, null])),
    "server/docker-compose.yml": null,
    "server/.env.example": "DATABASE_URL=\n",
    "server/src/index.ts": API,
    "server/build.mjs": 'import { cpSync } from "node:fs";\ncpSync("src/index.ts", "dist/index.js");\n',
    "server/package.json": text({ ...server, scripts: { build: "node build.mjs", start: "node dist/index.js" } }),
    "web/build.mjs": BUNDLE,
    "web/package.json": text({ ...web, scripts: { build: "node build.mjs", typecheck: "node -e 0" } }),
    ...changes,
  }, options);
}

async function correct(root: string, change: (state: ExpressWebState) => void): Promise<void> {
  const state = JSON.parse(await read(root, "praxis.adoption.json")) as ExpressWebState;
  change(state);
  await write(root, { "praxis.adoption.json": `${JSON.stringify(state, null, 2)}\n` });
}

/** An adoption in stage 1 with its tests written and committed. */
async function started(changes: Record<string, string | null> = {}, options: Parameters<typeof shop>[1] = {}): Promise<string> {
  const root = await smallShop(changes, options);
  const { data } = await adopt(root);
  expect(data.blockers).toEqual([]);
  await correct(root, (state) => {
    state.routes = [{ method: "GET", path: "/api/orders", source: "server/src/index.ts:15" }];
    state.apiPrefix = "/api";
    state.frontend.environment.VITE_API_URL = "https://api.example.com";
    // Meant for the backend: a bundler would build another site with it.
    state.environment.NODE_ENV = "test";
  });
  await write(root, TESTS);
  commit(root, "behaviour tests");
  return root;
}

/** The adoption after stage 1, with what the agent merges in stage 2. */
async function recorded(changes: Record<string, string | null> = {}, options: Parameters<typeof shop>[1] = {}): Promise<string> {
  const root = await started(changes, options);
  const { data } = await adopt(root, "--next");
  expect(data.findings).toEqual([]);
  expect(data).toMatchObject({ ok: true, stage: "foundation" });
  const schema = "server/prisma/schema.prisma";
  await write(root, { [schema]: `${await read(root, schema)}\n${data.steps.find((step: { file?: string }) => step.file === schema).code}\n` });
  commit(root, "stage 2");
  return root;
}

describe("stage 1, record behaviour", () => {
  it("says what the two parts are, and what to correct", async () => {
    const root = await smallShop();
    const { data } = await adopt(root);
    const steps = data.steps.map((step: { do: string }) => step.do).join("\n");
    expect(steps).toContain('"app" and "routes" are about the backend, in server/: its commands run there. The behaviour tests go in test/behaviour at the project\'s root');
    expect(steps).toMatch(/npm run build builds it in web\/ and writes dist\/\. Its pages: \/, \/login\. Its requests: GET \/api\/orders, .*VITE_API_URL/);
    expect(await json(root, "praxis.adoption.json")).toMatchObject({
      config: { shape: "fullstack" }, app: { entry: "src/index.ts" }, layout: { backend: "server", install: "apart" },
      frontend: { folder: "web", framework: "vite", build: "npm run build", output: "dist", pages: ["/", "/login"], environment: { VITE_API_URL: "" }, accepted: [] },
    });
  });

  it("builds the site twice, records what it wrote, and writes stage 2's files beside the backend", async () => {
    const root = await started();
    const { data } = await adopt(root, "--next");
    expect(data.findings).toEqual([]);
    const { frontend, answers } = await json(root, "praxis.adoption.answers.json");
    expect(Object.keys(answers)).toEqual(["GET /api/orders 200"]);
    // built.json has the time and the folder in it: it differs by itself, so it is not compared.
    expect(Object.keys(frontend.files)).toEqual([expect.stringMatching(/^assets\/index-[0-9a-f]{8}\.js$/), "index.html"]);
    expect(frontend.exact).toBe(false);
    expect(calls()).toEqual(["npm ci in web", "npm ci in server", "prisma generate in server", "prisma migrate deploy in server", "prisma migrate deploy in server", "prisma migrate deploy in server"]);
    expect(data.files).toContain("server/src/platform/database.ts");
    expect(data.files).toContain("server/package.json");
    expect(data.files.filter((file: string) => /^(web|frontend|backend)\//.test(file))).toEqual([]);
    expect(data.steps.map((step: { file?: string }) => step.file)).toEqual(["server/package.json", "server/prisma/schema.prisma", "server/.gitignore", undefined]);
  }, 60_000);

  it("installs once, at the root, in a workspace", async () => {
    await recorded({}, { workspace: true });
    expect(calls()).toEqual([expect.stringMatching(/^npm ci in orders-api$/), "prisma generate in server", ...Array(3).fill("prisma migrate deploy in server")]);
  }, 60_000);

  it.each<[string, Record<string, string | null>, (state: ExpressWebState) => void, string, RegExp]>([
    ["a site that does not build", { "web/build.mjs": 'console.error("no such module"); process.exit(1);\n' }, () => undefined, "adopt/frontend-build", /"cd web && npm run build" failed: [^]*no such module/],
    ["another output folder", {}, (state) => { state.frontend.output = "out"; }, "adopt/frontend-output", /wrote nothing in out/],
    ["a check verify will run that fails today", { "web/tsconfig.json": "{}\n", "web/package.json": '{"scripts":{"build":"node build.mjs","lint":"node -e \'process.exit(1)\'"},"dependencies":{"react-dom":"^19.0.0","vite":"^8.0.0"}}\n' }, () => undefined, "adopt/frontend-check", /"cd web && npm run lint" failed/],
  ])("stops at %s", async (_name, changes, change, rule, message) => {
    const root = await started(changes);
    await correct(root, change);
    commit(root);
    const { data } = await adopt(root, "--next");
    expect(rules(data)).toEqual([rule]);
    expect(data.findings[0].message).toMatch(message);
  }, 60_000);

  it("refuses a state that would leave the project", async () => {
    const root = await started();
    for (const [change, message] of [
      [(state: ExpressWebState) => { state.frontend.output = "../../.."; }, '"frontend.output" must be'],
      [(state: ExpressWebState) => { state.frontend.output = "dist"; state.layout.backend = "../server"; }, '"layout.backend" must be'],
      [(state: ExpressWebState) => { state.layout.backend = "server"; state.frontend.environment.VITE_API_URL = "postgresql://a@db.acme.io/x"; }, "must not hold a database address (VITE_API_URL)"],
    ] as const) {
      await correct(root, change);
      expect((await adopt(root, "--next")).data.error.message).toContain(message);
    }
  });
});

describe("stage 2, add what is missing", () => {
  it("passes when both are what they were, and names what the agent copies from", async () => {
    const root = await recorded();
    const { data } = await adopt(root, "--next");
    expect(data.findings).toEqual([]);
    expect(data).toMatchObject({ ok: true, stage: "move", files: ["praxis.adoption.json"] });
    const state = await json(root, "praxis.adoption.json");
    expect(state.exclude).toEqual(["backend/prisma/migrations/20261221000000_idempotency_keys/", "frontend/", "e2e/", ".claude/", "docs/agents/", ".github/", "/.npmrc", "/README.md", "/package.json", "/pnpm-workspace.yaml", "/.dockerignore", "/netlify.toml"]);
    const steps = data.steps as Array<{ file?: string; do: string }>;
    expect(steps[0].do).toContain("Do not change business logic");
    const layout = steps.find((step) => step.file === "backend/, frontend/")!;
    expect(layout.do).toContain("git mv server backend and git mv web frontend, in a commit of its own");
    expect(layout.do).toContain("Each folder keeps its package.json, its lockfile and its commands");
    const names = steps.find((step) => step.do.includes("These files name the two folders"))!;
    expect(names.file).toBe(".github/workflows/checks.yml, Makefile, netlify.toml");
    expect(names.do).toContain("the root directory, build command or Dockerfile path of a host");
    expect(steps.find((step) => step.file === "frontend/")!.do).toMatch(/^Change nothing in it but the paths/);
    expect(steps.filter((step) => step.file?.includes("src/")).every((step) => step.file!.split(", ").every((file) => file.startsWith("backend/")))).toBe(true);
    expect(steps.some((step) => step.do.includes("answers with pages of the frontend"))).toBe(false);
  }, 90_000);

  it("fails when the site, its build or the backend changed", async () => {
    const root = await recorded();
    const good = git(root, "rev-parse", "HEAD").trim();
    const attempt = async (files: Record<string, string | null>, change?: (state: ExpressWebState) => void) => {
      git(root, "reset", "--quiet", "--hard", good);
      await write(root, files);
      if (change) await correct(root, change);
      commit(root);
      return (await adopt(root, "--next")).data;
    };
    // A text on a page: the file, before anything runs.
    const page = (await read(root, "web/src/Orders.tsx")).replace("Your orders", "My orders");
    const wrong = await attempt({ "web/src/Orders.tsx": page });
    expect(wrong.findings).toMatchObject([{ rule: "adopt/frontend-changed", file: "web/src/Orders.tsx", line: 11, fix: expect.stringContaining("a change of its own") }]);

    // Something the build uses that is no file of the site: here, a value it was recorded with.
    const built = await attempt({}, (state) => { state.frontend.environment.VITE_API_URL = "https://other.example.com"; });
    expect(rules(built)).toEqual(["adopt/frontend-build"]);
    expect(built.findings[0].message).toMatch(/- changed: index\.html\n- gone: assets\/index-/);

    // An answer no test looks at.
    const answer = await attempt({ "server/src/index.ts": API.replace('"total":0', '"count":0') });
    expect(rules(answer)).toEqual(["adopt/answer-changed"]);
    expect(rules(await attempt({ "server/package.json": (await read(root, "server/package.json")).replace("node dist/index.js", "node dist/other.js") }))).toEqual(["adopt/entry-changed"]);
    const migration = "server/prisma/migrations/20250310091500_init/migration.sql";
    expect((await attempt({ [migration]: "SELECT 1;\n" })).findings).toMatchObject([{ rule: "adopt/migration-changed", file: migration }]);
    const schema = "server/prisma/schema.prisma";
    expect((await attempt({ [schema]: (await read(root, schema)).replace("title     String", "title     String?") })).findings).toMatchObject([{ rule: "adopt/schema-changed", file: schema, message: expect.stringContaining("model Order is changed or gone") }]);
    expect(rules(await attempt({ "test/behaviour/orders.behaviour.mjs": TESTS["test/behaviour/orders.behaviour.mjs"].replace("200", "204") }))).toEqual(["adopt/behaviour-changed"]);

    // The person wants the page's change now: it is accepted by name, with the reason, and nothing else is.
    const accepted = (what: string[]) => (state: ExpressWebState) => { state.frontend.accepted = [{ what, reason: "The shop asked for it." }]; };
    expect((await attempt({ "web/src/Orders.tsx": page }, accepted(["src/Orders.tsx"]))).findings).toEqual([]);
    expect((await attempt({ "web/src/Orders.tsx": page }, accepted(["src/Orders.tsx", "src/Login.tsx"]))).findings).toMatchObject([{ rule: "adopt/accepted-unused", message: expect.stringContaining("src/Login.tsx") }]);
  }, 180_000);
});

/** What reading the project shows in stage 3, without running it. */
async function inspected(root: string): Promise<Array<{ rule: string; file: string | null; message: string }>> {
  commit(root);
  const state = JSON.parse(await read(root, "praxis.adoption.json")) as ExpressWebState;
  const { detected } = await detect(root, EXPRESS_WEB as unknown as Parameters<typeof detect>[1]);
  const plan = await EXPRESS_WEB.plan(root, validateConfig(state.config), detected as never, state);
  return [...(await EXPRESS_WEB.inspect(root, state, plan)), ...EXPRESS_WEB.frozen(root, state)];
}

/** An adoption that says it is in stage 3, with the folders moved. */
async function moved(): Promise<{ root: string; good: string; attempt: (files: Record<string, string | null>, change?: (state: ExpressWebState) => void) => ReturnType<typeof inspected> }> {
  const root = await shop();
  expect((await adopt(root)).data.ok).toBe(true);
  await correct(root, (state) => { state.stage = "move"; state.exclude = ["frontend/"]; });
  await rename(path.join(root, "server"), path.join(root, "backend"));
  await rename(path.join(root, "web"), path.join(root, "frontend"));
  await rename(path.join(root, "backend/docker-compose.yml"), path.join(root, "docker-compose.yml"));
  await rename(path.join(root, "backend/src/index.ts"), path.join(root, "backend/src/server.ts"));
  commit(root, "moved");
  const good = git(root, "rev-parse", "HEAD").trim();
  return {
    root, good,
    async attempt(files, change) {
      git(root, "reset", "--quiet", "--hard", good);
      git(root, "clean", "--quiet", "-fd");
      await write(root, files);
      if (change) await correct(root, change);
      return inspected(root);
    },
  };
}
const said = (findings: Array<{ rule: string; file: string | null }>) => findings.map((item) => `${item.rule} ${item.file}`);

describe("stage 3, move the code", () => {
  it("asks for the two folders first, and for one Compose file at the root", async () => {
    const root = await shop();
    await adopt(root);
    await correct(root, (state) => { state.stage = "move"; });
    const old = await inspected(root);
    expect(said(old)).toEqual(["adopt/layout null", "adopt/layout null"]);
    expect(old.map((item) => item.message)).toEqual([expect.stringContaining("no backend/package.json"), expect.stringContaining("no frontend/package.json")]);
    await cp(path.join(root, "server"), path.join(root, "backend"), { recursive: true });
    await rename(path.join(root, "web"), path.join(root, "frontend"));
    expect(said(await inspected(root))).toEqual(["adopt/layout server/package.json", "adopt/compose-place backend/docker-compose.yml"]);
    // A second Compose file, for tests or monitoring, is one Praxis's commands never read.
    await rename(path.join(root, "backend/docker-compose.yml"), path.join(root, "docker-compose.yml"));
    await rename(path.join(root, "server"), path.join(root, "old"));
    await write(root, { "backend/docker-compose.observe.yml": "services: {}\n", "old": null });
    expect(said(await inspected(root)).filter((item) => /layout|compose/.test(item))).toEqual([]);
  }, 60_000);

  it("finds nothing wrong with folders that only have another name", async () => {
    const { attempt, root } = await moved();
    expect(await attempt({})).toEqual([]);
    // Notes and what deploys it may say the new name.
    expect(await attempt({ "frontend/README.md": "# frontend\n", "frontend/Dockerfile": "FROM nginx\n" })).toEqual([]);
    // Where a file is imported from may change, and nothing else of the line.
    const main = await read(root, "frontend/src/main.tsx");
    expect(await attempt({ "frontend/src/main.tsx": main.replace('"./App"', '"@/App"') })).toEqual([]);
    expect(said(await attempt({ "frontend/src/main.tsx": main.replace('"./App"', '"./Login"') }))).toEqual(["adopt/frontend-changed frontend/src/main.tsx"]);
    // Another file of the same name is another file: nothing moved inside the folder.
    expect(said(await attempt({ "frontend/src/main.tsx": main.replace('"./App"', '"./old/App"') }))).toEqual(["adopt/frontend-changed frontend/src/main.tsx"]);
  }, 60_000);

  it("finds every change of the site: a text, a page, a request, a file that is gone or new, a package", async () => {
    const { root, attempt } = await moved();
    const edit = async (file: string, from: string, to: string) => ({ [file]: (await read(root, file)).split(from).join(to) });
    expect(said(await attempt(await edit("frontend/src/Login.tsx", "Sign in", "Log in")))).toEqual(["adopt/frontend-changed frontend/src/Login.tsx"]);
    const page = await attempt(await edit("frontend/src/App.tsx", '"/login"', '"/sign-in"'));
    expect(said(page)).toEqual(["adopt/frontend-changed frontend/src/App.tsx", "adopt/frontend-pages null"]);
    expect(page[1].message).toBe("The frontend's pages are not what they were. Gone: /login. New: /sign-in.");
    const request = await attempt(await edit("frontend/src/api.ts", "/close`, { method: \"POST\"", "/close`, { method: \"PUT\""));
    expect(said(request)).toEqual(["adopt/frontend-changed frontend/src/api.ts", "adopt/frontend-requests null"]);
    expect(request[1].message).toContain("Gone: POST /api/orders/:value/close. New: PUT /api/orders/:value/close.");
    expect(said(await attempt({ "frontend/public/robots.txt": null }))).toEqual(["adopt/frontend-changed null"]);
    expect(said(await attempt({ "frontend/src/theme.css": "body { color: red; }\n" }))).toEqual(["adopt/frontend-changed frontend/src/theme.css"]);
    expect(said(await attempt(await edit("frontend/package.json", "^7.9.0", "^8.0.0")))).toEqual(["adopt/frontend-changed frontend/package.json"]);
    expect(said(await attempt({ "frontend/package-lock.json": '{"lockfileVersion":3}\n' }))).toEqual(["adopt/frontend-changed frontend/package-lock.json"]);
    // An accepted file does not accept the page it takes away.
    const app = await edit("frontend/src/App.tsx", '"/login"', '"/sign-in"');
    const accept = (what: string[]) => (state: ExpressWebState) => { state.frontend.accepted = [{ what, reason: "A shorter word." }]; };
    expect(said(await attempt(app, accept(["src/App.tsx"])))).toEqual(["adopt/frontend-pages null"]);
    expect(await attempt(app, accept(["src/App.tsx", "/login", "/sign-in"]))).toEqual([]);
  }, 120_000);

  it("finds an old migration that changed, went or got another name, and a new one that comes too early", async () => {
    const { attempt, root } = await moved();
    const at = "backend/prisma/migrations";
    const first = await read(root, `${at}/20250310091500_init/migration.sql`);
    expect(said(await attempt({ [`${at}/20250310091500_init/migration.sql`]: `${first}-- tidied\n` }))).toEqual([`adopt/migration-changed ${at}/20250310091500_init/migration.sql`]);
    expect(said(await attempt({ [`${at}/20250310091500_init`]: null }))).toEqual([`adopt/migration-changed ${at}/20250310091500_init/migration.sql`]);
    const renamed = await attempt({ [`${at}/20250310091500_init`]: null, [`${at}/20250310091500_start/migration.sql`]: first });
    expect(said(renamed)).toEqual([`adopt/migration-changed ${at}/20250310091500_init/migration.sql`, `adopt/migration-order ${at}/20250310091500_start/migration.sql`]);
    expect(await attempt({ [`${at}/20300201000000_more/migration.sql`]: "SELECT 1;\n" })).toEqual([]);
    // A table that changed without a migration, and with somebody's own.
    const schema = "backend/prisma/schema.prisma";
    const now = await read(root, schema);
    const other = now.replace(/^model User \{[^]*?^\}\n/m, "");
    expect(said(await attempt({ [schema]: other }))).toEqual([`adopt/schema-changed ${schema}`]);
    expect(await attempt({ [schema]: other, [`${at}/20300201000000_more/migration.sql`]: "DROP TABLE x;\n" })).toEqual([]);
    // Such a migration is not one the adoption needs, so the person reads of it.
    const { functions } = await EXPRESS_WEB.compare(root, JSON.parse(await read(root, "praxis.adoption.json")) as ExpressWebState, new Map());
    expect(functions).toContainEqual({ name: "a migration of the project's own", before: null, after: { file: `${at}/20300201000000_more/migration.sql`, line: 1 }, differences: [expect.objectContaining({ kind: "query", after: "20300201000000_more" })] });
    // Praxis's own is known by its whole name.
    expect(said(await attempt({ [schema]: other, [`${at}/20300201000000_idempotency_keys/migration.sql`]: "SELECT 1;\n" }))).toEqual([`adopt/schema-changed ${schema}`]);
    expect(await attempt({ [schema]: other, [`${at}/20300201000000_rename_idempotency_keys/migration.sql`]: "SELECT 1;\n" })).toEqual([]);
    expect(await attempt({ [schema]: `// @praxis:models\n${now.replace("../src/db/client", "../src/generated/prisma").replace("  id ", "  // The number.\n  id    ")}` })).toEqual([]);
  }, 60_000);

  it("finds an old entry file, another start, and a pattern that hides what the commands need", async () => {
    const { attempt } = await moved();
    expect(said(await attempt({ "backend/src/index.ts": "export {};\n" }))).toEqual(["adopt/entry-left backend/src/index.ts"]);
    const { good: _good, ...state } = await moved();
    expect(said(await state.attempt({}, (now) => { now.exclude = ["backend/openapi/"]; }))).toEqual(["adopt/exclude praxis.adoption.json"]);
    const start = await state.attempt({}, (now) => {
      now.started = { start: "npm run start", portVariable: "PORT", port: 3000, environment: [] };
      now.app.start = "node backend/dist/server.js";
    });
    expect(said(start)).toEqual(["adopt/start-changed praxis.adoption.json"]);
  }, 60_000);

  it("lists a changed function of the backend, wherever the folder is now, and none of the site", async () => {
    const { root, attempt } = await moved();
    const file = "backend/src/routes/orders.ts";
    await attempt({ [file]: (await read(root, file)).replace('status: "closed"', 'status: "done"') });
    const state = JSON.parse(await read(root, "praxis.adoption.json")) as ExpressWebState;
    const logic = await EXPRESS_WEB.compare(root, state, new Map());
    expect(logic.functions).toHaveLength(1);
    expect(logic.functions[0]).toMatchObject({ name: "POST /api/orders/:id/close", before: { file: "server/src/routes/orders.ts" }, after: { file } });
    expect(JSON.stringify(logic)).not.toMatch(/(web|frontend)\//);
    // The start command of the backend, compared with the one its old folder had.
    await write(root, { "backend/package.json": (await read(root, "backend/package.json")).replace("node dist/index.js", "node dist/server.js") });
    expect(await EXPRESS_WEB.commands(root, state)).toEqual([{ name: "start", before: "node dist/index.js", after: "node dist/server.js" }]);
  }, 60_000);
});

describe("one package that becomes two", () => {
  it("has its files found where they went, and its changes too", async () => {
    const root = await onePackage();
    expect((await adopt(root)).data.ok).toBe(true);
    await correct(root, (state) => { state.stage = "move"; state.exclude = ["frontend/"]; });
    expect(said(await inspected(root))).toEqual(["adopt/layout null", "adopt/layout null"]);

    const manifest = await json(root, "package.json");
    for (const [from, to] of [["src", "backend/src"], ["prisma", "backend/prisma"], ["client", "frontend"], ["vite.config.ts", "frontend/vite.config.ts"], ["backend/src/index.ts", "backend/src/server.ts"]]) {
      await write(root, { [`${path.dirname(to)}/.keep`]: "" });
      await rename(path.join(root, from), path.join(root, to));
    }
    await write(root, { "frontend/package.json": text({ name: "site", dependencies: { "react-dom": "^19.2.0" }, devDependencies: { vite: "^8.4.0" } }), "backend/package.json": text({ ...manifest, name: "api" }) });
    expect((await inspected(root)).map((item) => item.message)).toEqual([expect.stringContaining("whose workspace does not list backend and frontend")]);
    await write(root, { "package.json": text({ ...manifest, dependencies: {}, devDependencies: {}, workspaces: ["backend", "frontend"] }) });
    expect((await inspected(root)).filter((item) => !item.file?.endsWith(".keep"))).toEqual([]);

    writeFileSync(path.join(root, "frontend/src/Orders.tsx"), (await read(root, "frontend/src/Orders.tsx")).replace("Your orders", "My orders"));
    const wrong = (await inspected(root)).filter((item) => !item.file?.endsWith(".keep"));
    expect(wrong).toMatchObject([{ rule: "adopt/frontend-changed", file: "frontend/src/Orders.tsx", message: "This file of the frontend is not what it was as client/src/Orders.tsx." }]);
  }, 60_000);
});
