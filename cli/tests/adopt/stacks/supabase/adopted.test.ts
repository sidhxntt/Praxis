import { realpathSync } from "node:fs";
import { cp } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { composeServed } from "../../../../src/adopt/foundation";
import { handOver, referenceFolder } from "../../../../src/adopt/handover";
import type { LogicReport } from "../../../../src/adopt/logic";
import { anchorFindings, movedLogic, sharedNames } from "../../../../src/adopt/stacks/supabase/checks";
import type { SupabaseState } from "../../../../src/adopt/stacks/supabase/state";
import { verifyJob } from "../../../../src/adopt/stacks/supabase/foundation";
import { handoverSteps, moveSteps } from "../../../../src/adopt/stacks/supabase/steps";
import { validateConfig } from "../../../../src/config/schema";
import { architectureRecordJsonSchema, parseArchitectureRecord } from "../../../../src/foundation";
import { generateJob, generateMigration, generateResource, generateSupabaseFunction, generateSupabaseRpc } from "../../../../src/generators";
import type { Tree } from "../../../../src/lifecycle/tree";
import { runArchitectureCheck } from "../../../../src/lifecycle/architecture";
import { runDoctor } from "../../../../src/lifecycle/doctor";
import { runStatus } from "../../../../src/lifecycle/status";
import { runSync } from "../../../../src/lifecycle/sync";
import { runUpgrade } from "../../../../src/lifecycle/upgrade";
import { loadVerifyProject } from "../../../../src/verify/project";
import { fromWorkdir, hasFoundation, newLintFindings, prepareWorkdir, removeWorkdir, supabaseCommand } from "../../../../src/verify/supabase";
import { configTomlEnv } from "../../../../src/verify/supabaseProbes";
import type { VerifyContext } from "../../../../src/verify/types";
import { cleanupScratch, commit, fromOlderPraxis, git, read, scratch, write } from "../../helpers";
import { adoptedByHand } from "./handAdopted";

/*
 * After stage 3, without running anything: the plants project adopted by hand
 * is a Praxis project to every command, what it had on the first day is a
 * note, what comes later is held to the rules, and every edit of its logic is
 * on the list. e2e.test.ts runs it all for real.
 */

let root: string;
let state: SupabaseState;
let records: string[];

beforeAll(async () => {
  ({ root, state, records } = await adoptedByHand());
  commit(root, "adopted");
}, 120_000);
afterAll(cleanupScratch);

const copyOf = async (changes: Readonly<Record<string, string | null>> = {}): Promise<string> => {
  const copy = path.join(await scratch(), "plants");
  await cp(root, copy, { recursive: true });
  await write(copy, changes);
  return copy;
};
const found = async (project: string, rule: string) => (await runArchitectureCheck(project)).findings.filter((finding) => finding.rule === rule).map((finding) => `${finding.severity} ${finding.file}:${finding.line}`);

