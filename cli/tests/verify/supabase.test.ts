import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { generateProject } from "../../src/generator/generate";
import { loadVerifyProject } from "../../src/verify/project";
import { runVerify } from "../../src/verify/runner";
import { defaultSteps } from "../../src/verify/steps";
import { generatedTypes } from "../../src/verify/steps/supabase";
import {
  dbLintFindings,
  denoFindings,
  functionEnv,
  parseStatus,
  pgTapFindings,
  portSettings,
  rewriteConfigToml,
  SUPABASE_MAX_PROJECT_ID_LENGTH,
  supabaseProjectId,
  verifyProjectId,
} from "../../src/verify/supabase";
import { capabilityFunctionEnv } from "../../src/verify/supabaseProbes";
import type { BackgroundRunner, HttpRequest } from "../../src/verify/types";
import { allTools, fakeHttp, fakeProject, fakeRunner, removeTemporaryRoots, temporaryRoots } from "./helpers";

afterEach(removeTemporaryRoots);

const supabaseConfig = { schemaVersion: 4, name: "notes", shape: "backend", packageManager: "npm", backend: { architecture: "serverless", platform: "supabase" } };

const TOML = `project_id = "notes"

[api]
port = 54321

[db]
port = 54322
shadow_port = 54320

[studio]
port = 54323

[edge_runtime]
inspector_port = 8083
`;

const STATUS = JSON.stringify({ API_URL: "http://127.0.0.1:1", ANON_KEY: "anon-key", SERVICE_ROLE_KEY: "service-key", DB_URL: "postgresql://x" });

function supabaseProject(extra: Record<string, string> = {}) {
  return fakeProject({
    config: supabaseConfig,
    installed: true,
    packageJson: { scripts: { lint: "deno lint && supabase db lint", test: "deno test && supabase test db" } },
    files: {
      "supabase/config.toml": TOML,
      "supabase/.env.example": "# comment\nALLOWED_ORIGINS=\nRATE_LIMIT_HASH_SECRET=\nORDERS_WEBHOOK_SECRET=\nPLAIN=value\n",
      "supabase/.env.development.local": "RATE_LIMIT_HASH_SECRET=the-persons-own-value\n",
      "supabase/functions/health/index.ts": "// health\n",
      "supabase/functions/_shared/config.ts": "// shared\n",
      "types/database.ts": "export type Json = string\n",
      ...extra,
    },
  });
}

/** A Data API and gateway that behave like a healthy local stack. */
function healthyApi(): HttpRequest & { calls: string[] } {
  let limiterCalls = 0;
  const calls: string[] = [];
  const request = (async (url: string, options: { headers?: Record<string, string>; json?: unknown }) => {
    calls.push(url);
    const anon = options.headers?.apikey === "anon-key";
    if (url.endsWith("/rpc/take_rate_limit")) {
      if (anon) return { status: 401, body: '{"code":"42501"}' };
      limiterCalls += 1;
      return { status: 200, body: JSON.stringify({ allowed: limiterCalls <= 2, remaining: Math.max(0, 2 - limiterCalls), retry_after: limiterCalls <= 2 ? 0 : 30 }) };
    }
    if (url.endsWith("/rpc/idempotency_replay")) {
      if (anon) return { status: 401, body: "{}" };
      const body = options.json as { p_fingerprint: string };
      const replays = calls.filter((item) => item.endsWith("/rpc/idempotency_replay")).length;
      if (replays === 1) return { status: 200, body: '{"outcome":"claimed"}' };
      if (replays === 2) return { status: 200, body: '{"outcome":"replay","status":201,"body":{"id":"first"}}' };
      return { status: 200, body: body.p_fingerprint ? '{"outcome":"conflict"}' : "{}" };
    }
    if (url.endsWith("/rpc/idempotency_record")) return { status: 200, body: "true" };
    if (url.includes("/functions/v1/")) return { status: 200, body: '{"status":"ok"}' };
    return { status: 404, body: "{}" };
  }) as HttpRequest & { calls: string[] };
  request.calls = calls;
  return request;
}

function fakeBackground(): BackgroundRunner & { started: string[]; stopped: number } {
  const background = ((spec) => {
    background.started.push(spec.display);
    return { stop: () => { background.stopped += 1; }, exited: () => false, output: () => "" };
  }) as BackgroundRunner & { started: string[]; stopped: number };
  background.started = [];
  background.stopped = 0;
  return background;
}

