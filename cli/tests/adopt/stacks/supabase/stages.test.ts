import { existsSync } from "node:fs";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";
import { referenceFolder } from "../../../../src/adopt/handover";
import { testCommand } from "../../../../src/adopt/behaviour";
import { projectEnvironment, Workspace } from "../../../../src/adopt/sandbox";
import { changedSupabaseCommands } from "../../../../src/adopt/stacks/supabase/checks";
import type { DatabaseRecord } from "../../../../src/adopt/stacks/supabase/database";
import type { LocalStack } from "../../../../src/adopt/stacks/supabase/local";
import { adopt, cleanupScratch, commit, git, read, repository, snapshot, write } from "../../helpers";
import { PLANTS } from "./handAdopted";

/*
 * The stages of a Supabase adoption with everything real but the Supabase: a
 * small server answers in its place, and its database is a list in this file.
 * What each stage writes, and that every rule stops it, is tried here;
 * e2e.test.ts goes the whole way with Docker, Deno and the CLI.
 */

type Answer = { status: number; body?: unknown; headers?: Record<string, string> };

const fake = vi.hoisted(() => ({
  database: {} as Record<string, Record<string, string>>,
  api: (() => ({ status: 404 })) as (method: string, path: string) => { status: number; body?: unknown; headers?: Record<string, string> },
  options: undefined as undefined | { environment: Record<string, string>; name: string },
  resets: 0,
}));

vi.mock("../../../../src/adopt/stacks/supabase/local", async (original) => ({
  ...(await original<object>()),
  needDocker: async () => undefined,
  findCli: async () => ({ command: ["supabase"], version: "3.6.0" }),
  withStack: async (workspace: Workspace, options: { copy: string; name: string; environment: Record<string, string> }, use: (stack: LocalStack) => Promise<unknown>) => {
    fake.options = options;
    return use({
      reset: async () => { fake.resets += 1; return []; },
      readDatabase: async () => structuredClone(fake.database) as DatabaseRecord,
      testDatabase: async () => [],
      async serve(_functions, call) {
        const server = http.createServer((request, response) => {
          const { status, body, headers }: Answer = fake.api(request.method!, request.url!);
          response.writeHead(status, { "content-type": "application/json", ...headers }).end(body === undefined ? "" : JSON.stringify(body));
        });
        await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
        try {
          return { value: await call((server.address() as net.AddressInfo).port) };
        } finally {
          server.closeAllConnections();
          server.close();
        }
      },
      test: (file, address) => workspace.run(testCommand(file), options.copy, projectEnvironment({ BASE_URL: address })),
    });
  },
}));

const DATABASE = {
  table: { "public.plants": "owner postgres, row level security on", "public.care_tips": "owner postgres, row level security off" },
  policy: { 'public.plants "people see their plants"': "permissive for select to public using ((auth.uid() = owner_id))" },
  grant: { "table public.care_tips to anon": "select" },
  "function body": { "public.water_plant(plant uuid)": "0".repeat(32) },
};
const API = (method: string, url: string): Answer => {
  if (url === "/functions/v1/plant-report") return method === "POST" ? { status: 200, body: { plants: [{ id: "a", name: "Fern" }], overdue: 1 }, headers: { "x-report": "1" } } : { status: 405, body: { error: "method_not_allowed" } };
  if (url === "/functions/v1/share-card/a") return { status: 200, body: { card: "Fern" } };
  if (url === "/functions/v1/weather-hook") return { status: 201, body: { stored: true } };
  return { status: 404, body: { error: "nothing" } };
};

const TEST = `import assert from "node:assert/strict";
import process from "node:process";
import { test } from "node:test";
const ask = async (method, path) => { const answer = await fetch(process.env.BASE_URL + path, { method }); return [answer.status, await answer.text()]; };
test("answers", async () => {
  assert.equal((await ask("POST", "/functions/v1/plant-report"))[0], 200);
  assert.equal((await ask("GET", "/functions/v1/share-card/a"))[0], 200);
  assert.equal((await ask("POST", "/functions/v1/weather-hook"))[0], 201);
});
`;
const ROUTES = [{ method: "POST", path: "/functions/v1/plant-report" }, { method: "GET", path: "/functions/v1/share-card/:id" }, { method: "POST", path: "/functions/v1/weather-hook" }];