describe("the plants project, adopted by hand", () => {
  it("is a Praxis project without drift to doctor, status, sync and upgrade", async () => {
    expect(records).toEqual(expect.arrayContaining(["AGENTS.md", "docs/decisions/0002-adopt-praxis.md", "praxis.architecture.json", "praxis.config.json", "praxis.fingerprints.json", "supabase/migrations/README.md"]));
    expect(records.filter((file) => /\.(ts|sql|toml|yml)$/.test(file) && !/^\.(codex|github\/dependabot|gitleaks)/.test(file))).toEqual([]);
    const doctor = await runDoctor({ cwd: root, architecture: true });
    expect(doctor.findings.filter((finding) => finding.severity !== "info")).toEqual([]);
    expect(await runStatus({ cwd: root })).toMatchObject({ ok: true, architecture: { features: ["plant-report", "share-card", "weather-hook"] } });
    expect((await runSync({ cwd: root, dryRun: true })).files.filter((file) => file.action !== "unchanged")).toEqual([]);
    expect(await runUpgrade({ cwd: root, dryRun: true })).toMatchObject({ status: "up-to-date", applied: [] });
  }, 90_000);

  it("keeps what it had on the first day in its record, and sync leaves it there", async () => {
    const record = JSON.parse(await read(root, "praxis.architecture.json"));
    expect(record.adopted).toEqual({ lastMigration: "20250110183000_profiles_and_photos.sql", functions: { "plant-report": { verifyJwt: true }, "share-card": { verifyJwt: false }, "weather-hook": { verifyJwt: false } } });
    const copy = await copyOf({ "supabase/functions/later/index.ts": "Deno.serve(() => new Response());\n", "supabase/functions/later/index_test.ts": "\n", "supabase/functions/with-hyphen/index.ts": "\n" });
    const report = await runSync({ cwd: copy });
    expect(report.features).toMatchObject({ added: ["later"], removed: [], ignored: ["with-hyphen"] });
    expect(JSON.parse(await read(copy, "praxis.architecture.json")).adopted).toEqual(record.adopted);
    // A name with a hyphen is one of these functions, or a mistake.
    expect(() => parseArchitectureRecord({ ...record, features: ["with-hyphen"] })).toThrow(/with-hyphen/);
    expect(() => parseArchitectureRecord({ ...record, adopted: undefined })).toThrow(/plant-report/);
    expect(JSON.stringify(architectureRecordJsonSchema())).toContain('"lastMigration"');
  }, 60_000);

  it("keeps it when a newer Praxis upgrades the project", async () => {
    const copy = await copyOf();
    const { adopted, features } = JSON.parse(await read(copy, "praxis.architecture.json"));
    const current = await fromOlderPraxis(copy, "supabase/functions/_shared/clients.ts");
    commit(copy, "older");
    expect((await runUpgrade({ cwd: copy })).applied.map((item) => item.path)).toContain("supabase/functions/_shared/clients.ts");
    expect(await read(copy, "supabase/functions/_shared/clients.ts")).toBe(current);
    expect(JSON.parse(await read(copy, "praxis.architecture.json"))).toMatchObject({ adopted, features });
    expect((await runArchitectureCheck(copy)).findings.filter((finding) => finding.severity !== "info")).toEqual([]);
  }, 60_000);

  it("does not take the form of a Convex project, and says so", async () => {
    const record = JSON.parse(await read(root, "praxis.architecture.json"));
    const copy = await copyOf({ "praxis.architecture.json": JSON.stringify({ ...record, features: [], adopted: { functions: { "convex/tools.ts": { add: "mutation" } } } }) });
    expect(loadVerifyProject(copy).record?.adopted).toBeUndefined();
    await expect(runSync({ cwd: copy })).rejects.toThrow(/this is what a Convex project has/);
  }, 60_000);

  it("says in the decision record what stayed, what looks unsafe and what was compared", async () => {
    const decision = await read(root, "docs/decisions/0002-adopt-praxis.md");
    expect(decision).toContain("- Looks unsafe, and was there before. Tables without row level security that clients have rights on: public.care_tips");
    expect(decision).toContain("read every table, column, constraint, index, policy, grant, function, trigger, bucket, publication and extension");
    expect(decision).toContain("up to `20250110183000_profiles_and_photos.sql` are accepted as they were");
    const written = await handOver(await copyOf(), { ...state, accepted: [{ route: "database", what: ["table public.notes"], reason: "It came from the main branch." }] });
    expect([...written].find(([file]) => file.endsWith("-adopt-praxis.md"))![1].contents.toString("utf8")).toContain("- `database`: `table public.notes`. It came from the main branch.");
  }, 60_000);

  it("gives the agent steps that never ask for a change of a rule or a migration", () => {
    const steps = [...moveSteps(state, referenceFolder(root)), ...handoverSteps(state)].map((step) => step.do).join("\n");
    expect(steps).toContain("Add no migration, edit none, and leave every policy, grant and database function as it is.");
    expect(steps).toContain("all 3 keep theirs, hyphens included");
    expect(steps).toContain("They stay as they are: change none of them now");
    expect(steps).not.toMatch(/enable row level security|set verify_jwt/i);
  });
});

