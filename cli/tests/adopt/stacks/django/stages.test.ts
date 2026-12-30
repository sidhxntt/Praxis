import { existsSync, readdirSync, readFileSync } from "node:fs";
import { chmod } from "node:fs/promises";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { referenceFolder } from "../../../../src/adopt/handover";
import { changedHosting } from "../../../../src/adopt/stacks/django/checks";
import { adopt, cleanupScratch, commit, git, read, scratch, snapshot, write } from "../../helpers";
import { shed } from "./handAdopted";

/*
 * The stages of a Django adoption, with two programs in the place of the real
 * ones: docker, and a uv that answers for the project. What the project would
 * say about itself is in facts.json, what it answers in answers.json, so each
 * violation is one edit. e2e.test.ts does the same with everything real.
 */

const UV = `#!/usr/bin/env node
const fs = require("node:fs");
const args = process.argv.slice(2).join(" ");
const { DATABASE_URL, DJANGO_SETTINGS_MODULE, SECRET_KEY, AWS_SECRET_ACCESS_KEY = "none" } = process.env;
fs.appendFileSync("LOG", "uv " + args.split("\\n")[0].slice(0, 90).trim() + " | " + [DATABASE_URL.split("/").pop(), DJANGO_SETTINGS_MODULE, SECRET_KEY, AWS_SECRET_ACCESS_KEY].join(" ") + "\\n");
const fails = fs.existsSync("fails") && fs.readFileSync("fails", "utf8").trim();
if (fails && args.includes(fails)) { console.error("it broke"); process.exit(1); }
if (args.includes("manage.py shell") && !args.includes("makemigrations")) console.log("\\npraxis-adopt-facts:" + JSON.stringify(JSON.parse(fs.readFileSync("facts.json", "utf8"))));
if (args.includes("gunicorn")) {
  const answers = JSON.parse(fs.readFileSync("answers.json", "utf8"));
  require("node:http").createServer((request, response) => {
    const [status, body] = answers[request.method + " " + request.url] ?? [404, { detail: "Not found." }];
    response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
  }).listen(Number(/127\\.0\\.0\\.1:(\\d+)/.exec(args)[1]), "127.0.0.1");
}
`;
const FACTS = {
  urls: [{ parts: [["path", "api/me/"]], methods: ["GET"] }, { parts: [["path", "api/login/"]], methods: ["POST"] }],
  database: ["column members_user.email character varying(254) not null"], migrations: ["members.0001_initial"], permissions: ["members.user"],
  settings: { DEBUG: "1", ROOT_URLCONF: "2" }, middleware: ["django.middleware.common.CommonMiddleware"], apps: ["django.contrib.auth", "apps.members"],
};
const ANSWERS = { "GET /api/me/": [200, { email: "ada@example.com", nickname: "Ada" }], "POST /api/login/": [400, { email: ["This field is required."] }] };
const TESTS = `import assert from "node:assert/strict";
import { test } from "node:test";
test("me", async () => {
  const response = await fetch(process.env.BASE_URL + "/api/me/");
  assert.equal(response.status, 200);
  assert.equal((await response.json()).email, "ada@example.com");
  assert.equal((await fetch(process.env.BASE_URL + "/api/login/", { method: "POST" })).status, 400);
});
`;
const json = (value: unknown) => `${JSON.stringify(value, null, 1)}\n`;

let before: NodeJS.ProcessEnv;
let log: string;
let listener: net.Server;