beforeEach(() => {
  Object.assign(fake, { database: structuredClone(DATABASE), api: API, resets: 0 });
});
afterAll(cleanupScratch);

const stateOf = async (root: string) => JSON.parse(await read(root, "praxis.adoption.json"));
const change = async (root: string, changes: object) => write(root, { "praxis.adoption.json": `${JSON.stringify({ ...await stateOf(root), ...changes }, null, 2)}\n` });
const edit = async (root: string, file: string, from: string | RegExp, to: string) => {
  const text = await read(root, file);
  const changed = text.replace(from, to);
  expect(changed, `${file} has no ${String(from)}`).not.toBe(text);
  await write(root, { [file]: changed });
};
const rules = (data: { findings: Array<{ rule: string }> }) => data.findings.map((item) => item.rule);

/** A project whose stage 1 has passed and is committed; with "move", stage 2 too. */
async function at(stage: "foundation" | "move", folder?: string): Promise<string> {
  const root = await repository({}, { fixture: PLANTS, folder });
  await adopt(root);
  await change(root, { routes: ROUTES, environment: { CARD_BASE_URL: "http://cards.test", WEATHER_HOOK_KEY: "made up" }, tests: { functions: "node -e 0", database: [] } });
  await write(root, { "test/behaviour/plants.behaviour.mjs": TEST });
  commit(root);
  expect((await adopt(root, "--next")).data).toMatchObject({ findings: [], stage: "foundation" });
  commit(root);
  if (stage === "move") {
    expect((await adopt(root, "--next")).data).toMatchObject({ findings: [], stage: "move" });
    // Its deno test reads this file, and generated tests import the package under this name.
    await edit(root, "deno.json", '"std/assert"', '"@std/assert": "jsr:@std/assert@1.0.19",\n    "std/assert"');
    commit(root);
  }
  return root;
}

describe("starting, and stage 1", () => {
  it("writes the state with the functions, the last migration and one line for each function", async () => {
    const root = await repository({}, { fixture: PLANTS });
    const { data } = await adopt(root);
    expect(data).toMatchObject({ ok: true, stage: "behaviour", files: ["praxis.adoption.json"] });
    expect(await stateOf(root)).toMatchObject({
      tests: { functions: "deno test -A", database: ["supabase/tests"] },
      environment: { CARD_BASE_URL: "", WEATHER_HOOK_KEY: "" },
      adopted: { lastMigration: "20250110183000_profiles_and_photos.sql", functions: { "plant-report": { verifyJwt: true }, "share-card": { verifyJwt: false }, "weather-hook": { verifyJwt: false } } },
      routes: [{ method: "ALL", path: "/functions/v1/plant-report" }, { method: "ALL", path: "/functions/v1/share-card" }, { method: "ALL", path: "/functions/v1/weather-hook" }],
    });
    expect(data.steps.map((step: { do: string }) => step.do).join("\n")).toMatch(/only the making of users and data to SUPABASE_URL/);
    for (const [name, value] of [["WEATHER_HOOK_KEY", "postgresql://x@db.acme.io/x"], ["CARD_BASE_URL", "https://abcdefghijklmnopqrst.supabase.co"], ["SUPABASE_SERVICE_ROLE_KEY", "x"]]) {
      await change(root, { environment: { [name]: value } });
      commit(root);
      expect((await adopt(root, "--next")).data).toMatchObject({ ok: false, error: { code: "usage", message: expect.stringContaining(name) } });
    }
  });

  it("records the answers and the database, adds the shared code and touches nothing else", async () => {
    const root = await repository({}, { fixture: PLANTS });
    await adopt(root);
    await change(root, { routes: ROUTES, environment: { CARD_BASE_URL: "", WEATHER_HOOK_KEY: "made up" }, tests: { functions: "node -e 0", database: [] } });
    await write(root, { "test/behaviour/plants.behaviour.mjs": TEST });
    commit(root);
    const before = await snapshot(root, [".git"]);
    const { data } = await adopt(root, "--next");
    expect(data.findings).toEqual([]);
    expect(data.files).toEqual([
      "praxis.adoption.answers.json", "praxis.adoption.json",
      ...["auth.ts", "clients.ts", "config.ts", "http.ts", "observability.ts", "operational_policy.json"].map((file) => `supabase/functions/_shared/${file}`),
    ]);
    const now = await snapshot(root, [".git"]);
    expect(Object.keys(before).filter((file) => file !== "praxis.adoption.json" && now[file] !== before[file])).toEqual([]);
    expect(fake).toMatchObject({ resets: 1, options: { name: "plants", environment: { WEATHER_HOOK_KEY: "made up" } } });
    expect(fake.options!.environment).not.toHaveProperty("CARD_BASE_URL");
    const recorded = JSON.parse(await read(root, "praxis.adoption.answers.json"));
    expect(recorded.database).toEqual(DATABASE);
    expect(recorded.answers["POST /functions/v1/plant-report 200"]).toMatchObject({ fields: { "plants[].name": "string", overdue: "number" }, headers: ["x-report"] });
    expect(await stateOf(root)).toMatchObject({
      cli: "3.6.0",
      started: { environment: ["WEATHER_HOOK_KEY"] },
      unsafe: [expect.stringMatching(/without checking a JWT .*: share-card, weather-hook$/), "Tables without row level security that clients have rights on: public.care_tips"],
    });
    expect(data.steps[0].do).toMatch(/They stay as they are: change none of them now[^]*public\.care_tips/);
  });

  it("says which functions no test asks for, and what has no line", async () => {
    const root = await repository({}, { fixture: PLANTS });
    await adopt(root);
    await change(root, { routes: [ROUTES[0], ROUTES[2], { method: "GET", path: "/rest/v1/plants" }], tests: { functions: null, database: [] } });
    await write(root, { "test/behaviour/plants.behaviour.mjs": TEST });
    commit(root);
    const { data } = await adopt(root, "--next");
    expect(data.findings.map((item: { rule: string; message: string }) => [item.rule, item.message.slice(0, 60)])).toEqual([
      ["adopt/route-untested", "No behaviour test asks for GET /rest/v1/plants."],
      ["adopt/route-unlisted", "GET /functions/v1/share-card/a was answered, and no route in"],
    ]);
  });
});

