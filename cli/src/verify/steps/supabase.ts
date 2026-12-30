import { spawnSync } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { capFindings, tail } from "../parse";
import { fileExecutor, probeFindings, runCapabilitySpecs } from "../probes";
import { httpExecutor, ProbeUnsupportedError, type ProbeExecutors } from "../capabilitySpecs";
import { realtimeInsert, supabaseCommand as capabilityCommand } from "../supabaseProbes";
import {
  dbLintFindings,
  DENO_CONFIG,
  denoCommand,
  denoFindings,
  EXCLUDED_SERVICES,
  functionNames,
  hasFoundation,
  newLintFindings,
  parseStatus,
  pgTapFindings,
  prepareWorkdir,
  SLOW_START_FIX,
  startedSlowly,
  removeWorkdir,
  supabaseCommand,
  SupabaseStack,
} from "../supabase";
import { tool } from "../tools";
import type { BackgroundProcess, CommandResult, CommandSpec, Finding, StepOutcome, VerifyContext, VerifyStep } from "../types";
import { failedCommand, projectFinding } from "./common";

/**
 * `praxiflow verify` on Supabase (patterns 1.10):
 *
 *   static   deno fmt --check, deno lint, deno check (the Edge Functions);
 *            doctor and doctor --architecture run as on every stack
 *   tests    deno test, then the local stack on free ports (supabase start),
 *            supabase test db (pgTAP), supabase db lint, generated types current
 *   runtime  supabase functions serve, each function answers, the rate-limit
 *            and idempotency probes through the Data API, the capability
 *            specs, then the stack is stopped and removed
 *
 * The stack starts once, in the tests phase, and stays up for the runtime
 * phase; it is stopped at the end of the tests phase when the runtime phase
 * will not run (--fast, or a step failed).
 */

export const isSupabase = (context: VerifyContext): boolean =>
  context.project.backend?.architecture === "serverless" && context.project.backend.platform === "supabase";

/** The same step on every stack but Supabase, whose own step has the same id. */
export function exceptSupabase(step: VerifyStep): VerifyStep {
  return { ...step, applies: (context) => !isSupabase(context) && (step.applies?.(context) ?? true) };
}

const STACK_STATE = "supabase.stack";
const SERVE_STATE = "supabase.serve";
const START_STEP = "tests.supabase-start";
const FUNCTIONS_STEP = "runtime.functions";
const START_TIMEOUT_MS = 20 * 60 * 1000;
const COMMAND_TIMEOUT_MS = 10 * 60 * 1000;

const ok = (): StepOutcome => ({ ok: true, findings: [] });
const succeeded = (result: CommandResult) => result.code === 0 && !result.error && !result.timedOut;
const stackOf = (context: VerifyContext) => context.state.get(STACK_STATE) as SupabaseStack | undefined;

const supabaseTool = (purpose: string, skipWith?: "--fast") => tool("supabase", purpose, skipWith);

/** A deno check of the Edge Functions, with Deno's diagnostics as findings. */
function denoStep(id: string, title: string, args: string[], kind: "fmt" | "lint" | "check" | "test", phase: "static" | "tests"): VerifyStep {
  return {
    id,
    phase,
    title,
    applies: isSupabase,
    requires: () => [tool("deno", "to check the Edge Functions (format, lint, type check and tests)")],
    async run(context) {
      const spec = denoCommand(context, args);
      const result = await context.run(spec, { timeoutMs: COMMAND_TIMEOUT_MS });
      if (succeeded(result)) return ok();
      const findings = denoFindings(result.output, context.project, kind, spec.display);
      if (findings.length > 0) return { ok: false, findings: capFindings(findings) };
      return failedCommand(context, { spec, requires: [], source: "default", needsDependencies: false }, result, {
        rule: `deno/${kind}-failed`,
        fixAt: (location) => `Fix ${location}, then run: ${spec.display}`,
      });
    },
  };
}

export const supabaseFormatStep = denoStep("static.format", "format", ["fmt", "--check", "--config", DENO_CONFIG], "fmt", "static");
export const supabaseLintStep = denoStep("static.lint", "lint", ["lint", "--config", DENO_CONFIG], "lint", "static");
export const supabaseTypecheckStep = denoStep("static.typecheck", "type check", ["check", "--config", DENO_CONFIG, "supabase/functions"], "check", "static");
export const supabaseUnitTestsStep = denoStep("tests.unit", "Edge Function tests", ["test", "-A", "--config", DENO_CONFIG], "test", "tests");