describe("doctor --architecture on an adopted Supabase project", () => {
  it("gives what was there before as notes", async () => {
    const { findings } = await runArchitectureCheck(root);
    expect([...new Set(findings.map((finding) => finding.severity))]).toEqual(["info"]);
    // One line for all of them, however many there are: it is there after every change.
    expect(await found(root, "supabase-migration-header")).toEqual(["info supabase/migrations/20240301101500_plants.sql:1"]);
    expect(findings.find((finding) => finding.rule === "supabase-migration-header")!.message).toMatch(/^3 migrations up to 20250110183000_profiles_and_photos\.sql have no header/);
    expect(await found(root, "supabase-rls")).toEqual(["info supabase/migrations/20240415090000_waterings.sql:16"]);
    expect(await found(root, "supabase-verify-jwt")).toHaveLength(2);
    expect(findings.find((finding) => finding.rule === "supabase-migration-header")!.fix).toBe("Nothing: an applied migration never changes. New ones have the header.");
  });

  it("holds later migrations to the rules, also what they do to an old table", async () => {
    const copy = await copyOf({
      "supabase/migrations/20260101000000_open.sql": "create table public.notes (id int);\nalter table public.plants disable row level security;\nalter table public.care_tips rename to tips;\n",
    });
    expect(await found(copy, "supabase-migration-header")).toContain("warning supabase/migrations/20260101000000_open.sql:1");
    expect((await runArchitectureCheck(copy)).findings.filter((finding) => finding.rule === "supabase-rls").map((finding) => `${finding.severity} ${/public\.\w+/.exec(finding.message)![0]}`).sort()).toEqual(["error public.notes", "error public.plants", "error public.tips"]);
  });

  it("does not read a file the CLI would not apply", async () => {
    const copy = await copyOf({ "supabase/migrations/schema.sql": "create table public.sketch (id int);\n" });
    expect((await runArchitectureCheck(copy)).findings.filter((finding) => finding.severity !== "info")).toEqual([]);
  });

  it("holds a new function to the rules, and an old one whose verify_jwt changed", async () => {
    const config = await read(root, "supabase/config.toml");
    const copy = await copyOf({
      "supabase/config.toml": `${config.replace("verify_jwt = true", "verify_jwt = false")}\n[functions.late]\nverify_jwt = false\n`,
      "supabase/functions/late/index.ts": "Deno.serve(() => new Response());\n",
    });
    const findings = (await runArchitectureCheck(copy)).findings.filter((finding) => finding.rule === "supabase-verify-jwt");
    expect(findings.map((finding) => `${finding.severity} ${/Function (\S+)/.exec(finding.message)![1]}`).sort()).toEqual(["error late", "error plant-report", "info share-card", "info weather-hook"]);
    expect(findings.find((finding) => finding.message.includes("plant-report"))!.message).toContain("was called with a verified JWT only when the project was adopted");
  });

  it("gives errors as before to a record without the field", async () => {
    const record = JSON.parse(await read(root, "praxis.architecture.json"));
    delete record.adopted;
    record.features = [];
    const copy = await copyOf({ "praxis.architecture.json": JSON.stringify(record) });
    expect([...new Set(await found(copy, "supabase-rls"))]).toEqual(["error supabase/migrations/20240415090000_waterings.sql:16"]);
    expect((await found(copy, "supabase-migration-header")).every((line) => line.startsWith("warning"))).toBe(true);
    expect((await found(copy, "supabase-verify-jwt")).every((line) => line.startsWith("error"))).toBe(true);
    expect(await found(copy, "feature-not-in-record")).toHaveLength(3);
  });
});