beforeEach(async () => {
  before = { ...process.env };
  const tools = await scratch("praxis-adopt-tools-");
  log = path.join(tools, "log");
  listener = net.createServer((socket) => { socket.end(); });
  await new Promise<void>((resolve) => listener.listen(0, "127.0.0.1", resolve));
  const { port } = listener.address() as net.AddressInfo;
  await write(tools, { log: "", uv: UV.replace("LOG", log), docker: `#!/bin/sh\necho "docker $1" >> "${log}"\n[ "$1" = port ] && echo "127.0.0.1:${port}"\nexit 0\n` });
  for (const tool of ["uv", "docker"]) await chmod(path.join(tools, tool), 0o755);
  Object.assign(process.env, { TMPDIR: tools, PATH: `${tools}${path.delimiter}${process.env.PATH}`, DATABASE_URL: "postgresql://app:sekrit@db.acme.io/live", AWS_SECRET_ACCESS_KEY: "from-the-shell" });
});
afterEach(async () => {
  process.env = before;
  await new Promise((resolve) => listener.close(resolve));
});
afterAll(cleanupScratch);

const calls = () => readFileSync(log, "utf8").split("\n").filter(Boolean);
const rules = (data: { findings: Array<{ rule: string }> }) => data.findings.map((item) => item.rule.replace("adopt/", ""));

async function correct(root: string, change: (state: any) => void): Promise<void> {
  const state = JSON.parse(await read(root, "praxis.adoption.json"));
  change(state);
  await write(root, { "praxis.adoption.json": json(state) });
}

/** An adoption in stage 1 with its test written and committed. */
async function started(files: Record<string, string | null> = {}): Promise<string> {
  const root = await shed({ "facts.json": json(FACTS), "answers.json": json(ANSWERS), ...files });
  expect((await adopt(root)).exitCode).toBe(0);
  await correct(root, (state) => {
    state.environment.SECRET_KEY = "for-tests";
    state.routes = [{ method: "GET", path: "/api/me/" }, { method: "POST", path: "/api/login/", note: "nobody can sign up here" }];
  });
  await write(root, { "test/behaviour/me.behaviour.mjs": TESTS });
  commit(root, "behaviour tests");
  return root;
}

/** One that is in this stage, by the stages before it. */
async function inStage(stage: "foundation" | "move"): Promise<string> {
  const root = await started();
  for (const wanted of stage === "move" ? ["foundation", "move"] : ["foundation"]) {
    const { data } = await adopt(root, "--next");
    expect({ findings: data.findings, stage: data.stage }).toEqual({ findings: [], stage: wanted });
    commit(root, wanted);
  }
  return root;
}