/** Something an adoption must not do, and the rule that stops the stage. */
const PLANTED: ReadonlyArray<[string, (root: string) => Promise<unknown>, ...string[]]> = [
  ["an old migration that was edited", (root) => edit(root, "supabase/migrations/20240301101500_plants.sql", "(auth.uid() = owner_id)", "((select auth.uid()) = owner_id)"), "adopt/migration-changed"],
  ["a header on an old migration", (root) => edit(root, "supabase/migrations/20240301101500_plants.sql", /^/, "-- What: plants\n"), "adopt/migration-changed"],
  ["an old migration that is gone", (root) => write(root, { "supabase/migrations/20240415090000_waterings.sql": null }), "adopt/migration-changed"],
  ["a new migration", (root) => write(root, { "supabase/migrations/20260101000000_close_care_tips.sql": "alter table public.care_tips enable row level security;\n" }), "adopt/migration-added"],
  ["verify_jwt turned on", (root) => edit(root, "supabase/config.toml", "verify_jwt = false # the weather service has no account", "verify_jwt = true"), "adopt/verify-jwt-changed"],
  ["verify_jwt turned off", (root) => edit(root, "supabase/config.toml", "verify_jwt = true", "verify_jwt = false"), "adopt/verify-jwt-changed"],
  ["verify_jwt left to its default", (root) => edit(root, "supabase/config.toml", "verify_jwt = false # the weather service has no account\n", ""), "adopt/verify-jwt-changed"],
  ["a setting of config.toml", (root) => edit(root, "supabase/config.toml", "minimum_password_length = 8", "minimum_password_length = 6"), "adopt/config-changed"],
  ["a function with another name", async (root) => { git(root, "mv", "supabase/functions/weather-hook", "supabase/functions/weather_hook"); }, "adopt/function-gone", "adopt/function-added"],
  ["a function that is said to have been open from the start", async (root) => { const { adopted } = await stateOf(root); await change(root, { adopted: { ...adopted, functions: { ...adopted.functions, "plant-report": { verifyJwt: false } } } }); }, "adopt/adopted-changed"],
  ["a later last migration", async (root) => change(root, { adopted: { ...(await stateOf(root)).adopted, lastMigration: "20990101000000_x.sql" } }), "adopt/adopted-changed"],
  ["a behaviour test that was edited", (root) => edit(root, "test/behaviour/plants.behaviour.mjs", "201", "200"), "adopt/behaviour-changed"],
  ["the record of the answers", (root) => edit(root, "praxis.adoption.answers.json", '"overdue": "number"', '"overdue": "string"'), "adopt/answers-changed"],
  ["the record of the database", (root) => edit(root, "praxis.adoption.answers.json", "auth.uid() = owner_id", "true"), "adopt/answers-changed"],
  ["a changed answer", async () => { fake.api = (method, url) => (url === "/functions/v1/plant-report" ? { status: 200, body: { plants: [{ id: "a" }], overdue: 1 }, headers: { "x-report": "1" } } : API(method, url)); }, "adopt/answer-changed"],
  ["a header that is gone", async () => { fake.api = (method, url) => ({ ...API(method, url), headers: {} }); }, "adopt/answer-changed"],
  ["a changed policy", async () => { fake.database.policy['public.plants "people see their plants"'] = "permissive for select to public using (true)"; }, "adopt/database-changed"],
  ["a changed database function", async () => { fake.database["function body"]["public.water_plant(plant uuid)"] = "1".repeat(32); }, "adopt/database-changed"],
  ["a changed grant", async () => { delete fake.database.grant["table public.care_tips to anon"]; }, "adopt/database-changed"],
];