/** The services `supabase start` leaves out: Mailpit too, unless the project sends email. */
export function excludedServices(context: VerifyContext): string[] {
  const capabilities = context.project.record?.capabilities ?? [];
  return [...EXCLUDED_SERVICES, ...(capabilities.includes("email-tasks") ? [] : ["mailpit"])];
}

function stopCommand(context: VerifyContext, stack: SupabaseStack): CommandSpec {
  return supabaseCommand(context, stack, ["stop", "--no-backup"]);
}

/** Starts the copy of supabase/ on free ports and reads its keys. */
export const supabaseStartStep: VerifyStep = {
  id: START_STEP,
  phase: "tests",
  title: "start the local Supabase stack",
  applies: isSupabase,
  requires: () => [
    supabaseTool("to start the local Supabase stack (supabase start)"),
    tool("docker", "to run the local Supabase stack (supabase start)"),
  ],
  async run(context) {
    const stack = await prepareWorkdir(context);
    context.state.set(STACK_STATE, stack);
    stack.release = context.onInterrupt(() => {
      const stop = stopCommand(context, stack);
      spawnSync(stop.command, stop.args, { cwd: stop.cwd, stdio: "ignore", timeout: 120_000 });
      removeWorkdir(stack);
    });
    const start = supabaseCommand(context, stack, ["start", "-x", excludedServices(context).join(",")]);
    let result = await context.run(start, { timeoutMs: START_TIMEOUT_MS });
    if (!succeeded(result) && startedSlowly(result.output)) {
      await context.run(stopCommand(context, stack), { timeoutMs: COMMAND_TIMEOUT_MS });
      result = await context.run(start, { timeoutMs: START_TIMEOUT_MS });
      if (!succeeded(result) && startedSlowly(result.output)) {
        return { ok: false, findings: [projectFinding("supabase/start-failed", `"supabase start" failed twice.\n${tail(result.output, 15)}`, SLOW_START_FIX)] };
      }
    }
    if (!succeeded(result)) {
      return failedCommand(context, { spec: start, requires: [], source: "default", needsDependencies: false }, result, {
        rule: "supabase/start-failed",
        fixAt: (location) => `Fix ${location} (a migration that does not apply stops the stack), then run: supabase start`,
      });
    }
    const status = await context.run(supabaseCommand(context, stack, ["status", "-o", "json"]), { timeoutMs: 120_000 });
    const keys = parseStatus(status.output);
    if (!keys) {
      return {
        ok: false,
        findings: [projectFinding(
          "supabase/status",
          `"supabase status -o json" did not report the stack's keys.${tail(status.output, 10) ? `\n${tail(status.output, 10)}` : ""}`,
          "Run supabase status in the project to see what the CLI reports, then run praxiflow verify again.",
        )],
      };
    }
    stack.keys = keys;
    return ok();
  },
};

export const supabaseDatabaseTestsStep: VerifyStep = {
  id: "tests.database",
  phase: "tests",
  title: "database tests (pgTAP)",
  applies: isSupabase,
  needs: [START_STEP],
  async run(context) {
    const stack = stackOf(context)!;
    const spec = supabaseCommand(context, stack, ["test", "db"]);
    const result = await context.run(spec, { timeoutMs: COMMAND_TIMEOUT_MS });
    if (succeeded(result) && !/\bResult: FAIL\b/.test(result.output)) return ok();
    const findings = pgTapFindings(result.output, context.project, stack.workdir);
    if (findings.length > 0) return { ok: false, findings: capFindings(findings) };
    return failedCommand(context, { spec, requires: [], source: "default", needsDependencies: false }, result, {
      rule: "pgtap/failed",
      fixAt: (location) => `Fix ${location}, then run: supabase test db`,
    });
  },
};