async function verify(root: string, options: { fast?: boolean; runner?: ReturnType<typeof fakeRunner>; request?: HttpRequest; background?: BackgroundRunner } = {}) {
  return runVerify({
    project: loadVerifyProject(root),
    praxisVersion: "2.0.0",
    fast: options.fast,
    steps: defaultSteps().filter((step) => step.id !== "static.doctor" && step.id !== "static.doctor-architecture"),
    run: options.runner ?? fakeRunner({ "supabase status": { output: STATUS } }),
    httpGet: fakeHttp(),
    request: options.request ?? healthyApi(),
    background: options.background ?? fakeBackground(),
    env: {},
    findExecutable: allTools,
    sleep: async () => undefined,
    signals: { on: vi.fn(), off: vi.fn(), exit: vi.fn() },
  });
}

describe("the copy of supabase/ verify runs", () => {
  it("gets its own project_id and a free port for every port setting", () => {
    expect(portSettings(TOML)).toBe(5);
    const rewritten = rewriteConfigToml(TOML, "praxis-verify-notes", [1001, 1002, 1003, 1004, 1005]);
    expect(rewritten).toMatchObject({ api: 1001, db: 1002 });
    expect(rewritten.text).toContain('project_id = "praxis-verify-notes"');
    expect(rewritten.text).toContain("shadow_port = 1003");
    expect(rewritten.text).toContain("inspector_port = 1005");
    expect(rewritten.text).not.toMatch(/5432\d/);
  });

  it("names the project after the folder, with the runtime label when one is set", () => {
    expect(verifyProjectId("My Notes!")).toBe("praxis-verify-my-notes");
  });

  it("keeps the project id within the Supabase CLI's 40 characters, so container names match", () => {
    expect(SUPABASE_MAX_PROJECT_ID_LENGTH).toBe(40);
    // 27 characters: "praxis-verify-" plus this is longer than 40.
    const long = verifyProjectId("acme-customer-support-portal");
    expect(long.length).toBeLessThanOrEqual(40);
    expect(long).toMatch(/^praxis-verify-acme-customer-sup[a-z0-9-]*-[0-9a-f]{6}$/);
    expect(long).not.toMatch(/[-_]$/);
    expect(verifyProjectId("acme-customer-support-portal")).toBe(long);
    // The runtime harness's label, which made the id 41 characters before.
    const labelled = verifyProjectId("rv-supabase-sb-capabilities");
    expect(labelled.length).toBeLessThanOrEqual(40);
    // Two long names with the same start get different stacks.
    expect(verifyProjectId("rv-supabase-sb-capabilities-clerk")).not.toBe(labelled);
    // A cut that lands on "-" never leaves it at the end.
    for (let size = 20; size < 60; size += 1) {
      const id = supabaseProjectId("praxis-gen", `${"a-".repeat(size)}b`);
      expect(id.length).toBeLessThanOrEqual(40);
      expect(id).not.toMatch(/[-_]$/);
      expect(id).not.toMatch(/--/);
    }
    expect(supabaseProjectId("praxis-gen", "notes")).toBe("praxis-gen-notes");
  });

  it("points email-tasks at the Mailpit container of the cut project id", () => {
    const projectId = verifyProjectId("acme-customer-support-portal");
    expect(capabilityFunctionEnv(["email-tasks"], projectId).MAILPIT_URL).toBe(`http://supabase_inbucket_${projectId}:8025`);
    expect(`supabase_inbucket_${projectId}`.length).toBeLessThanOrEqual(63);
  });

  it("serves functions with .env.example's names, throwaway secrets and never the person's own files", () => {
    const env = functionEnv(loadVerifyProject(supabaseProject()));
    expect(Object.keys(env)).toEqual(["ALLOWED_ORIGINS", "RATE_LIMIT_HASH_SECRET", "ORDERS_WEBHOOK_SECRET", "PLAIN"]);
    expect(env.ALLOWED_ORIGINS).toBe("");
    expect(env.PLAIN).toBe("value");
    expect(env.RATE_LIMIT_HASH_SECRET).toMatch(/^[0-9a-f]{48}$/);
    expect(env.RATE_LIMIT_HASH_SECRET).not.toBe("the-persons-own-value");
    expect(env.ORDERS_WEBHOOK_SECRET).not.toBe(env.RATE_LIMIT_HASH_SECRET);
  });

  it("reads the keys from supabase status -o json", () => {
    expect(parseStatus(`Starting...\n${STATUS}\n`)).toMatchObject({ anonKey: "anon-key", serviceRoleKey: "service-key" });
    expect(parseStatus("not json")).toBeUndefined();
  });
});