describe("what an adoption must not do", () => {
  it.each(PLANTED)("%s stops stage 2", async (_name, plant, ...expected) => {
    const root = await at("foundation");
    await plant(root);
    commit(root);
    const { data, exitCode } = await adopt(root, "--next");
    expect(rules(data)).toEqual(expected);
    expect({ exitCode, ok: data.ok, stage: data.stage, files: data.files }).toEqual({ exitCode: 1, ok: false, stage: "foundation", files: [] });
  }, 60_000);

  it("stops stage 3 for the same, and for what only that stage could do", async () => {
    const root = await at("move");
    for (const file of ["supabase/functions/health/index.ts", "supabase/functions/examples/handler.ts", "supabase/functions/deno.json", "package.json"]) expect(existsSync(path.join(referenceFolder(root), file)), file).toBe(true);
    // Not to be copied: the migration, its suite, and a workflow that deploys.
    for (const file of ["supabase/migrations/20261221000000_foundation.sql", "supabase/tests/00_foundation_test.sql", ".github/workflows/ci.yml"]) expect(existsSync(path.join(referenceFolder(root), file)), file).toBe(false);
    expect((await stateOf(root)).exclude).toEqual(expect.arrayContaining([".github/workflows/ci.yml", "supabase/functions/health/", "supabase/migrations/20261221000000_foundation.sql"]));

    const { environment, exclude } = await stateOf(root);
    await change(root, { environment: { ...environment, NEW_KEY: "x" }, exclude: [...exclude, "supabase/functions/deno.json", "types/"] });
    await edit(root, "supabase/config.toml", "verify_jwt = true", "verify_jwt = false");
    await write(root, { "supabase/migrations/20240415090000_waterings.sql": "select 1;\n" });
    commit(root);
    const { data } = await adopt(root, "--next");
    expect(rules(data)).toEqual(["adopt/verify-jwt-changed", "adopt/start-changed", "adopt/exclude", "adopt/exclude", "adopt/migration-changed"]);
    expect(data.notes[0]).toContain(referenceFolder(root));
  }, 60_000);

  it("names what still points at a file that moved, what Git ignores, and tests at the root that new code would break", async () => {
    const root = await at("move");
    await write(root, {
      ".gitignore": `${await read(root, ".gitignore")}.agents/\n`,
      "scripts/build.sh": "deno run supabase/functions/share-card/page.ts > supabase/functions/share-card/out.html\n",
      "README.md": "See supabase/functions/share-card/page.ts.\n",
      "supabase/functions/share-card/page.ts": null,
      "supabase/functions/share-card/page_view.ts": await read(root, "supabase/functions/share-card/page.ts"),
    });
    await edit(root, "deno.json", '"@std/assert": "jsr:@std/assert@1.0.19",\n    ', "");
    await change(root, { tests: { functions: "deno test -A", database: [] } });
    commit(root);
    const { data } = await adopt(root, "--next");
    const about = (rule: string) => data.findings.filter((item: { rule: string }) => item.rule === rule);
    expect(about("adopt/old-path")).toMatchObject([{ file: "scripts/build.sh", line: 1, message: expect.stringContaining("supabase/functions/share-card/page.ts") }]);
    expect(about("adopt/ignored-file")).toMatchObject([{ file: ".gitignore", message: expect.stringContaining(".agents/mcp_config.json") }]);
    expect(about("adopt/root-imports")).toMatchObject([{ file: "deno.json", fix: expect.stringContaining("jsr:@std/assert@") }]);
    expect(data.findings).toHaveLength(3);
    // What the fix says to write.
    const ignored = await read(root, ".gitignore");
    await write(root, { ".gitignore": ignored.replace(".agents/\n", ".agents/*\n!.agents/mcp_config.json\n") });
    commit(root);
    expect(rules((await adopt(root, "--next")).data)).toEqual(["adopt/root-imports", "adopt/old-path"]);
    await write(root, { ".gitignore": ignored });
    // Without the file, on purpose.
    const { exclude } = await stateOf(root);
    await change(root, { exclude: [...exclude, ".agents/"] });
    commit(root);
    expect(rules((await adopt(root, "--next")).data)).toEqual(["adopt/root-imports", "adopt/old-path"]);
  }, 60_000);

  it("does the same in a folder of a larger repository, whose root gets a check of its own", async () => {
    const root = await at("move", "backend");
    const outside = path.join(referenceFolder(root), "for-the-repository-root/.github");
    const workflow = await read(outside, "workflows/backend.yml");
    expect(workflow).toMatch(/paths: \["backend\/\*\*"[^]*working-directory: backend[^]*uses: actions\/checkout@[0-9a-f]{40} [^]*uses: denoland\/setup-deno@[0-9a-f]{40} [^]*verify --fast\n$/);
    expect(workflow).not.toMatch(/deploy|db push/);
    expect(await read(outside, "dependabot.yml")).toContain("directory: /backend");
    expect(await stateOf(root)).toMatchObject({ folder: "backend", exclude: expect.arrayContaining([".github/", "supabase/functions/health/"]) });
    await edit(root, "supabase/migrations/20240301101500_plants.sql", /^/, "-- tidied\n");
    await write(root, { "supabase/migrations/20260101000000_more.sql": "select 1;\n" });
    await edit(root, "supabase/config.toml", "verify_jwt = true", "verify_jwt = false");
    commit(root);
    expect((await adopt(root, "--next")).data.findings).toMatchObject([
      { rule: "adopt/verify-jwt-changed", file: "supabase/config.toml" },
      { rule: "adopt/migration-added", file: "supabase/migrations/20260101000000_more.sql" },
      { rule: "adopt/migration-changed", file: "supabase/migrations/20240301101500_plants.sql" },
    ]);
  }, 60_000);

  it("compares the database before anything else runs, in stage 3 too", async () => {
    const root = await at("move");
    await write(root, { "package.json": '{"name":"plants","private":true}\n', "package-lock.json": '{"name":"plants","lockfileVersion":3,"requires":true,"packages":{"":{"name":"plants"}}}\n' });
    commit(root);
    fake.database.table["public.care_tips"] = "owner postgres, row level security on";
    fake.api = () => ({ status: 500 });
    const { data } = await adopt(root, "--next");
    expect(rules(data)).toEqual(["adopt/database-changed"]);
    expect(data.findings[0].message).toContain("the table public.care_tips was: owner postgres, row level security off\n  and is: owner postgres, row level security on");
  }, 60_000);
});

describe("what an adoption may do", () => {
  it("adds comments, names the default and moves the files of a function", async () => {
    const root = await at("foundation");
    await edit(root, "supabase/config.toml", 'import_map = "./functions/share-card/deno.json"', 'import_map = "./functions/deno.json"\nentrypoint = "./functions/share-card/index.ts"\nenabled = true');
    await edit(root, "supabase/config.toml", /$/, "\n# praxiflow add function inserts each new block above this line.\n# @praxis:functions\n");
    commit(root);
    expect((await adopt(root, "--next")).data).toMatchObject({ findings: [], stage: "move" });
  }, 60_000);

  it("takes what other people changed meanwhile, once the person accepts it by name", async () => {
    const root = await at("foundation");
    await write(root, { "supabase/migrations/20260101000000_notes.sql": "create table public.notes (id int);\n" });
    commit(root);
    fake.database.table["public.notes"] = "owner postgres, row level security off";
    fake.database.column = { "public.notes.id": "integer" };
    const accept = (what: string[]) => change(root, { accepted: [{ route: "database", what, reason: "notes came from the main branch" }] });
    await accept(["migration 20260101000000_notes.sql"]);
    commit(root);
    // It may be applied already, so it is as old as the others: no header is asked of it.
    const [behind] = (await adopt(root, "--next")).data.findings;
    expect(behind).toMatchObject({ rule: "adopt/adopted-changed", fix: expect.stringContaining('"lastMigration":"20260101000000_notes.sql"') });
    const { adopted } = await stateOf(root);
    await change(root, { adopted: { ...adopted, lastMigration: "20260101000000_notes.sql" } });
    commit(root);
    const { data } = await adopt(root, "--next");
    expect(data.findings).toMatchObject([{ rule: "adopt/database-changed", message: expect.stringContaining("1 difference.\n- the table public.notes is new"), fix: expect.stringContaining('"what":["table public.notes"]') }]);
    await accept(["migration 20260101000000_notes.sql", "table public.notes"]);
    commit(root);
    expect((await adopt(root, "--next")).data).toMatchObject({ findings: [], stage: "move" });
    await edit(root, "deno.json", '"std/assert"', '"@std/assert": "jsr:@std/assert@1.0.19",\n    "std/assert"');
    await accept(["migration 20260101000000_notes.sql", "table public.notes", "table public.typo"]);
    commit(root);
    expect(rules((await adopt(root, "--next")).data)).toContain("adopt/accepted-unused");
  }, 90_000);

  it("takes a function and a setting that came from the main branch, once each is accepted by name", async () => {
    const root = await at("foundation");
    await write(root, { "supabase/functions/late-news/index.ts": "Deno.serve(() => new Response());\n" });
    await edit(root, "supabase/config.toml", "minimum_password_length = 8", "minimum_password_length = 10");
    await edit(root, "supabase/config.toml", /$/, "\n[functions.late-news]\nverify_jwt = false\n");
    commit(root);
    const { data } = await adopt(root, "--next");
    expect(rules(data)).toEqual(["adopt/function-added", "adopt/config-changed"]);
    expect(data.findings[0].fix).toContain('"what":["function late-news"]');
    expect(data.findings[1].fix).toContain('"what":["setting auth.minimum_password_length"]');
    const { adopted } = await stateOf(root);
    await change(root, { accepted: [{ route: "database", what: ["function late-news", "setting auth.minimum_password_length"], reason: "from the main branch" }], adopted: { ...adopted, functions: { ...adopted.functions, "late-news": { verifyJwt: false } } } });
    commit(root);
    expect((await adopt(root, "--next")).data).toMatchObject({ findings: [], stage: "move" });
  }, 90_000);

  it("lists the commands that start, test or deploy it and are not what they were", async () => {
    const root = await repository({}, { fixture: PLANTS });
    const startCommit = git(root, "rev-parse", "HEAD").trim();
    expect(await changedSupabaseCommands(root, { startCommit })).toEqual([]);
    await edit(root, "Makefile", "supabase functions deploy", "supabase functions deploy --no-verify-jwt");
    await edit(root, "Makefile", "\tsupabase start\n", "\ttrue\n");
    expect(await changedSupabaseCommands(root, { startCommit })).toEqual([
      { name: "Makefile", before: "supabase start", after: null },
      { name: "Makefile", before: "supabase functions deploy", after: "supabase functions deploy --no-verify-jwt" },
    ]);
  });
});