export const supabaseDatabaseLintStep: VerifyStep = {
  id: "tests.database-lint",
  phase: "tests",
  title: "database lint",
  applies: isSupabase,
  needs: [START_STEP],
  async run(context) {
    const stack = stackOf(context)!;
    const spec = supabaseCommand(context, stack, ["db", "lint", "--schema", "public,private", "--level", "warning", "--fail-on", "warning", "--output-format", "json"]);
    const result = await context.run(spec, { timeoutMs: COMMAND_TIMEOUT_MS });
    const issues = dbLintFindings(result.output);
    const findings = newLintFindings(issues, context.project);
    // --fail-on fails the command for the issues that were left out too.
    if (findings.length === 0 && (succeeded(result) || issues.length > 0)) return ok();
    if (findings.length > 0) return { ok: false, findings: capFindings(findings) };
    return failedCommand(context, { spec, requires: [], source: "default", needsDependencies: false }, result, {
      rule: "supabase-db-lint/failed",
      fixAt: (location) => `Fix ${location} in a new migration, then run: supabase db lint --schema public,private`,
    });
  },
};

/** types/database.ts matches what `supabase gen types` writes for the migrated database. */
export const supabaseTypesStep: VerifyStep = {
  id: "tests.types",
  phase: "tests",
  title: "generated types current",
  applies: isSupabase,
  needs: [START_STEP],
  async run(context) {
    const stack = stackOf(context)!;
    const file = typesFile(context);
    const spec = supabaseCommand(context, stack, ["gen", "types", "--lang", "typescript", "--schema", "public"]);
    const result = await context.run(spec, { timeoutMs: COMMAND_TIMEOUT_MS });
    if (!succeeded(result)) {
      return failedCommand(context, { spec, requires: [], source: "default", needsDependencies: false }, result, {
        rule: "supabase/types-failed",
        fixAt: (location) => `Fix ${location}, then run: supabase gen types --lang typescript --schema public`,
      });
    }
    let committed: string;
    try {
      committed = readFileSync(path.join(context.project.root, file), "utf8");
    } catch {
      committed = "";
    }
    if (normaliseTypes(committed) === normaliseTypes(generatedTypes(result.output))) return ok();
    return {
      ok: false,
      findings: [{
        file,
        line: firstDifference(committed, generatedTypes(result.output)),
        rule: "supabase/types-stale",
        message: `${file} does not match the migrated database (supabase gen types).`,
        fix: `Regenerate it with the local stack running: ${context.project.packageManager} run types (supabase gen types --lang typescript --schema public > ${file}), and commit it.`,
      }],
    };
  },
};

function typesFile(context: VerifyContext): string {
  const record = context.project.record as { contracts?: { types?: string } } | undefined;
  return record?.contracts?.types ?? "types/database.ts";
}

/** The TypeScript the CLI printed: from its first `export` on, without trailing CLI notices. */
export function generatedTypes(output: string): string {
  const start = output.search(/^export (?:type|const|interface)\b/m);
  if (start < 0) return output;
  const text = output.slice(start);
  // A newer-version notice can follow the types; the types end with the last `} as const` or `}`.
  const end = text.lastIndexOf("} as const");
  return end >= 0 ? `${text.slice(0, end + "} as const".length)}\n` : text;
}

function normaliseTypes(text: string): string {
  return text.replace(/\r\n/g, "\n").trim();
}

function firstDifference(a: string, b: string): number | null {
  const left = a.split(/\r?\n/);
  const right = b.split(/\r?\n/);
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    if ((left[index] ?? "").trimEnd() !== (right[index] ?? "").trimEnd()) return index + 1;
  }
  return null;
}

/**
 * The last step of the tests phase: stops the stack unless the runtime phase
 * will use it, which it does only without --fast and when every step so far
 * passed (the runner skips the runtime phase otherwise).
 */
export const supabaseTestsStopStep: VerifyStep = {
  id: "tests.supabase-stop",
  phase: "tests",
  title: "release the local stack",
  applies: isSupabase,
  always: true,
  async run(context) {
    const runtimeWillRun = context.fast !== true && [...context.results.values()].every((result) => result.ok);
    if (runtimeWillRun && stackOf(context)) return ok();
    return stopStack(context);
  },
};