describe("findings from the Supabase tools", () => {
  const project = () => loadVerifyProject(supabaseProject());

  it("names the failed pgTAP assertion and its suite, in the project's path", () => {
    const output = [
      "/tmp/praxis-verify-supabase-x/supabase/tests/01_notes_test.sql .. 1/9",
      '# Failed test 4: "a stranger cannot read the owner\'s notes"',
      "#          have: 1",
      "#          want: 0",
      "psql:/tmp/praxis-verify-supabase-x/supabase/tests/02_x_test.sql:7: ERROR:  relation \"public.x\" does not exist",
    ].join("\n");
    const findings = pgTapFindings(output, project(), "/tmp/praxis-verify-supabase-x");
    expect(findings.map((finding) => [finding.file, finding.line, finding.rule])).toEqual([
      ["supabase/tests/01_notes_test.sql", null, "pgtap/failed"],
      ["supabase/tests/02_x_test.sql", 7, "pgtap/error"],
    ]);
    expect(findings[0].message).toContain("a stranger cannot read");
  });

  it("turns db lint's JSON into findings", () => {
    const output = JSON.stringify({ results: [{ function: "public.f", issues: [{ level: "warning", message: "unused variable \"x\"", sqlState: "00000" }] }] });
    expect(dbLintFindings(`Linting schema: public\n${output}`)).toEqual([expect.objectContaining({ rule: "supabase-db-lint/00000", message: 'public.f: unused variable "x".' })]);
    expect(dbLintFindings('{"results":[]}')).toEqual([]);
  });

  it("locates deno lint, check, fmt and test failures", () => {
    const one = project();
    const root = one.root;
    const lint = denoFindings(`error[no-unused-vars]: \`x\` is never used\n --> ${root}/supabase/functions/health/index.ts:3:7\n`, one, "lint", "deno lint");
    expect(lint).toEqual([expect.objectContaining({ file: "supabase/functions/health/index.ts", line: 3, rule: "deno-lint/no-unused-vars" })]);
    const check = denoFindings(`TS2322 [ERROR]: Type 'string' is not assignable to type 'number'.\n    at file://${root}/supabase/functions/health/handler.ts:9:5\n`, one, "check", "deno check");
    expect(check).toEqual([expect.objectContaining({ file: "supabase/functions/health/handler.ts", line: 9, rule: "deno-check/TS2322" })]);
    const fmt = denoFindings(`from ${root}/supabase/functions/health/index.ts:\n  1 | -a\n`, one, "fmt", "deno fmt --check");
    expect(fmt).toEqual([expect.objectContaining({ file: "supabase/functions/health/index.ts", rule: "deno/fmt" })]);
    const test = denoFindings(`only GET is accepted => ./supabase/functions/health/handler_test.ts:12:6\n`, one, "test", "deno test");
    expect(test).toEqual([expect.objectContaining({ file: "supabase/functions/health/handler_test.ts", line: 12, rule: "deno-test/failed" })]);
  });

  it("keeps only the TypeScript of supabase gen types", () => {
    expect(generatedTypes("Connecting to db\nexport type Json = string\nexport const Constants = {\n} as const\nA new version of Supabase CLI is available\n"))
      .toBe("export type Json = string\nexport const Constants = {\n} as const\n");
  });
});

