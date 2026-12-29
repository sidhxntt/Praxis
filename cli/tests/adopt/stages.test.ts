import { spawn, spawnSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { chmod, symlink } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { runCli } from "../../src/cli/run";
import { referenceFolder } from "../../src/adopt/handover";
import { buildCli, BuiltCli } from "../helpers/builtCli";
import { adopt, cleanupScratch, commit, git, manifest, read, repository, scratch, snapshot, write } from "./helpers";

/*
 * Stages 1 and 2, and the start of 3, run for real except for three programs found first on PATH:
 * docker, npm ci and Prisma. The application is small enough to need no
 * packages, reads a .env file over its own environment, and connects to its
 * database as it starts. e2e.test.ts does the same with the real three.
 */

const APP: Record<string, string> = {
  "build.mjs": 'import { cpSync } from "node:fs";\nfor (const file of ["index", "mini"]) cpSync(`src/${file}.ts`, `dist/${file}.js`);\n',
  "unit.mjs": 'if (process.env.UNIT_FAILS) { console.error("1 test failed"); process.exit(1); }\n',
  "src/mini.ts": `import http from "node:http";
export const express = () => {
  const routes = [];
  const add = (method) => (path, handler) => routes.push({ method, path, handler });
  return { get: add("GET"), post: add("POST"), listen: (port) => http.createServer((req, res) => {
    const route = routes.find((item) => item.method === req.method && item.path === req.url);
    res.setHeader("content-type", "application/json");
    if (route) return route.handler(req, res);
    res.writeHead(404).end('{"error":"nothing here"}');
  }).listen(port) };
};
`,
  "src/index.ts": `import { existsSync, readFileSync } from "node:fs";
import net from "node:net";
import { express } from "./mini.js";
if (existsSync(".env")) for (const line of readFileSync(".env", "utf8").split("\\n")) if (line.includes("=")) process.env[line.slice(0, line.indexOf("="))] = line.slice(line.indexOf("=") + 1);
for (const name of ["DATABASE_URL", "DIRECT_URL", "REPORTS_DB_URL"]) {
  if (!process.env[name]) continue;
  const { hostname, port } = new URL(process.env[name]);
  net.connect(Number(port), hostname).on("error", () => process.exit(3)).end();
}
if (!process.env.API_KEY) throw new Error("API_KEY is not set");
const app = express();
app.get("/users", (req, res) => res.end('{"users":[]}'));
app.post("/users", (req, res) => res.writeHead(401).end('{"error":"sign in"}'));
app.listen(process.env.PORT);
`,
};

const BEHAVIOUR = `import assert from "node:assert/strict";
import { test } from "node:test";
import { get } from "./client.mjs";
test("lists users", async () => {
  const response = await get("/users");
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { users: [] });
});
test("refuses a stranger", async () => {
  assert.equal((await get("/users", { method: "POST" })).status, 401);
});
`;
const TESTS = {
  "test/behaviour/users.behaviour.mjs": BEHAVIOUR,
  "test/behaviour/client.mjs": "export const get = (path, options) => fetch(process.env.BASE_URL + path, options);\n",
};

let tools: string;
let log: string;
let before: NodeJS.ProcessEnv;
let sockets: net.Server[];
/** Connections the two servers got: the project's own database, and the one adopt gives it. */
let seen: { live: number; throwaway: number };
let live: string;

async function server(name: keyof typeof seen): Promise<number> {
  const listener = net.createServer((socket) => {
    seen[name] += 1;
    socket.on("error", () => undefined).end();
  });
  sockets.push(listener);
  await new Promise<void>((resolve) => listener.listen(0, "127.0.0.1", resolve));
  return (listener.address() as net.AddressInfo).port;
}

beforeEach(async () => {
  before = { ...process.env };
  sockets = [];
  seen = { live: 0, throwaway: 0 };
  live = `postgresql://app:sekrit@127.0.0.1:${await server("live")}/live`;
  const port = await server("throwaway");
  tools = await scratch("praxis-adopt-tools-");
  log = path.join(tools, "log");
  const npm = spawnSync("which", ["npm"], { encoding: "utf8" }).stdout.trim();
  await write(tools, {
    log: "",
    docker: `#!/bin/sh\necho "docker $*" >> "${log}"\n[ "$1" = port ] && echo "127.0.0.1:${port}"\nexit 0\n`,
    npm: `#!/bin/sh\nif [ "$1" = ci ]; then mkdir -p node_modules/.bin && cp "${tools}/prisma" node_modules/.bin/prisma; echo "npm ci" >> "${log}"; exit 0; fi\nexec "${npm}" "$@"\n`,
    prisma: `#!/bin/sh\necho "prisma $* $DATABASE_URL" >> "${log}"\n`,
  });
  for (const tool of ["docker", "npm", "prisma"]) await chmod(path.join(tools, tool), 0o755);
  // The caller's shell names the live database too, as a developer's often does.
  // A temporary folder of its own, so another adoption on this computer is not taken for a leftover.
  Object.assign(process.env, { TMPDIR: tools, PATH: `${tools}${path.delimiter}${process.env.PATH}`, DATABASE_URL: live, DIRECT_URL: live, REPORTS_DB_URL: live, PGHOST: "db.acme.io", AWS_SECRET_ACCESS_KEY: "from-the-shell" });
});

afterEach(async () => {
  process.env = before;
  await Promise.all(sockets.map((socket) => new Promise((resolve) => socket.close(resolve))));
});
afterAll(cleanupScratch);

const calls = () => readFileSync(log, "utf8");
const leftovers = () => readdirSync(os.tmpdir()).filter((name) => name.startsWith("praxis-adopt-run-"));

async function smallApi(changes: Record<string, string | null> = {}): Promise<string> {
  return repository({
    "package.json": await manifest({}, { scripts: { build: "node build.mjs", start: "node dist/index.js", test: "node unit.mjs" } }),
    "src/app.ts": null, "src/routes": null, "src/auth.ts": null, "src/errors.ts": null, "src/db.ts": null, "src/money.ts": null, "src/money.test.ts": null, "docker-compose.yml": null,
    ".env.example": "API_KEY=\nDATABASE_URL=\n",
    ...APP,
    ...changes,
  });
}

/** Changes praxis.adoption.json as the agent would. */
async function correct(root: string, change: (state: any) => void): Promise<void> {
  const state = JSON.parse(await read(root, "praxis.adoption.json"));
  change(state);
  await write(root, { "praxis.adoption.json": `${JSON.stringify(state, null, 2)}\n` });
}

/** An adoption in stage 1 with its tests written and committed. */
async function started(files: Record<string, string | null> = TESTS, changes: Record<string, string | null> = {}): Promise<string> {
  const root = await smallApi(changes);
  expect((await adopt(root)).exitCode).toBe(0);
  await correct(root, (state) => { state.environment.API_KEY = "test"; state.routes[1].note = "needs an account nobody can make here"; });
  await write(root, files);
  await write(root, { ".env": `DATABASE_URL=${live}\nDIRECT_URL=${live}\nREPORTS_DB_URL=${live}\nAPI_KEY=real\n` });
  commit(root, "behaviour tests");
  return root;
}

const rules = (data: { findings: Array<{ rule: string }> }) => data.findings.map((item) => item.rule);

describe("praxiflow adopt", () => {
  it("writes praxis.adoption.json and nothing else, and says how to record behaviour", async () => {
    const root = await smallApi();
    const old = await snapshot(root);
    const { data, exitCode } = await adopt(root);
    expect(exitCode).toBe(0);
    expect(data).toMatchObject({ ok: true, action: "start", stage: "behaviour", files: ["praxis.adoption.json"], findings: [] });
    const { "praxis.adoption.json": state, ...rest } = await snapshot(root);
    expect(state).toBeDefined();
    expect(rest).toEqual(old);
    expect(JSON.parse(await read(root, "praxis.adoption.json"))).toMatchObject({
      stage: "behaviour",
      startCommit: git(root, "rev-parse", "HEAD").trim(),
      app: { entry: "src/index.ts", start: "npm run start", portVariable: "PORT" },
      environment: { API_KEY: "" },
      routes: [{ method: "GET", path: "/users" }, { method: "POST", path: "/users" }],
    });
    expect(data.steps.map((step: { file?: string }) => step.file)).toEqual(["praxis.adoption.json", "praxis.adoption.json", "test/behaviour/<topic>.behaviour.mjs", undefined]);

    commit(root);
    const again = await adopt(root);
    expect(again).toMatchObject({ exitCode: 1, data: { ok: false, blockers: [{ code: "adoption-started" }], files: [] } });
  });

  it("does not start when something blocks it", async () => {
    const root = await smallApi({ "package-lock.json": null });
    const old = await snapshot(root);
    expect(await adopt(root)).toMatchObject({ exitCode: 1, data: { ok: false, action: "start", stage: null, blockers: [{ code: "no-lockfile" }], files: [] } });
    expect(await snapshot(root)).toEqual(old);
  });

  it("takes a configuration that only names the project", async () => {
    const root = await smallApi();
    const folder = await scratch();
    const config = (backend: object, rest: object = {}) => JSON.stringify({ schemaVersion: 4, name: "billing", shape: "backend", backend: { architecture: "server", stack: "express", auth: { provider: "none" }, ...backend }, packageManager: "npm", ...rest });
    await write(folder, { "ok.json": config({}), "jwt.json": config({ auth: { provider: "jwt" } }), "gin.json": config({ stack: "gin" }, { packageManager: undefined }), "pnpm.json": config({}, { packageManager: "pnpm" }) });
    for (const [file, message] of [["jwt.json", "with praxiflow add"], ["gin.json", "does not describe an Express backend"], ["pnpm.json", "lockfile is npm's"]]) {
      const { data, exitCode } = await adopt(root, "--config", path.join(folder, file));
      expect({ exitCode, code: data.error.code }).toEqual({ exitCode: 2, code: "usage" });
      expect(data.error.message).toContain(message);
    }
    expect(existsSync(path.join(root, "praxis.adoption.json"))).toBe(false);
    expect((await adopt(root, "--config", path.join(folder, "ok.json"))).data.config.name).toBe("billing");
  });

  it.each([
    [["--check", "--next"], "not both"],
    [["--next", "--config", "x.json"], "--config is for starting"],
    [["--config"], "--config requires a file path"],
    [["--next"], "No adoption has started"],
  ])("refuses %j", async (args, message) => {
    const { data, exitCode } = await adopt(await smallApi(), ...args);
    expect({ exitCode, code: data.error.code }).toEqual({ exitCode: 2, code: "usage" });
    expect(data.error.message).toContain(message);
  });
});

describe("stage 1, record behaviour", () => {
  it("runs the tests against the old code, away from the real database, and writes stage 2's files", async () => {
    const root = await started();
    const old = await snapshot(root);
    const { data, exitCode } = await adopt(root, "--next");
    expect(data.findings).toEqual([]);
    expect(exitCode).toBe(0);
    expect(data).toMatchObject({ ok: true, action: "next", stage: "foundation" });
    expect(data.coverage).toEqual([{ method: "GET", path: "/users", statuses: [200] }, { method: "POST", path: "/users", statuses: [401] }]);

    // The application connected as it started, and never to the address in .env or in the shell.
    expect(seen.live).toBe(0);
    expect(seen.throwaway).toBeGreaterThan(0);
    expect(calls()).not.toContain("sekrit");
    expect(calls()).toMatch(/docker run .*--publish 127\.0\.0\.1::5432 .*postgres:17/);
    expect(calls().match(/^prisma .*/gm)!.map((line) => line.replace(/postgresql:.*\//, ""))).toEqual(["prisma generate tests", "prisma migrate deploy tests", "prisma migrate deploy behaviour", "prisma migrate deploy again"]);
    expect(calls()).toMatch(/docker rm --force --volumes praxis-adopt-\S+\n$/);
    expect(leftovers()).toEqual([]);

    // Every file that was there is what it was, but for package.json's new packages and the state.
    const now = await snapshot(root);
    for (const [file, hash] of Object.entries(old)) if (!["package.json", "praxis.adoption.json"].includes(file)) expect(now[file], file).toBe(hash);
    const added = Object.keys(now).filter((file) => !(file in old)).sort();
    expect(added).toEqual([...data.changes.files, "praxis.adoption.answers.json"].sort());
    // What the old code answers: names and types.
    expect(JSON.parse(await read(root, "praxis.adoption.answers.json"))).toMatchObject({
      answers: { "GET /users 200": { type: "application/json", fields: { users: "array" } }, "POST /users 401": { fields: { error: "string" } } },
      paths: { "/users": [200, 404, 404] },
    });
    expect(JSON.parse(await read(root, "praxis.adoption.json"))).toMatchObject({ matching: { trailingSlash: "different", letterCase: "different" }, answers: expect.stringMatching(/^[0-9a-f]{64}$/), accepted: [], testsLeftOut: [] });
    expect(data.files).toEqual([...added, "package.json", "praxis.adoption.json"].sort());
    const [was, is] = [JSON.parse(git(root, "show", "HEAD:package.json")), JSON.parse(await read(root, "package.json"))];
    expect(is.dependencies).toMatchObject(was.dependencies);
    expect(is.dependencies.zod).toBe("4.6.7");
    expect({ ...is, dependencies: 0, devDependencies: 0 }).toEqual({ ...was, dependencies: 0, devDependencies: 0 });
    expect(data.steps.find((step: { file?: string }) => step.file === "prisma/schema.prisma").code).toMatch(/^generator praxis \{[\s\S]*model IdempotencyKey \{/);
  }, 120_000);

  it.each<[string, Record<string, string | null>, string[], RegExp]>([
    ["no test", { "test/behaviour/users.behaviour.mjs": null }, ["adopt/behaviour-missing"], /no behaviour test/],
    ["a test that imports the application", { "test/behaviour/users.behaviour.mjs": `import "../../src/index.js";\n${BEHAVIOUR}` }, ["adopt/behaviour-imports-code"], /over HTTP only/],
    ["a test that fails", { "test/behaviour/users.behaviour.mjs": BEHAVIOUR.replace("200", "204") }, ["adopt/behaviour"], /lists users: .*200 !== 204/],
    ["a route without a test", { "test/behaviour/users.behaviour.mjs": BEHAVIOUR.replace('{ method: "POST" }', "{}").replace("401", "200") }, ["adopt/route-untested"], /No behaviour test asks for POST \/users/],
    ["a test that checks nothing", { "test/behaviour/empty.behaviour.mjs": 'import { test } from "node:test";\nimport { get } from "./client.mjs";\ntest("asks", () => get("/users"));\n' }, ["adopt/behaviour-proves-nothing"], /passes even when every answer/],
    ["project tests that fail already", { "unit.mjs": "process.exit(1);\n" }, ["adopt/tests"], /"npm run test" failed/],
    ["a build that fails already", { "build.mjs": "process.exit(1);\n" }, ["adopt/build"], /"npm run build" failed/],
    ["a changed migration", { "prisma/migrations/20250310091500_init/migration.sql": "-- tidied\n" }, ["adopt/migration-changed"], /may be applied on a live database/],
  ])("stops at %s, and writes nothing", async (_name, files, expected, message) => {
    const root = await started({ ...TESTS, ...files });
    const old = await snapshot(root);
    const { data, exitCode } = await adopt(root, "--next");
    expect(exitCode).toBe(1);
    expect(rules(data)).toEqual(expected);
    expect(data.findings[0].message).toMatch(message);
    expect(data).toMatchObject({ ok: false, stage: "behaviour", files: [] });
    expect(await snapshot(root)).toEqual(old);
    expect(seen.live).toBe(0);
    expect(leftovers()).toEqual([]);
  }, 120_000);

  it("runs the tests twice, and refuses one that passes only the first time", async () => {
    const once = path.join(await scratch(), "ran");
    const root = await started({ ...TESTS, "test/behaviour/once.behaviour.mjs": `import assert from "node:assert/strict";
import { existsSync, writeFileSync } from "node:fs";
import { test } from "node:test";
import { get } from "./client.mjs";
test("runs once", async () => {
  assert.equal((await get("/users")).status, 200);
  assert.equal(existsSync(${JSON.stringify(once)}), false);
  writeFileSync(${JSON.stringify(once)}, "");
});
` });
    const { data } = await adopt(root, "--next");
    expect(rules(data)).toEqual(["adopt/behaviour"]);
    expect(data.findings[0].message).toMatch(/^This passed the first time and failed the second.*runs once: /);
    expect(existsSync(path.join(root, "praxis.adoption.answers.json"))).toBe(false);
  }, 120_000);

  it("asks why a route can only be refused, and for a route the list lacks", async () => {
    const root = await started();
    await correct(root, (state) => { state.routes = [{ method: "POST", path: "/users" }]; });
    commit(root);
    const { data } = await adopt(root, "--next");
    expect(rules(data)).toEqual(["adopt/route-untested", "adopt/route-unlisted"]);
    expect(data.findings[0].message).toContain("only ever refused (401)");
    expect(data.findings[1].message).toContain("GET /users was answered");
  }, 120_000);

  it("names the variables without a value when the application does not start", async () => {
    const root = await started();
    await correct(root, (state) => { state.environment.API_KEY = ""; });
    commit(root);
    const { data } = await adopt(root, "--next");
    expect(rules(data)).toEqual(["adopt/start"]);
    expect(data.findings[0].message).toContain("API_KEY is not set");
    expect(data.findings[0].fix).toContain('under "environment" in praxis.adoption.json to the ones it needs of API_KEY');
    expect(JSON.stringify(data)).not.toMatch(/sekrit|real/);
  }, 120_000);

  it("refuses a database address among the test values, and a state it cannot read", async () => {
    const root = await started();
    for (const [change, message] of [
      [(state: any) => { state.environment.OTHER = "postgresql://a@db.acme.io/x"; }, "must not hold a database address (OTHER)"],
      [(state: any) => { delete state.environment.OTHER; state.environment.DATABASE_URL = "x"; }, "must not hold a database address (DATABASE_URL)"],
      [(state: any) => { delete state.environment.DATABASE_URL; state.stage = "done"; }, "- stage: "],
      [(state: any) => { state.stage = "behaviour"; state.praxisVersion = "1.0.0"; }, "npx praxiflow@1.0.0 adopt --next"],
    ] as const) {
      await correct(root, change);
      const { data, exitCode } = await adopt(root, "--next");
      expect({ exitCode, code: data.error.code }).toEqual({ exitCode: 2, code: "usage" });
      expect(data.error.message).toContain(message);
    }
    expect(calls()).toBe("");
  });

  it("goes on only from a commit, on the adoption's own branch", async () => {
    const root = await started();
    await write(root, { "note.txt": "x" });
    expect((await adopt(root, "--next")).data.blockers).toMatchObject([{ code: "dirty-tree" }]);
    commit(root);
    git(root, "switch", "--quiet", "--orphan", "other");
    git(root, "checkout", "adopt-praxis", "--", ".");
    commit(root);
    expect((await adopt(root, "--next")).data.blockers).toMatchObject([{ code: "start-commit" }]);
    expect(calls()).toBe("");
  });

  it("leaves out a committed .env and a link that leads to one", async () => {
    const root = await started();
    await write(root, { ".gitignore": "node_modules\ndist\n" });
    const outside = await scratch();
    await write(outside, { env: `DATABASE_URL=${live}\n` });
    await symlink(path.join(outside, "env"), path.join(root, "linked"));
    await write(root, { "src/index.ts": APP["src/index.ts"].replace('if (existsSync(".env"))', 'if (existsSync("linked") || existsSync(".env")) process.exit(9);\nif (existsSync(".env"))') });
    commit(root);
    expect((await adopt(root, "--next")).data.findings).toEqual([]);
    expect(seen.live).toBe(0);
  }, 120_000);

  it("writes nothing over a file Git does not list", async () => {
    const root = await started(TESTS, { ".gitignore": "node_modules\ndist\n.env\nopenapi\n" });
    await write(root, { "src/http/keep.txt": null, "openapi/openapi.yaml": "mine\n" });
    const { data } = await adopt(root, "--next");
    expect(data.ok).toBe(true);
    expect(await read(root, "openapi/openapi.yaml")).toBe("mine\n");
    expect(data.changes.files).not.toContain("openapi/openapi.yaml");
  }, 120_000);

  it("does not write through a folder that links out of the project", async () => {
    const outside = await scratch();
    const root = await started();
    await symlink(outside, path.join(root, "src/platform"));
    commit(root);
    const { data, exitCode } = await adopt(root, "--next");
    expect({ exitCode, code: data.error.code }).toEqual({ exitCode: 2, code: "usage" });
    expect(readdirSync(outside)).toEqual([]);
    expect(existsSync(path.join(root, "src/config"))).toBe(false);
  }, 120_000);

  it("says that Docker is needed", async () => {
    const root = await started();
    await write(tools, { docker: "#!/bin/sh\necho 'Cannot connect to the Docker daemon' >&2\nexit 1\n" });
    const { data, exitCode } = await adopt(root, "--next");
    expect({ exitCode, code: data.error.code }).toEqual({ exitCode: 3, code: "missing_tools" });
    expect(data.error.message).toContain("Cannot connect to the Docker daemon");
  });
});

describe("stage 2, add what is missing", () => {
  /** The adoption after stage 1, with what the agent merges in stage 2. */
  async function merged(files?: Record<string, string | null>, changes?: Record<string, string | null>): Promise<string> {
    const root = await started(files, changes);
    const { data } = await adopt(root, "--next");
    expect(data.findings).toEqual([]);
    const code = data.steps.find((step: { file?: string }) => step.file === "prisma/schema.prisma").code;
    await write(root, { "prisma/schema.prisma": `${await read(root, "prisma/schema.prisma")}\n${code}\n`, ".gitignore": `${await read(root, ".gitignore")}src/generated/\n` });
    commit(root, "stage 2");
    return root;
  }

  it("passes when the project still works, and gives the agent stage 3 with a reference to copy from", async () => {
    const root = await merged();
    const { data } = await adopt(root, "--next");
    expect(data.findings).toEqual([]);
    expect(data).toMatchObject({ ok: true, stage: "move", files: ["praxis.adoption.json"] });
    expect(seen.live).toBe(0);
    expect(data.steps[0].file).toBe(referenceFolder(root));
    expect(await read(referenceFolder(root), "src/modules/examples/service.ts")).toContain("// @praxis:service");
    const state = JSON.parse(await read(root, "praxis.adoption.json"));
    expect(state).toMatchObject({ stage: "move", exclude: expect.arrayContaining([".npmrc", ".github/workflows/ci.yml"]), started: { start: "npm run start", portVariable: "PORT", environment: ["API_KEY"] } });
  }, 120_000);

  it("fails when a behaviour test changed, went or came, before it runs anything", async () => {
    const root = await merged();
    await write(log.replace(/log$/, ""), { log: "" });
    await write(root, { "test/behaviour/users.behaviour.mjs": BEHAVIOUR.replace("200", "404"), "test/behaviour/client.mjs": null, "test/behaviour/new.behaviour.mjs": BEHAVIOUR });
    commit(root);
    const { data, exitCode } = await adopt(root, "--next");
    expect(exitCode).toBe(1);
    expect(data.findings.map((item: { rule: string; file: string }) => `${item.rule} ${item.file}`).sort()).toEqual([
      "adopt/behaviour-changed test/behaviour/client.mjs", "adopt/behaviour-changed test/behaviour/new.behaviour.mjs", "adopt/behaviour-changed test/behaviour/users.behaviour.mjs",
    ]);
    expect(calls()).toBe("");
  }, 120_000);

  it("fails when an answer changed that no test looks at, until the person accepts it", async () => {
    // The test checks that there are users; the application also says how many, and matches any letter case.
    const app = (body: string) => APP["src/index.ts"].replace("'{\"users\":[]}'", body);
    const root = await merged({ ...TESTS, "test/behaviour/users.behaviour.mjs": BEHAVIOUR.replace("assert.deepEqual(await response.json(), { users: [] });", "assert.deepEqual((await response.json()).users, []);") }, {
      "src/index.ts": app("'{\"users\":[],\"total\":0}'"), "src/mini.ts": APP["src/mini.ts"].replace("item.path === req.url", "item.path === req.url.toLowerCase()"),
    });
    await write(root, { "src/index.ts": app("'{\"users\":[],\"count\":0}'"), "src/mini.ts": APP["src/mini.ts"] });
    commit(root);
    const { data } = await adopt(root, "--next");
    expect(rules(data)).toEqual(["adopt/answer-changed", "adopt/path-matching"]);
    expect(data.findings[0].message).toBe("GET /users (200): the answer is not what the old code gave.\n- the field total (number) is gone\n- the field count (number) is new");
    expect(data.findings[1].message).toContain("/USERS answered 200 without signing in, and answers 404 now");
    // Seen in two runs, so not by chance.
    expect(calls().match(/^prisma migrate deploy .*again$/gm)).toHaveLength(2);

    const accepted = [{ route: "GET /users", what: ["total", "count"], reason: "Clients asked for the new name." }, { route: "*", what: ["letter case"], reason: "Nobody uses capitals." }];
    await correct(root, (state) => { state.accepted = [...accepted, { route: "*", what: ["trailing slash"], reason: "?" }]; });
    commit(root);
    expect((await adopt(root, "--next")).data.findings).toMatchObject([{ rule: "adopt/accepted-unused", message: expect.stringContaining("trailing slash") }]);
    await correct(root, (state) => { state.accepted = accepted; });
    commit(root);
    expect((await adopt(root, "--next")).data).toMatchObject({ ok: true, stage: "move", findings: [] });
    // The reference matches paths as the old application did: any letter case, but not a trailing slash.
    expect(await read(referenceFolder(root), "src/http/router.ts")).toContain("Router({ strict: true })");
    expect(await read(referenceFolder(root), "src/app.ts")).toMatch(/app\.set\("strict routing", true\);\n(?!.*case sensitive)/);
    expect(await read(referenceFolder(root), "src/modules/examples/routes.ts")).toContain("Router({ strict: true })");
  }, 180_000);

  it("compares with the record stage 1 made, and no other", async () => {
    const root = await merged();
    const text = await read(root, "praxis.adoption.answers.json");
    await write(root, { "praxis.adoption.answers.json": text.replace('"users": "array"', '"users": "*"') });
    commit(root);
    expect((await adopt(root, "--next")).data.findings).toMatchObject([{ rule: "adopt/answers-changed", file: "praxis.adoption.answers.json" }]);
  }, 120_000);

  it("fails when the application, its start or Praxis's files changed", async () => {
    const root = await merged();
    const good = git(root, "rev-parse", "HEAD").trim();
    const attempt = async (files: Record<string, string | null>) => {
      git(root, "reset", "--quiet", "--hard", good);
      await write(root, files);
      commit(root);
      return (await adopt(root, "--next")).data;
    };
    expect(rules(await attempt({ "src/index.ts": APP["src/index.ts"].replace('"users":[]', '"users":[1]') }))).toEqual(["adopt/behaviour"]);
    expect(rules(await attempt({ "src/index.ts": null }))).toEqual(["adopt/entry-changed"]);
    expect(rules(await attempt({ "package.json": (await read(root, "package.json")).replace("node dist/index.js", "node dist/server.js") }))).toEqual(["adopt/entry-changed"]);
    expect(rules(await attempt({ "src/platform/locks.ts": null }))).toEqual(["adopt/foundation-missing"]);
    expect(rules(await attempt({ "prisma/schema.prisma": git(root, "show", "main:prisma/schema.prisma") }))).toEqual(["adopt/schema", "adopt/schema"]);
    expect(rules(await attempt({ "prisma/migrations/20250310091500_init": null }))).toEqual(["adopt/migration-changed"]);
  }, 180_000);
});

describe("text and interruption", () => {
  let built: BuiltCli;
  beforeAll(() => { built = buildCli(); }, 180_000);

  it("prints the findings with their fixes, and the steps", async () => {
    const root = await started({ ...TESTS, "test/behaviour/users.behaviour.mjs": BEHAVIOUR.replace("200", "204") });
    let printed = "";
    const progress: string[] = [];
    const next = () => runCli(["adopt", "--next", "--project", root], { create: async () => undefined, write: (text) => { printed = text; }, warn: (text) => progress.push(text) });
    await expect(next()).rejects.toMatchObject({ exitCode: 1 });
    expect(printed).toContain("Stage 1, Record behaviour: 1 problem\n\ntest/behaviour/users.behaviour.mjs:4  adopt/behaviour\n  lists users: ");
    expect(printed).toMatch(/Nothing was changed: the checks ran in a copy\. When the stage passes, adopt writes the files of stage 2, .*praxis\.adoption\.answers\.json and praxis\.adoption\.json\.$/);
    expect(progress).toContain("Running 1 behaviour test file");
    await write(root, TESTS);
    commit(root);
    await next();
    expect(printed).toContain("The stage passed.\n  wrote openapi/openapi.yaml\n");
    expect(printed).toContain("Stage 2, Add what is missing. Now do these:\n1. package.json: Install the packages");
  }, 120_000);

  it("leaves the project as it was when it is interrupted, and nothing running", async () => {
    const root = await started({ ...TESTS, "test/behaviour/slow.behaviour.mjs": 'import { test } from "node:test";\ntest("slow", () => new Promise((resolve) => setTimeout(resolve, 60_000)));\n' });
    const old = await snapshot(root);
    const child = spawn(process.execPath, [built.entry, "adopt", "--next", "--project", root], { env: process.env, stdio: ["ignore", "ignore", "pipe"] });
    let said = "";
    child.stderr!.on("data", (chunk: Buffer) => { said += chunk.toString(); });
    const closed = new Promise<number | null>((resolve) => child.on("close", resolve));
    while (!said.includes("Running 2 behaviour test files")) await new Promise((resolve) => setTimeout(resolve, 50));
    child.kill("SIGINT");
    expect(await closed).toBe(130);
    expect(await snapshot(root)).toEqual(old);
    expect(leftovers()).toEqual([]);
    expect(calls()).toMatch(/docker rm --force --volumes praxis-adopt-\S+\n$/);
    expect(spawnSync("pgrep", ["-f", "slow.behaviour.mjs"], { encoding: "utf8" }).stdout).toBe("");
  }, 120_000);
});