/** Runtime: serves the Edge Functions on the stack the tests phase started, and calls each one. */
export const supabaseFunctionsStep: VerifyStep = {
  id: FUNCTIONS_STEP,
  phase: "runtime",
  title: "serve the Edge Functions",
  applies: isSupabase,
  needs: [START_STEP],
  async run(context) {
    const stack = stackOf(context);
    if (!stack?.keys) return { ok: false, findings: [projectFinding("supabase/not-started", "The local stack is not running.", "Run praxiflow verify again without --fast.")] };
    const serve = supabaseCommand(context, stack, ["functions", "serve", "--env-file", stack.envFile]);
    const started = context.background(serve);
    context.state.set(SERVE_STATE, started);
    const names = functionNames(context.project);
    if (names.length === 0) return ok();
    const headers = { apikey: stack.keys.anonKey, authorization: `Bearer ${stack.keys.anonKey}` };
    const findings: Finding[] = [];
    // The edge runtime boots a worker per function on its first request.
    for (const name of names) {
      const url = `${stack.apiUrl}/functions/v1/${name}`;
      let response = await context.request(url, { method: "GET", headers, timeoutMs: 30_000 });
      for (let attempt = 1; attempt < 60 && (response.status === 0 || response.status === 502 || response.status === 503); attempt += 1) {
        if (started.exited()) break;
        await context.sleep(1000);
        response = await context.request(url, { method: "GET", headers, timeoutMs: 30_000 });
      }
      // What an old function answers without the values it needs is its own; that it starts is what counts.
      const starts = context.project.record?.adopted?.functions.includes(name) && response.status !== 0 && !/"code"\s*:\s*"[A-Z_]*(?:BOOT|WORKER)[A-Z_]*"/.test(response.body);
      if (!starts && (response.status === 0 || response.status >= 500)) {
        findings.push({
          file: `supabase/functions/${name}/index.ts`,
          line: null,
          rule: "supabase/function-unhealthy",
          message: response.status === 0
            ? `GET /functions/v1/${name} could not connect: ${response.body}${started.exited() ? `\n${tail(started.output(), 15)}` : ""}`
            : `GET /functions/v1/${name} answered ${response.status}: ${response.body.slice(0, 300)}`,
          fix: `Serve it locally and read its log: supabase functions serve ${name} --env-file supabase/.env.development.local. A 500 "misconfigured" names the missing variable in the log; list it in supabase/.env.example.`,
        });
      }
    }
    return { ok: findings.length === 0, findings };
  },
};

function rpcHeaders(key: string): Record<string, string> {
  return { apikey: key, authorization: `Bearer ${key}` };
}

const sha256 = (text: string) => createHash("sha256").update(text).digest("hex");

/** take_rate_limit through the Data API: exactly `limit` calls per window, then a refusal; clients cannot call it. */
export const supabaseRateLimitStep: VerifyStep = {
  id: "runtime.rate-limit",
  phase: "runtime",
  title: "rate limiter",
  applies: (context) => isSupabase(context) && hasFoundation(context.project),
  needs: [START_STEP],
  async run(context) {
    const stack = stackOf(context)!;
    const keys = stack.keys!;
    const url = `${stack.apiUrl}/rest/v1/rpc/take_rate_limit`;
    const body = { p_policy_key: "praxis-verify", p_subject_hash: sha256(randomBytes(16).toString("hex")), p_window_seconds: 60, p_limit: 2 };
    const call = () => context.request(url, { method: "POST", headers: rpcHeaders(keys.serviceRoleKey), json: body, timeoutMs: 15_000 });
    const results = [await call(), await call(), await call()];
    const parsed = results.map((response) => parseJson(response.body) as { allowed?: boolean; retry_after?: number } | undefined);
    const findings: Finding[] = [];
    const expected = [true, true, false];
    for (const [index, response] of results.entries()) {
      if (response.status !== 200 || parsed[index]?.allowed !== expected[index]) {
        findings.push(rateFinding(`Call ${index + 1} of take_rate_limit (limit 2) answered ${response.status} ${response.body.slice(0, 200)}; expected allowed ${expected[index]}.`));
        break;
      }
    }
    if (findings.length === 0 && !((parsed[2]?.retry_after ?? 0) >= 1)) findings.push(rateFinding("A refused call carries no retry_after."));
    const anon = await context.request(url, { method: "POST", headers: rpcHeaders(keys.anonKey), json: body, timeoutMs: 15_000 });
    if (![401, 403, 404].includes(anon.status)) {
      findings.push(rateFinding(`The anon key could call take_rate_limit (status ${anon.status}); only service_role may.`));
    }
    return { ok: findings.length === 0, findings };
  },
};

