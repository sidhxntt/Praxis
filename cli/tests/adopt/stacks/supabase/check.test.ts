import { afterAll, describe, expect, it } from "vitest";
import { ownAddresses, rewriteConfigToml, withPorts } from "../../../../src/verify/supabase";
import { functionVariables } from "../../../../src/adopt/stacks/supabase/detect";
import { stackConfig } from "../../../../src/adopt/stacks/supabase/local";
import { configuredFunctions, parseSettings } from "../../../../src/adopt/stacks/supabase/toml";
import { adopt, cleanupScratch, repository, snapshot } from "../../helpers";
import { PLANTS } from "./handAdopted";

/* praxiflow adopt --check on a Supabase project: what it reads, and what it refuses. */

afterAll(cleanupScratch);

const plants = (changes: Readonly<Record<string, string | null>> = {}, options: { folder?: string } = {}) => repository(changes, { fixture: PLANTS, ...options });

describe("praxiflow adopt --check on a Supabase project it can adopt", () => {
  it("reports what it found and what would change, and writes nothing", async () => {
    const root = await plants();
    const before = await snapshot(root);
    const { data, exitCode } = await adopt(root, "--check");
    expect({ exitCode, ok: data.ok, blockers: data.blockers }).toEqual({ exitCode: 0, ok: true, blockers: [] });
    expect(await snapshot(root)).toEqual(before);
    expect(data.detected).toEqual({
      stack: "supabase",
      name: "plants",
      folder: null,
      packageManager: "npm",
      versions: { postgres: null, supabaseJs: "2.120.1", cli: null },
      functions: [
        { name: "plant-report", verifyJwt: true, entry: "supabase/functions/plant-report/index.ts" },
        { name: "share-card", verifyJwt: false, entry: "supabase/functions/share-card/index.ts" },
        { name: "weather-hook", verifyJwt: false, entry: "supabase/functions/weather-hook/index.ts" },
      ],
      migrations: ["20240301101500_plants.sql", "20240415090000_waterings.sql", "20250110183000_profiles_and_photos.sql"],
      tests: { functions: "deno test -A", database: true },
      environment: ["CARD_BASE_URL", "WEATHER_HOOK_KEY"],
      deployment: [".github/workflows/tests.yml"],
      codeSearches: [],
    });
    expect(data.config).toMatchObject({ schemaVersion: 4, name: "plants", shape: "backend", backend: { architecture: "serverless", platform: "supabase", auth: { provider: "platform" }, capabilities: { resolved: [] } } });
    // Shared code nothing runs yet: no migration, no function, no package.json.
    expect(data.changes).toMatchObject({ dependencies: [], versions: [] });
    expect(data.changes.files).toEqual(["auth.ts", "clients.ts", "config.ts", "http.ts", "observability.ts", "operational_policy.json"].map((file) => `supabase/functions/_shared/${file}`));
    const later = data.changes.later.map((item: { path: string }) => item.path);
    expect(later).toEqual(expect.arrayContaining(["package.json", "types/database.ts", "supabase/functions/deno.json", "AGENTS.md"]));
    expect(later.filter((file: string) => /migrations\/\d|health|webhook_example|rate_limit|workflows|supabase\/config\.toml/.test(file))).toEqual([]);
  });

  it("finds it in a folder, and names it at the repository's root", async () => {
    const root = await plants({}, { folder: "backend" });
    expect((await adopt(root, "--check")).data).toMatchObject({ ok: true, detected: { folder: "backend", stack: "supabase" } });
    const { data } = await adopt(`${root}/..`, "--check");
    expect(data.blockers).toMatchObject([{ code: "several-applications", message: expect.stringContaining("The Supabase application is in backend."), fix: expect.stringContaining("--project backend") }]);
  });

  it("keeps a shared file of the project's own, which waits with what uses it", async () => {
    const { data } = await adopt(await plants({ "supabase/functions/_shared/http.ts": "export const ok = 1;\n" }), "--check");
    expect(data.changes.files).toEqual(["clients.ts", "config.ts", "observability.ts", "operational_policy.json"].map((file) => `supabase/functions/_shared/${file}`));
    expect(data.changes.later).toEqual(expect.arrayContaining([
      { path: "supabase/functions/_shared/http.ts", stage: 3, reason: expect.stringContaining("has its own") },
      { path: "supabase/functions/_shared/auth.ts", stage: 3, reason: expect.stringContaining("it uses supabase/functions/_shared/http.ts") },
    ]));
  });

  it("says where the live project is named, and that its copies do not reach it", async () => {
    const { data } = await adopt(await plants({ "supabase/migrations/20250201000000_call.sql": "select net.http_post('https://abcdefghijklmnopqrst.supabase.co/functions/v1/weather-hook');\n" }), "--check");
    expect(data.ok).toBe(true);
    expect(data.notes).toEqual([expect.stringMatching(/^The live project's address is written in supabase\/migrations\/20250201000000_call\.sql\. .*nothing there calls the live project\.$/)]);
  });

  it("leaves out files the CLI does not take for a migration, and says which scripts search the functions' code", async () => {
    const { data } = await adopt(await plants({
      "supabase/migrations/schema.sql": "create table old (id int);\n",
      "supabase/migrations/notes_2024.sql": "select 1;\n",
      "scripts/secrets.sh": "rg 'Deno\\.env\\.get\\(\"[A-Z_]+' supabase/functions | sort -u\n",
      "scripts/probe.ts": "console.log(Deno.env.get(\"PROBE\"));\n",
    }), "--check");
    expect(data.blockers).toEqual([]);
    expect(data.detected.migrations).toEqual(["20240301101500_plants.sql", "20240415090000_waterings.sql", "20250110183000_profiles_and_photos.sql"]);
    expect(data.detected.codeSearches).toEqual(["scripts/secrets.sh"]);
  });

  it("leaves an Express backend that keeps its database there to Express", async () => {
    const { data } = await adopt(await plants({ "package.json": '{"dependencies":{"express":"^5.0.0"}}\n' }), "--check");
    expect(data.detected).not.toHaveProperty("stack");
    expect((await adopt(await plants({ "package.json": '{"dependencies":{"@nestjs/core":"^11.0.0"}}\n' }), "--check")).data.blockers[0]).toMatchObject({ code: "stack-unsupported", message: expect.stringContaining("NestJS") });
  });
});

const TOML = 'project_id = "plants"\n';
const REFUSED: ReadonlyArray<[string, string, Record<string, string | null>, RegExp]> = [
  ["a project that is one of Praxis already", "already-praxis", { "praxis.config.json": "{}\n" }, /praxiflow status/],
  ["a config.toml nobody can read", "config-toml", { "supabase/config.toml": `${TOML}[functions.plant-report\nverify_jwt = true\n` }, /line 2/],
  ["a frontend in the same package", "frontend-present", { "package.json": '{"dependencies":{"next":"16.0.0"}}\n' }, /Next\.js.*git mv supabase backend\/supabase/s],
  ["another project beside it", "several-applications", { "mobile/pubspec.yaml": "name: plants_app\n" }, /mobile\/pubspec\.yaml/],
  ["no migration", "no-migrations", { "supabase/migrations": null }, /supabase db pull/],
  ["a last migration without a timestamp", "migration-names", { "supabase/migrations/99999_late.sql": "select 1;\n" }, /99999_late\.sql/],
  ["an old PostgreSQL", "database-version", { "supabase/config.toml": `${TOML}[db]\nmajor_version = 14\n` }, /PostgreSQL 14/],
  ["a function without its file", "function-entry", { "supabase/functions/share-card/index.ts": null }, /share-card/],
  ["code outside supabase/", "outside-code", { "supabase/functions/plant-report/due.ts": 'export { daysUntilDue } from "../../../shared/due.ts";\n' }, /\.\.\/\.\.\/\.\.\/shared\/due\.ts \(supabase\/functions\/plant-report\/due\.ts:1\)/],
  ["the address of a database", "database-address", { "supabase/functions/plant-report/due.ts": 'export const url = "postgresql://postgres:hunter2@db.acme.io/x";\n' }, /environment variable/],
];

describe("what praxiflow adopt refuses about a Supabase project", () => {
  it.each(REFUSED)("%s", async (_name, code, changes, says) => {
    const { data, exitCode } = await adopt(await plants(changes), "--check");
    expect(data.blockers.map((blocker: { code: string }) => blocker.code)).toEqual([code]);
    expect(`${data.blockers[0].message}\n${data.blockers[0].fix}`).toMatch(says);
    expect(JSON.stringify(data)).not.toContain("hunter2");
    expect(exitCode).toBe(1);
  });
});

describe("reading config.toml", () => {
  it("reads tables, quoted names, lists over several lines and comments", () => {
    const settings = parseSettings('a = 1 # one\n[api]\nschemas = [\n  "public", # the API\n  "x",\n]\n[functions."send-mail"]\nverify_jwt=false\n[auth.hook.send_sms]\nuri = "http://x/#y"\n[[edge]]\nname = \'one\'\n[[edge]]\nname = "two"\n');
    expect([...settings]).toEqual([["a", "1"], ["api.schemas", '["public","x"]'], ["functions.send-mail.verify_jwt", "false"], ["auth.hook.send_sms.uri", '"http://x/#y"'], ["edge.0.name", "'one'"], ["edge.1.name", '"two"']]);
    expect(configuredFunctions(settings)).toEqual(["send-mail"]);
    expect(() => parseSettings("a = 1\nb\n")).toThrow("line 2 is not TOML");
  });

  it("reads a function that is written on one line, and what a branch of the project has for itself", () => {
    const settings = parseSettings('[functions]\nopen = { verify_jwt = false, import_map = "./a,b.json", static_files = ["x", "y"] }\nclosed.verify_jwt = true\n[remotes.preview]\nproject_id = "abcdefghijklmnopqrst"\nauth = { hook = { send_sms = { enabled = true } }, empty = {} }\n');
    expect([...settings]).toEqual([
      ["functions.open.verify_jwt", "false"], ["functions.open.import_map", '"./a,b.json"'], ["functions.open.static_files", '["x","y"]'], ["functions.closed.verify_jwt", "true"],
      ["remotes.preview.project_id", '"abcdefghijklmnopqrst"'], ["remotes.preview.auth.hook.send_sms.enabled", "true"], ["remotes.preview.auth.empty", "{}"],
    ]);
    expect(configuredFunctions(settings)).toEqual(["open", "closed"]);
  });

  it("finds the variables a function reads, however it calls the environment", () => {
    expect(functionVariables('Deno.env.get("A"); env.get("B"); denoEnv.get(\'C\'); deps.env.get("D"); // Deno.env.get("E")\nheaders.get("F"); params.get("G"); requireEnv(denoEnv(), "H"); optionalEnv(env,\n  "I")')).toEqual(["A", "B", "C", "D", "H", "I"]);
  });
});

describe("the config.toml and the files of adopt's own Supabase", () => {
  it("has ports of its own where the project left them to the defaults", () => {
    expect(withPorts('project_id = "x"\n')).toBe('project_id = "x"\n\n[api]\nport = 54321\n\n[db]\nport = 54322\nshadow_port = 54320\n');
    const whole = '[api]\nport = 54321\nschemas = ["public"]\n[db]\nshadow_port = 54320\nport = 54322\n';
    expect(withPorts(whole)).toBe(whole);
    expect(withPorts('[api]\nschemas = ["public"]\n[db.seed]\nenabled = true\n')).toBe('[api]\nport = 54321\nschemas = ["public"]\n[db.seed]\nenabled = true\n\n[db]\nport = 54322\nshadow_port = 54320\n');
  });

  it("sends no email through the project's own mail server", () => {
    const config = stackConfig('[auth.email.smtp]\nenabled = true\nhost = "smtp.acme.io"\npass = "env(SMTP)"\n\n[auth.sms]\nenable_signup = true\n');
    expect(config).not.toContain("acme");
    expect(config).toContain("[auth.sms]\nenable_signup = true");
    expect(config).toContain("[local_smtp]\nport = 54324");
  });

  it("gives an Auth hook the port of this stack", () => {
    const hook = '[auth.hook.send_sms]\nenabled = true\nuri = "http://host.docker.internal:54321/functions/v1/send-sms"\n[auth]\nsite_url = "http://127.0.0.1:3000"\n';
    const { text, api } = rewriteConfigToml(withPorts(hook), "x", [7001, 7002, 7003]);
    expect(api).toBe(7001);
    expect(text).toContain('uri = "http://host.docker.internal:7001/functions/v1/send-sms"');
    expect(text).toContain("127.0.0.1:3000");
  });

  it("names neither the live project nor a stack the person has running", () => {
    const text = "https://abcdefghijklmnopqrst.supabase.co/functions/v1/x https://abcdefghijklmnopqrst.functions.supabase.co postgres.abc.pooler.supabase.com http://host.docker.internal:54321/functions/v1/y http://127.0.0.1:3000 https://plants.example.com npm:@supabase/supabase-js@2";
    expect(ownAddresses(text, 54321)).toBe("https://abcdefghijklmnopqrst.supabase.invalid/functions/v1/x https://abcdefghijklmnopqrst.functions.supabase.invalid postgres.abc.pooler.supabase.invalid http://kong:8000/functions/v1/y http://127.0.0.1:3000 https://plants.example.com npm:@supabase/supabase-js@2");
  });
});