describe("stage 1", () => {
  it("runs the project's own commands on a database of adopt's, and records answers, tables, addresses and settings", async () => {
    const root = await started();
    await write(root, { ".env": "SECRET_KEY=real\n" });
    const old = await snapshot(root);
    const { data } = await adopt(root, "--next");
    expect(data).toMatchObject({ ok: true, findings: [], stage: "foundation", coverage: [{ path: "/api/me/", statuses: [200] }, { path: "/api/login/", statuses: [400] }] });

    const uv = calls().filter((line) => line.startsWith("uv "));
    const environment = "shed.settings for-tests none";
    expect(uv.map((line) => line.replace(/127\.0\.0\.1:\d+/, "PORT"))).toEqual([
      `uv sync --locked | tests ${environment}`,
      `uv run python manage.py shell --no-imports --verbosity 0 --command | tests ${environment}`,
      `uv sync --locked | tests ${environment}`,
      `uv run python manage.py check | tests ${environment}`,
      `uv run python manage.py shell --no-imports --verbosity 0 --command | tests ${environment}`,
      `uv run python manage.py migrate --noinput | tests ${environment}`,
      `uv run python manage.py createsuperuser --noinput | tests ${environment}`,
      `uv run python manage.py migrate --noinput | behaviour ${environment}`,
      `uv run python manage.py createsuperuser --noinput | behaviour ${environment}`,
      `uv run pytest | tests ${environment}`,
      `uv run gunicorn --bind PORT shed.wsgi --workers 2 | behaviour ${environment}`,
      `uv run python manage.py migrate --noinput | again ${environment}`,
      `uv run python manage.py createsuperuser --noinput | again ${environment}`,
      `uv run gunicorn --bind PORT shed.wsgi --workers 2 | again ${environment}`,
      `uv run python manage.py shell --no-imports --verbosity 0 --command | behaviour ${environment}`,
      `uv run python manage.py shell --no-imports --verbosity 0 --command | again ${environment}`,
    ]);
    expect(calls().at(-1)).toBe("docker rm");
    expect(readdirSync(os.tmpdir()).filter((name) => name.startsWith("praxis-adopt-run-"))).toEqual([]);

    const recorded = JSON.parse(await read(root, "praxis.adoption.answers.json"));
    expect(recorded.answers["GET /api/me/ 200"].fields).toEqual({ email: "string", nickname: "string" });
    expect(recorded.project).toMatchObject({ urls: [{ path: "/api/me/", methods: ["GET"] }, { path: "/api/login/", methods: ["POST"] }], database: FACTS.database });
    expect(JSON.stringify(recorded)).not.toMatch(/ada@|Ada/);
    // Nothing of the project changed but its list of packages.
    const now = await snapshot(root);
    expect(Object.keys(old).filter((file) => now[file] !== old[file])).toEqual(["praxis.adoption.json", "pyproject.toml"]);
    expect(await read(root, "pyproject.toml")).toContain('    "psycopg[binary]==3.3.4",\n    "drf-spectacular==0.30.0",\n    "uvicorn==0.52.0",\n]');
    expect(data.steps.map((step: { do: string }) => step.do).join("\n")).toMatch(/run uv lock, and keep the uv\.lock[^]*core is not in INSTALLED_APPS yet/);
  });

  it("asks for the routes the list lacks before anything else runs", async () => {
    const root = await started({ "facts.json": json({ ...FACTS, urls: [...FACTS.urls, { parts: [["path", "api/"], ["pattern", "^hidden/(?P<pk>[^/.]+)/$"]], methods: ["DELETE"] }] }) });
    const { data } = await adopt(root, "--next");
    expect(rules(data)).toEqual(["route-unlisted"]);
    expect(data.findings[0].message).toContain("DELETE /api/hidden/:pk/");
    expect(calls().join("\n")).not.toContain("pytest");
  });

  it.each([
    ["sync", "install", "uv sync --locked"],
    ["manage.py check", "check", "uv run python manage.py check"],
    ["makemigrations", "models-changed", "makemigrations --check"],
    ["migrate --noinput", "migrate", "createsuperuser"],
    ["pytest", "tests", "uv run pytest"],
  ])("says what to do when %s fails", async (fails, rule, shown) => {
    const root = await started({ fails });
    const { data } = await adopt(root, "--next");
    expect(rules(data)).toEqual([rule]);
    expect(data.findings[0].message).toContain(shown);
    expect(data.findings[0].message).toContain("it broke");
    expect(data.files).toEqual([]);
  });
});