function rateFinding(message: string): Finding {
  return {
    file: "supabase/migrations",
    line: null,
    rule: "supabase/rate-limit",
    message,
    fix: "Restore public.take_rate_limit as the foundation migration defines it (a new migration), with execute granted to service_role only; supabase/tests/00_foundation_test.sql checks the same.",
  };
}

/** idempotency_replay / idempotency_record through the Data API: a replay returns the first response. */
export const supabaseIdempotencyStep: VerifyStep = {
  id: "runtime.idempotency",
  phase: "runtime",
  title: "idempotency store",
  applies: (context) => isSupabase(context) && hasFoundation(context.project),
  needs: [START_STEP],
  async run(context) {
    const stack = stackOf(context)!;
    const keys = stack.keys!;
    const rpc = (name: string, json: unknown, key = keys.serviceRoleKey) =>
      context.request(`${stack.apiUrl}/rest/v1/rpc/${name}`, { method: "POST", headers: rpcHeaders(key), json, timeoutMs: 15_000 });
    const key = `verify_${randomBytes(12).toString("hex")}`;
    const fingerprint = sha256(key);
    const claim = { p_scope: "praxis-verify", p_key: key, p_fingerprint: fingerprint, p_ttl_seconds: 3600 };
    const steps: Array<[string, () => Promise<{ status: number; body: string }>, (value: unknown) => boolean, string]> = [
      ["claim", () => rpc("idempotency_replay", claim), (value) => (value as { outcome?: string })?.outcome === "claimed", "a new key is claimed"],
      ["record", () => rpc("idempotency_record", { p_scope: "praxis-verify", p_key: key, p_fingerprint: fingerprint, p_status: 201, p_body: { id: "first" } }), (value) => value === true, "the first response is stored"],
      ["replay", () => rpc("idempotency_replay", claim), (value) => JSON.stringify(value) === JSON.stringify({ body: { id: "first" }, status: 201, outcome: "replay" }) || ((value as { outcome?: string; status?: number })?.outcome === "replay" && (value as { status?: number }).status === 201), "a replay returns the first response"],
      ["conflict", () => rpc("idempotency_replay", { ...claim, p_fingerprint: sha256(`${key}-other`) }), (value) => (value as { outcome?: string })?.outcome === "conflict", "the same key with a different request is a conflict"],
    ];
    for (const [name, call, check, what] of steps) {
      const response = await call();
      if (response.status !== 200 || !check(parseJson(response.body))) {
        return { ok: false, findings: [idempotencyFinding(`The ${name} step failed (${what}): ${response.status} ${response.body.slice(0, 200)}.`)] };
      }
    }
    const anon = await rpc("idempotency_replay", claim, keys.anonKey);
    if (![401, 403, 404].includes(anon.status)) {
      return { ok: false, findings: [idempotencyFinding(`The anon key could call idempotency_replay (status ${anon.status}); only service_role may.`)] };
    }
    return ok();
  },
};