describe("praxiflow verify on an adopted Supabase project", () => {
  it("leaves out Praxis's limiter, and issues of old database functions until they are written again", async () => {
    const project = loadVerifyProject(root);
    expect(project.record?.adopted).toEqual({ lastMigration: "20250110183000_profiles_and_photos.sql", functions: ["plant-report", "share-card", "weather-hook"] });
    expect(hasFoundation(project)).toBe(false);
    const issue = (name: string) => ({ file: null, line: null, rule: "supabase-db-lint/00000", message: `public.${name}: unused variable.`, fix: "" });
    expect(newLintFindings([issue("water_plant")], project)).toEqual([]);
    const later = loadVerifyProject(await copyOf({ "supabase/migrations/20260101000000_more.sql": "create or replace function public.water_plant(plant uuid) returns date language sql as 'select current_date';\ncreate table private.operational_policy (id int);\n" }));
    expect(newLintFindings([issue("water_plant"), issue("create_profile")], later)).toEqual([issue("water_plant")]);
    expect(hasFoundation(later)).toBe(true);
    const { adopted: _adopted, ...record } = project.record!;
    expect(newLintFindings([issue("water_plant")], { ...project, record })).toHaveLength(1);
    expect(hasFoundation({ ...project, record })).toBe(true);
  });

  it("gives every command of the CLI what config.toml reads from the environment", async () => {
    const config = `${await read(root, "supabase/config.toml")}\n[auth.hook.send_sms]\nenabled = true\nuri = "http://host.docker.internal:54321/functions/v1/weather-hook"\nsecrets = "env(SMS_HOOK_SECRET)"\n`;
    const project = loadVerifyProject(await copyOf({ "supabase/config.toml": config, "supabase/migrations/20250110183000_profiles_and_photos.sql": "select net.http_post('https://abcdefghijklmnopqrst.supabase.co/functions/v1/x', 'http://127.0.0.1:54321/y');\n" }));
    const context = { project, env: {} } as unknown as VerifyContext;
    const stack = await prepareWorkdir(context);
    try {
      for (const command of ["status", "stop"]) expect(supabaseCommand(context, stack, [command]).env!.SMS_HOOK_SECRET).toMatch(/^v1,whsec_/);
      const written = await read(stack.workdir, "supabase/config.toml");
      expect(written).toContain(`uri = "http://host.docker.internal:${stack.ports["api.port"]}/functions/v1/weather-hook"`);
      expect([stack.apiUrl, stack.dbPort]).not.toEqual(["http://127.0.0.1:54321", 54322]);
      expect(await read(stack.workdir, "supabase/migrations/20250110183000_profiles_and_photos.sql")).toBe("select net.http_post('https://abcdefghijklmnopqrst.supabase.invalid/functions/v1/x', 'http://kong:8000/y');\n");
    } finally {
      removeWorkdir(stack);
    }
  });

  it("names a file as the project does, where the temporary folder is a link", async () => {
    const project = loadVerifyProject(root);
    expect(fromWorkdir(path.join(realpathSync(root), "supabase/functions/share-card/page.ts"), project)).toBe("supabase/functions/share-card/page.ts");
    expect(fromWorkdir(path.join(root, "supabase/functions/share-card/page.ts"), project)).toBe("supabase/functions/share-card/page.ts");
  });

  it("gives the secret of an Auth hook the form the CLI asks for", () => {
    const env = configTomlEnv('[auth.hook.send_sms]\nsecrets = "env(SMS_HOOK_SECRET)"\n[auth.external.x]\nsecret = "env(OTHER)"\n');
    expect(env.SMS_HOOK_SECRET).toMatch(/^v1,whsec_[A-Za-z0-9+/]{40,}={0,2}$/);
    expect(env.OTHER).toBe("praxis-verify-other");
  });
});