describe("praxiflow verify on Supabase", () => {
  it("runs Deno, the local stack, pgTAP, db lint, the types check, the functions and the probes, then stops the stack", async () => {
    const runner = fakeRunner({
      "supabase status": { output: STATUS },
      "supabase gen types": { output: "export type Json = string\n" },
    });
    const background = fakeBackground();
    const request = healthyApi();
    const run = await verify(supabaseProject(), { runner, background, request });
    expect(run.report.steps.map((step) => [step.id, step.ok])).toEqual([
      ["static.dependencies", true],
      ["static.record", true],
      ["static.format", true],
      ["static.lint", true],
      ["static.typecheck", true],
      ["tests.unit", true],
      ["tests.supabase-start", true],
      ["tests.database", true],
      ["tests.database-lint", true],
      ["tests.types", true],
      ["tests.supabase-stop", true],
      ["runtime.functions", true],
      ["runtime.rate-limit", true],
      ["runtime.idempotency", true],
      ["runtime.probes", true],
      ["runtime.supabase-stop", true],
    ]);
    const commands = runner.calls.map((call) => call.display);
    expect(commands).toEqual([
      "deno fmt --check --config supabase/functions/deno.json",
      "deno lint --config supabase/functions/deno.json",
      "deno check --config supabase/functions/deno.json supabase/functions",
      "deno test -A --config supabase/functions/deno.json",
      "supabase start -x studio,imgproxy,logflare,vector,supavisor,edge-runtime,mailpit",
      "supabase status -o json",
      "supabase test db",
      "supabase db lint --schema public,private --level warning --fail-on warning --output-format json",
      "supabase gen types --lang typescript --schema public",
      "supabase stop --no-backup",
    ]);
    // Every Supabase command runs against verify's copy, never the project's own supabase/ folder.
    const workdirs = runner.calls.filter((call) => call.display.startsWith("supabase ")).map((call) => call.args.at(-1));
    expect(new Set(workdirs).size).toBe(1);
    expect(workdirs[0]).not.toBe(path.join(run.project.root));
    expect(existsSync(workdirs[0]!)).toBe(false);
    expect(background.started).toEqual([expect.stringMatching(/^supabase functions serve --env-file .*functions\.env$/)]);
    expect(background.stopped).toBe(1);
    expect(request.calls.some((url) => url.endsWith("/functions/v1/health"))).toBe(true);
    // The project's own config.toml is untouched.
    expect(readFileSync(path.join(run.project.root, "supabase/config.toml"), "utf8")).toBe(TOML);
  });

  it("with --fast, stops the stack at the end of the tests phase", async () => {
    const runner = fakeRunner({ "supabase status": { output: STATUS }, "supabase gen types": { output: "export type Json = string\n" } });
    const run = await verify(supabaseProject(), { fast: true, runner });
    expect(run.report.steps.map((step) => step.id).filter((id) => id.startsWith("runtime."))).toEqual([]);
    expect(runner.calls.at(-1)?.display).toBe("supabase stop --no-backup");
  });

  it("starts the stack once more when a container was not healthy in time, and says that the computer may be busy", async () => {
    const slow = { code: 1, output: "supabase_storage_notes container is not ready: unhealthy\n" };
    const others = { "supabase status": { output: STATUS }, "supabase gen types": { output: "export type Json = string\n" } };
    const starts = (runner: ReturnType<typeof fakeRunner>) => runner.calls.map((call) => call.display).filter((display) => /^supabase (?:start|stop)/.test(display)).map((display) => display.split(" ")[1]);
    const always = fakeRunner({ "supabase start": slow, ...others });
    const failed = await verify(supabaseProject(), { fast: true, runner: always });
    const [finding] = failed.report.steps.find((step) => step.id === "tests.stack" || step.findings.some((item) => item.rule === "supabase/start-failed"))!.findings;
    expect(finding).toMatchObject({ rule: "supabase/start-failed", fix: expect.stringContaining("the computer is busy") });
    expect(starts(always).slice(0, 3)).toEqual(["start", "stop", "start"]);
    const once = { ...slow };
    const runner = fakeRunner({ "supabase start": once, ...others });
    const passing = Object.assign(async (...args: Parameters<typeof runner>) => {
      const result = await runner(...args);
      if (args[0].display.startsWith("supabase start")) Object.assign(once, { code: 0, output: "" });
      return result;
    }, { calls: runner.calls }) as typeof runner;
    expect((await verify(supabaseProject(), { fast: true, runner: passing })).report.steps.every((step) => step.ok)).toBe(true);
    expect(starts(runner)).toEqual(["start", "stop", "start", "stop"]);
    // A migration that does not apply is no reason to try again.
    const wrong = fakeRunner({ "supabase start": { code: 1, output: "ERROR: relation \"x\" does not exist (SQLSTATE 42P01)\n" }, ...others });
    await verify(supabaseProject(), { fast: true, runner: wrong });
    expect(starts(wrong)).toEqual(["start", "stop"]);
  });

  it("stops the stack when a test fails, and names the stale types file", async () => {
    const runner = fakeRunner({ "supabase status": { output: STATUS }, "supabase gen types": { output: "export type Json = number\n" } });
    const run = await verify(supabaseProject(), { runner });
    const types = run.report.steps.find((step) => step.id === "tests.types")!;
    expect(types.ok).toBe(false);
    expect(types.findings[0]).toMatchObject({ file: "types/database.ts", line: 1, rule: "supabase/types-stale" });
    expect(run.skippedPhases).toEqual([{ phase: "runtime", reason: "earlier steps failed" }]);
    expect(runner.calls.at(-1)?.display).toBe("supabase stop --no-backup");
  });

  it("fails a function that answers 500, and a limiter the anon key can call", async () => {
    const base = healthyApi();
    const request = (async (url: string, options: Parameters<HttpRequest>[1]) => {
      if (url.includes("/functions/v1/")) return { status: 500, body: '{"error":{"code":"misconfigured"}}' };
      if (url.endsWith("/rpc/take_rate_limit") && options.headers?.apikey === "anon-key") return { status: 200, body: '{"allowed":true}' };
      return base(url, options);
    }) as HttpRequest;
    const runner = fakeRunner({ "supabase status": { output: STATUS }, "supabase gen types": { output: "export type Json = string\n" } });
    const run = await verify(supabaseProject(), { runner, request });
    const functions = run.report.steps.find((step) => step.id === "runtime.functions")!;
    expect(functions.findings[0]).toMatchObject({ file: "supabase/functions/health/index.ts", rule: "supabase/function-unhealthy" });
    const limiter = run.report.steps.find((step) => step.id === "runtime.rate-limit")!;
    expect(limiter.ok).toBe(false);
    expect(limiter.findings[0].message).toContain("anon key could call take_rate_limit");
    expect(run.report.steps.at(-1)).toMatchObject({ id: "runtime.supabase-stop", ok: true });
  });
});