function idempotencyFinding(message: string): Finding {
  return {
    file: "supabase/migrations",
    line: null,
    rule: "supabase/idempotency",
    message,
    fix: "Restore public.idempotency_replay and public.idempotency_record as the foundation migration defines them (a new migration), with execute granted to service_role only.",
  };
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

/** The executors the Supabase specs use: HTTP to the gateway, SQL in the stack's database, the project's files. */
export function supabaseExecutors(context: VerifyContext, stack: SupabaseStack): ProbeExecutors {
  return {
    http: httpExecutor((target) => {
      if (target === "api") return stack.apiUrl;
      const mailpit = stack.ports["local_smtp.port"] ?? stack.ports["inbucket.port"];
      if (target === "mailpit" && mailpit) return `http://127.0.0.1:${mailpit}`;
      throw new Error(`the Supabase stack has no target "${target}"`);
    }, (url, options) => context.request(url, { ...options, timeoutMs: 15_000 })),
    command: (probe) => capabilityCommand(context, stack, probe.command!),
    async program(probe) {
      if (probe.program !== "realtime-insert") throw new ProbeUnsupportedError(`the program "${probe.program}" runs in the runtime harness`);
      const env = probe.env ?? {};
      const headers = { apikey: stack.keys!.anonKey, authorization: `Bearer ${env.PRAXIS_PROBE_TOKEN}`, prefer: "return=minimal" };
      return realtimeInsert({
        apiUrl: stack.apiUrl,
        anonKey: stack.keys!.anonKey,
        token: env.PRAXIS_PROBE_TOKEN!,
        room: env.PRAXIS_PROBE_ROOM!,
        insert: () =>
          context.request(`${stack.apiUrl}/rest/v1/messages`, {
            method: "POST",
            headers,
            json: { room: env.PRAXIS_PROBE_ROOM, body: "praxis verify" },
            timeoutMs: 15_000,
          }),
      });
    },
    async sql(probe) {
      const spec: CommandSpec = {
        command: "docker",
        args: ["exec", `supabase_db_${stack.projectId}`, "psql", "-U", "postgres", "-d", "postgres", "-v", "ON_ERROR_STOP=1", "-q", "-tAc", probe.query!],
        cwd: context.project.root,
        display: "docker exec supabase_db_<project> psql",
      };
      const result = await context.run(spec, { timeoutMs: 60_000 });
      if (!succeeded(result)) throw new Error(`the query failed: ${result.error ?? result.output.trim()}`);
      // Several statements print a result each; the last one is the answer.
      return { text: result.output.trim().split(/\r?\n/).filter((line) => line.trim() !== "").at(-1) ?? "" };
    },
    file: fileExecutor(context),
  };
}

/** The scope values the specs reference as {service.supabase.<field>}. */
export function supabaseServices(stack: SupabaseStack): Record<string, unknown> {
  const url = new URL(stack.apiUrl);
  return {
    supabase: {
      host: url.hostname,
      port: Number(url.port),
      url: stack.apiUrl,
      anonKey: stack.keys?.anonKey,
      serviceRoleKey: stack.keys?.serviceRoleKey,
      projectId: stack.projectId,
    },
  };
}

export const supabaseProbesStep: VerifyStep = {
  id: "runtime.probes",
  phase: "runtime",
  title: "capability probes",
  applies: isSupabase,
  needs: [FUNCTIONS_STEP],
  async run(context) {
    const capabilities = context.project.record?.capabilities ?? [];
    if (capabilities.length === 0) return ok();
    const stack = stackOf(context)!;
    const run = await runCapabilitySpecs(context, capabilities, supabaseExecutors(context, stack), supabaseServices(stack));
    return { ok: run.results.every((result) => result.status !== "failed"), findings: probeFindings(run, "Supabase") };
  },
};

async function stopStack(context: VerifyContext): Promise<StepOutcome> {
  const serve = context.state.get(SERVE_STATE) as BackgroundProcess | undefined;
  if (serve) {
    serve.stop();
    // functions serve stops its edge runtime container on the way out; supabase stop races it otherwise.
    for (let waited = 0; waited < 30 && !serve.exited(); waited += 1) await context.sleep(500);
    context.state.delete(SERVE_STATE);
  }
  const stack = stackOf(context);
  if (!stack) return ok();
  const stop = stopCommand(context, stack);
  let result = await context.run(stop, { timeoutMs: 5 * 60 * 1000 });
  if (!succeeded(result)) {
    await context.sleep(2000);
    result = await context.run(stop, { timeoutMs: 5 * 60 * 1000 });
  }
  removeWorkdir(stack);
  stack.release?.();
  context.state.delete(STACK_STATE);
  if (succeeded(result)) return ok();
  return {
    ok: false,
    findings: [projectFinding(
      "supabase/stop",
      `"${stop.display}" failed: ${result.error ?? tail(result.output, 10)}`,
      `Remove the stack by hand: docker ps -a --filter name=${stack.projectId} -q | xargs docker rm -f; docker volume ls --filter name=${stack.projectId} -q | xargs docker volume rm`,
    )],
  };
}

export const supabaseRuntimeStopStep: VerifyStep = {
  id: "runtime.supabase-stop",
  phase: "runtime",
  title: "stop the local Supabase stack",
  applies: isSupabase,
  always: true,
  run: (context) => stopStack(context),
};