describe("the generators on an adopted Supabase project", () => {
  const supabase = { generateTypes: async () => "export type Database = { public: { Tables: { plants: { } waterings: { } care_tips: { } profiles: { } weather_reports: { } seeds: { } } } }\n" };

  it("work on it, and leave its record right", async () => {
    expect(await anchorFindings(root)).toEqual([]);
    const copy = await copyOf();
    for (const auth of ["user", "webhook", "hook", "operator"]) await generateSupabaseFunction(`late_${auth}`, { cwd: copy, auth });
    await generateMigration("more", { cwd: copy });
    await generateSupabaseRpc("count_plants", { cwd: copy, role: "service_role", supabase });
    await generateResource("seeds", { cwd: copy, fields: "name:string", supabase } as never);
    const record = parseArchitectureRecord(JSON.parse(await read(copy, "praxis.architecture.json")));
    expect(record.features).toEqual(["late_hook", "late_operator", "late_user", "late_webhook", "plant-report", "share-card", "weather-hook"]);
    const doctor = await runDoctor({ cwd: copy, architecture: true });
    expect(doctor.findings.filter((finding) => finding.severity !== "info")).toEqual([]);
  }, 60_000);

  it("make the schema a table's trigger needs, and never write over a function of the project's", async () => {
    const sql = async (copy: string) => {
      const { summary } = await generateResource("seeds", { cwd: copy, fields: "name:string", supabase, now: new Date("2030-01-01T00:00:00Z") } as never);
      return read(copy, summary.migration!);
    };
    const first = await sql(await copyOf());
    expect(first).toContain("create schema if not exists private;");
    expect(first).toContain("create or replace function private.set_updated_at()");
    const own = await sql(await copyOf({ "supabase/migrations/20260101000000_own.sql": "create schema private;\ncreate function private.set_updated_at() returns trigger language plpgsql as $$ begin return old; end $$;\n" }));
    expect(own).not.toContain("create schema");
    expect(own).not.toContain("private.set_updated_at");
    expect(own).toContain("execute function private.praxis_set_updated_at();");
  });

  it("refuse a public function without the tables its limit is in, and say how to add them", async () => {
    await expect(generateSupabaseFunction("open_door", { cwd: root, auth: "public" })).rejects.toThrow(/Praxis's foundation migration[^]*Nothing was written/);
  });

  it("let a scheduled job call an old function by its name", async () => {
    const record = JSON.parse(await read(root, "praxis.architecture.json"));
    const copy = await copyOf({ "praxis.architecture.json": JSON.stringify({ ...record, capabilities: ["scheduled-jobs"], generators: [...record.generators, "job"] }) });
    const { summary } = await generateJob("rain", "rain", { cwd: copy, schedule: "0 3 * * *", function: "weather-hook" } as never);
    expect(await read(copy, summary.migration!)).toContain("weather-hook");
  });

  it("name what a shared file of the project's own lacks", async () => {
    expect([...sharedNames().keys()].sort()).toEqual(["auth.ts", "clients.ts", "config.ts", "http.ts", "observability.ts"]);
    const http = await read(root, "supabase/functions/_shared/http.ts");
    const copy = await copyOf({ "supabase/functions/_shared/http.ts": http.replace("export function parseJsonText", "function parseJsonText"), "supabase/config.toml": (await read(root, "supabase/config.toml")).replace("@praxis:functions", "") });
    expect(await anchorFindings(copy)).toMatchObject([
      { rule: "adopt/generators", file: "supabase/functions/_shared/http.ts", message: expect.stringContaining("imports parseJsonText from this file") },
      { rule: "adopt/generators", file: "supabase/config.toml", message: expect.stringContaining("@praxis:functions") },
    ]);
  });

  it("find out before the last stage that the frozen lockfile lacks what generated tests import", async () => {
    const lock = await read(root, "supabase/functions/deno.lock");
    const copy = await copyOf({ "supabase/functions/deno.lock": lock.replaceAll("jsr:@std/assert@1.0.19", "jsr:@std/other@1.0.19") });
    expect(await anchorFindings(copy)).toMatchObject([{ rule: "adopt/generators", file: "supabase/functions/deno.lock", message: expect.stringContaining("jsr:@std/assert@1.0.19"), fix: expect.stringContaining("deno install --config supabase/functions/deno.json --frozen=false") }]);
    const config = await read(root, "supabase/functions/deno.json");
    expect(await anchorFindings(await copyOf({ "supabase/functions/deno.json": config.replace('"@std/assert"', '"std/assert"') }))).toMatchObject([{ file: "supabase/functions/deno.json", message: expect.stringContaining("@std/assert") }]);
    expect(moveSteps(state, "/reference").map((step) => step.do).join("\n")).toMatch(/--entrypoint "supabase\/functions\/\*\*\/\*\.ts" jsr:@std\/assert@1\.0\.19/);
  });

  it("ask for no script that runs a file the project does without", async () => {
    const manifest = JSON.parse(await read(root, "package.json"));
    delete manifest.scripts.deploy;
    const config = JSON.parse(await read(root, "praxis.config.json"));
    const missing = async (exclude: string[]) => (await runDoctor({ cwd: await copyOf({ "package.json": `${JSON.stringify(manifest, null, 2)}\n`, "praxis.config.json": `${JSON.stringify({ ...config, exclude: [...config.exclude, ...exclude] }, null, 2)}\n` }) })).findings.filter((finding) => finding.code === "script-missing").map((finding) => finding.message);
    expect(await missing([])).toEqual([expect.stringContaining('"deploy"')]);
    expect(await missing(["scripts/deploy.sh"])).toEqual([]);
  });
});

describe("the check in the project's own CI", () => {
  it("installs the packages with the project's package manager", async () => {
    const job = async (packageManager: string) => verifyJob(await composeServed(validateConfig({ ...state.config, packageManager }), state));
    expect(await job("npm")).toContain("      - run: npm ci\n");
    expect(await job("pnpm")).toMatch(/- run: corepack enable\n {6}- run: pnpm install --frozen-lockfile\n/);
    expect(await job("bun")).toMatch(/- run: npm install --global bun@\d[\d.]*\n {6}- run: bun install --frozen-lockfile\n/);
  });
});

/** Edits of the logic planted in the moved code, and what the list must say. */
const PLANTED: ReadonlyArray<[string, string, string, string, RegExp]> = [
  ["a condition", "weather-hook/handler.ts", "report.rain < 0.2", "report.rain <= 0.2", /report\.rain <= 0\.2/],
  ["a check of the caller that is gone", "weather-hook/handler.ts", '  if (req.headers.get("x-weather-key") !== key) return json({ error: "wrong_key" }, 401);\n', "", /x-weather-key/],
  ["a filter of a query", "plant-report/handler.ts", '.eq(\n    "owner_id",\n    user.id,\n  )', "", /owner_id|eq/],
  ["the columns of a query", "plant-report/handler.ts", '"id, name, water_every_days, last_watered_on"', '"*"', /id, name, water_every_days, last_watered_on/],
  ["a calculation", "plant-report/due.ts", "return Math.ceil(", "return Math.floor(", /ceil/],
  ["a number", "plant-report/due.ts", "return -1", "return 0", /-1|0/],
  ["a message", "plant-report/handler.ts", '"sign_in_first"', '"please_sign_in"', /please_sign_in/],
  ["a status", "share-card/handler.ts", 'if (!plant) return html(cardPage(null, "#"), 404)', 'if (!plant) return html(cardPage(null, "#"), 410)', /410/],
  ["the client that skips the access rules", "plant-report/index.ts", "userClient(request, loadPlatformConfig(env))", "serviceClient(loadPlatformConfig(env))", /asks the database with the service role, past every access rule: .*serviceClient/],
  ["a table", "weather-hook/handler.ts", 'from("weather_reports")', 'from("reports")', /"reports"/],
];

describe("the functions beside the old ones", () => {
  let foundation: Tree;
  let faithful: LogicReport;
  const listed = (report: LogicReport) => report.functions.flatMap((item) => item.differences.map((difference) => `${item.name}: ${difference.kind} ${difference.before} -> ${difference.after}`));

  beforeAll(async () => {
    state = { ...state, startCommit: git(root, "rev-parse", "main").trim() };
    foundation = await composeServed(validateConfig(state.config), state);
    faithful = await movedLogic(root, state, foundation);
  }, 60_000);

  it("leave a short list after a faithful move: only the clients are made in another place", () => {
    expect(faithful).toMatchObject({ compared: 9, unread: [] });
    expect(faithful.functions.map((item) => item.name).sort()).toEqual(["/functions/v1/plant-report", "/functions/v1/share-card", "/functions/v1/weather-hook"]);
    for (const line of listed(faithful)) expect(line).toMatch(/persistSession|createClient/);
  });

  it("do not call the service role new where the function always had it through a file of another", async () => {
    // The old report asked with the service role in a file of the card, which it imported.
    const copy = await copyOf();
    git(copy, "switch", "-q", "main");
    const shared = 'import { createClient } from "@supabase/supabase-js";\nexport const everything = () => createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);\n';
    await write(copy, { "supabase/functions/share-card/all.ts": shared, "supabase/functions/plant-report/index.ts": `import { everything } from "../share-card/all.ts";\n${await read(copy, "supabase/functions/plant-report/index.ts")}\nexport const all = everything();\n` });
    commit(copy, "an old import");
    const startCommit = git(copy, "rev-parse", "HEAD").trim();
    const clients = async (index: string) => {
      git(copy, "switch", "-q", "--detach", startCommit);
      git(copy, "checkout", "-q", "adopt-praxis", "--", ".");
      await write(copy, { "supabase/functions/plant-report/index.ts": index });
      commit(copy, "moved");
      return (await movedLogic(copy, { startCommit }, foundation)).functions.map((item) => item.name).filter((name) => name.includes("asks the database") || name.includes("does not ask"));
    };
    const index = await read(root, "supabase/functions/plant-report/index.ts");
    expect(await clients(`${index}\nexport const all = serviceClient(loadPlatformConfig(denoEnv()));\n`)).toEqual([]);
    expect(await clients(index)).toEqual([expect.stringContaining("/functions/v1/plant-report does not ask the database any more with the service role")]);
  }, 60_000);

  it("say nothing of a variable's name that is read in another file of the same function now", async () => {
    expect(listed(faithful).filter((line) => /"(?:WEATHER_HOOK_KEY|CARD_BASE_URL|SUPABASE_\w+)"/.test(line))).toEqual([]);
    // Under another name, or not at all, it is one to read.
    const text = await read(root, "supabase/functions/weather-hook/index.ts");
    const renamed = await copyOf({ "supabase/functions/weather-hook/index.ts": text.replace("WEATHER_HOOK_KEY", "WEATHER_KEY") });
    expect(listed(await movedLogic(renamed, state, foundation)).join("\n")).toMatch(/WEATHER_HOOK_KEY/);
  }, 30_000);

  it.each(PLANTED)("name an edit of %s", async (_name, file, from, to, says) => {
    const text = await read(root, `supabase/functions/${file}`);
    expect(text).toContain(from);
    const copy = await copyOf({ [`supabase/functions/${file}`]: text.replace(from, to).replace("import { userClient }", to.includes("serviceClient") ? "import { serviceClient }" : "import { userClient }") });
    const known = listed(faithful);
    const extra = listed(await movedLogic(copy, state, foundation)).filter((line) => !known.includes(line));
    expect(extra.join("\n")).toMatch(says);
  }, 30_000);
});