describe("verify fails a deliberately unsafe Supabase change with the rule, file, line and fix", () => {
  it("a table without RLS, a verify_jwt = false function without a verifier, the service-role key in frontend code", async () => {
    const parent = mkdtempSync(path.join(os.tmpdir(), "praxis-verify-unsafe-"));
    temporaryRoots.push(parent);
    const root = await generateProject(
      {
        schemaVersion: 4, name: "unsafe", shape: "fullstack", packageManager: "npm", installDependencies: false, initializeGit: false,
        backend: { architecture: "serverless", platform: "supabase", auth: { provider: "platform" } },
        frontend: { framework: "vite", language: "typescript" },
      } as never,
      { cwd: parent, praxisVersion: "2.0.0" },
    );
    writeFileSync(path.join(root, "supabase/migrations/20261222000000_leaky.sql"), "-- What: x\n-- Why: x\n-- Reversible: x\ncreate table public.leaky (id uuid primary key);\n");
    mkdirSync(path.join(root, "supabase/functions/open_door"), { recursive: true });
    writeFileSync(path.join(root, "supabase/functions/open_door/index.ts"), "Deno.serve(() => new Response(\"ok\"));\n");
    writeFileSync(path.join(root, "supabase/functions/open_door/handler_test.ts"), "Deno.test(\"x\", () => {});\n");
    const config = path.join(root, "supabase/config.toml");
    writeFileSync(config, `${readFileSync(config, "utf8")}\n[functions.open_door]\nverify_jwt = false\n`);
    writeFileSync(path.join(root, "frontend/src/admin.ts"), "export const key = import.meta.env.VITE_SUPABASE_SERVICE_ROLE_KEY;\n");
    const run = await runVerify({
      project: loadVerifyProject(root),
      praxisVersion: "2.0.0",
      steps: defaultSteps().filter((step) => step.id === "static.doctor-architecture"),
      run: fakeRunner(),
      httpGet: fakeHttp(),
      request: healthyApi(),
      background: fakeBackground(),
      env: {},
      findExecutable: allTools,
      sleep: async () => undefined,
      signals: { on: vi.fn(), off: vi.fn(), exit: vi.fn() },
    });
    const step = run.report.steps[0];
    expect(step).toMatchObject({ id: "static.doctor-architecture", ok: false });
    const byRule = (rule: string) => step.findings.find((finding) => finding.rule === rule);
    expect(byRule("architecture/supabase-rls")).toMatchObject({ file: "supabase/migrations/20261222000000_leaky.sql", line: 4, fix: expect.stringContaining("enable row level security") });
    expect(byRule("architecture/supabase-verify-jwt")).toMatchObject({ file: "supabase/config.toml", line: expect.any(Number), fix: expect.stringContaining("verifyWebhookSecret") });
    expect(byRule("architecture/supabase-service-role-in-frontend")).toMatchObject({ file: "frontend/src/admin.ts", line: 1, fix: expect.stringContaining("Edge Function") });
    expect(byRule("architecture/supabase-types-stale")).toMatchObject({ file: "types/database.ts", fix: expect.stringContaining("npm run types") });
  });
});