describe("stage 2 and later: every planted violation", () => {
  it.each<[string, (root: string) => Promise<void>, string[], RegExp]>([
    ["an answer that changed", (root) => write(root, { "answers.json": json({ ...ANSWERS, "GET /api/me/": [200, { email: "ada@example.com" }] }) }), ["answer-changed"], /the field nickname \(string\) is gone/],
    ["an old migration that was edited", async (root) => write(root, { "apps/members/migrations/0001_initial.py": `${await read(root, "apps/members/migrations/0001_initial.py")}\n` }), ["migration-changed"], /changed since the adoption started/],
    ["an old migration that was left out in a move", async (root) => { git(root, "mv", "apps/loans/migrations/0001_initial.py", "core/0001_first.py"); }, ["migration-changed"], /deleted/],
    ["a table that changed", (root) => write(root, { "facts.json": json({ ...FACTS, database: ["column accounts_user.email text"] }) }), ["schema-changed"], /members_user\.email/],
    ["a recorded migration that got another name", (root) => write(root, { "facts.json": json({ ...FACTS, migrations: ["accounts.0001_initial"] }) }), ["migration-history"], /accounts\.0001_initial/],
    ["a default permission that changed", (root) => write(root, { "facts.json": json({ ...FACTS, settings: { ...FACTS.settings, DEBUG: "other" } }) }), ["setting-changed"], /DEBUG/],
    ["a behaviour test that changed", (root) => write(root, { "test/behaviour/me.behaviour.mjs": TESTS.replace("nickname", "x").replace("200", "201") }), ["behaviour-changed"], /changed after it passed/],
    ["settings of another name", (root) => correct(root, (state) => { state.environment.DJANGO_SETTINGS_MODULE = "config.settings.production"; }), ["start-changed"], /DJANGO_SETTINGS_MODULE shed\.settings/],
    ["an entry file that is gone", (root) => write(root, { "shed/wsgi.py": null }), ["entry-changed"], /entry file is gone/],
  ])("%s", async (_name, plant, expected, message) => {
    const root = await inStage("foundation");
    await plant(root);
    commit(root);
    const { data } = await adopt(root, "--next");
    expect(rules(data)).toEqual(expected);
    expect(data.findings[0].message).toMatch(message);
  }, 60_000);

  it("lets the migrations move with their app, and says how the code moves", async () => {
    const root = await inStage("foundation");
    const { data } = await adopt(root, "--next");
    expect(data).toMatchObject({ ok: true, stage: "move" });
    const text = data.steps.map((step: { file?: string; do: string; code?: string }) => [step.file, step.do, step.code].join("\n")).join("\n\n");
    expect(text).toContain("Do not change business logic");
    expect(text).toContain('catalog: label = "catalog", loans: label = "lending", members: label = "members"');
    expect(text).toContain("apps/catalog/codes.py, apps/members/managers.py, shed/settings.py, shed/wsgi.py\nThese files stay where they are");
    expect(text).toContain('OLD = {"catalog", "loans", "members"}');
    expect(text).not.toMatch(/\bpdm\b/i);
    const reference = referenceFolder(root);
    expect(existsSync(path.join(reference, "modules/examples/views.py"))).toBe(true);
    expect(await read(reference, "Dockerfile")).toContain("uv sync --locked --no-dev");
    commit(root, "move");

    git(root, "mv", "apps/loans", "modules-loans");
    await correct(root, (state) => {
      state.app.start = "uv run gunicorn --bind 127.0.0.1:$PORT config.asgi";
      state.exclude.push("core/", "config/settings/development.py");
    });
    commit(root);
    const wrong = (await adopt(root, "--next")).data;
    expect(rules(wrong)).toContain("start-changed");
    expect(rules(wrong)).not.toContain("migration-changed");
    expect(wrong.findings.filter((item: { rule: string }) => item.rule === "adopt/exclude").map((item: { message: string }) => item.message).join()).toMatch(/"exclude" covers core\/config\.py/);
    expect(wrong.notes[0]).toContain(reference);
  }, 60_000);

  it("lists a line that starts something and changed in a file of the host", async () => {
    const root = await shed();
    const startCommit = git(root, "rev-parse", "HEAD").trim();
    expect(await changedHosting(root, { startCommit })).toEqual([]);
    await write(root, { Procfile: (await read(root, "Procfile")).replace("shed.wsgi", "config.wsgi"), Dockerfile: null });
    commit(root);
    await write(root, { "manage.py": (await read(root, "manage.py")).replace("shed.settings", "config.settings.development") });
    expect(await changedHosting(root, { startCommit })).toEqual([
      { name: "manage.py", before: "manage.py with shed.settings, unless DJANGO_SETTINGS_MODULE is set", after: "manage.py with config.settings.development, unless DJANGO_SETTINGS_MODULE is set" },
      { name: "Procfile", before: "gunicorn shed.wsgi --bind 0.0.0.0:$PORT --workers 2", after: "gunicorn config.wsgi --bind 0.0.0.0:$PORT --workers 2" },
      { name: "Dockerfile", before: "gunicorn shed.wsgi --bind 0.0.0.0:8000 --workers 2", after: null },
    ]);
  });
});
