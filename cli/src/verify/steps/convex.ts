import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { randomBytes } from "node:crypto";
import { cpSync, existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { declaredEnv, expectedConvexGenerated } from "../../generators/convex/codegen";
import { tail } from "../parse";
import { tool } from "../tools";
import type { CommandSpec, Finding, StepOutcome, VerifyContext, VerifyStep } from "../types";
import { DEPENDENCIES_STEP, projectFinding } from "./common";

/*
 * Convex's own steps (patterns 3.10):
 *
 *   static.convex-codegen   convex/_generated matches the project's function
 *                           modules and declared variables (offline, the way
 *                           npx convex codegen writes it)
 *   runtime.convex          a throwaway local backend (no account): push the
 *                           project with throwaway values for the required
 *                           variables, compare the code Convex generates with
 *                           the committed convex/_generated, call /health, run
 *                           the rate-limit and idempotency probes, tear down
 *
 * The runtime step works on a copy of the project in a temporary folder (its
 * node_modules linked), so the checkout's own .env.local and .convex/ (the
 * deployment it develops against) are never touched.
 */

const isConvex = (context: VerifyContext) =>
  context.project.backend?.architecture === "serverless" && context.project.backend.platform === "convex";

const rel = (context: VerifyContext, file: string) => path.relative(context.project.root, file).split(path.sep).join("/") || ".";

export const convexCodegenStep: VerifyStep = {
  id: "static.convex-codegen",
  phase: "static",
  title: "Convex generated code",
  applies: isConvex,
  async run(context) {
    const root = context.project.root;
    if (!existsSync(path.join(root, "convex", "_generated", "server.d.ts"))) {
      return {
        ok: false,
        findings: [{
          file: "convex/_generated",
          line: null,
          rule: "convex/codegen-missing",
          message: "convex/_generated is missing; the functions do not type-check without it.",
          fix: "Regenerate it with npx convex dev --once (a local backend needs no account) or npx convex codegen, then commit it.",
        }],
      };
    }
    let expected;
    try {
      expected = await expectedConvexGenerated(root);
    } catch (error) {
      return { ok: false, findings: [projectFinding("convex/codegen-unreadable", (error as Error).message, "Fix convex/convex.config.ts, then run praxiflow verify again.")] };
    }
    const findings: Finding[] = [];
    for (const [file, contents] of Object.entries(expected)) {
      let actual = "";
      try {
        actual = readFileSync(path.join(root, ...file.split("/")), "utf8");
      } catch {
        actual = "";
      }
      if (actual === contents) continue;
      findings.push({
        file,
        line: firstDifference(actual, contents),
        rule: "convex/codegen-stale",
        message: `${file} does not match convex/: ${file.endsWith("api.d.ts") ? "a function module was added, renamed or removed" : "a variable in convex/convex.config.ts was added, removed or changed"} since it was generated.`,
        fix: "Regenerate it with npx convex dev --once (or npx convex codegen), then commit convex/_generated. The praxiflow generators keep it current for you.",
      });
    }
    return { ok: findings.length === 0, findings };
  },
};

function firstDifference(actual: string, expected: string): number {
  const left = actual.split("\n");
  const right = expected.split("\n");
  for (let index = 0; index < Math.max(left.length, right.length); index += 1) {
    if (left[index] !== right[index]) return index + 1;
  }
  return 1;
}

/** Folders and files the copy for the local backend leaves out. */
const LEFT_OUT = new Set(["node_modules", ".git", ".convex", "frontend", "coverage", "dist"]);
/** The person's .env files too: the Convex CLI reads which deployment to push to from them. */
const isLeftOut = (entry: string) => LEFT_OUT.has(entry) || (/^\.env(\.|$)/.test(entry) && entry !== ".env.example");

/** Convex gives code a second or four to load and run, by the clock. A busy machine misses that with correct code, so a throwaway backend waits longer. */
export const PATIENT_BACKEND: Readonly<Record<string, string>> = {
  ISOLATE_ANALYZE_USER_TIMEOUT_SECONDS: "60",
  DATABASE_UDF_USER_TIMEOUT_SECONDS: "30",
  DATABASE_UDF_SYSTEM_TIMEOUT_SECONDS: "60",
};

/**
 * A local backend of its own, whatever deployment the shell names: a deploy
 * key there (CONVEX_DEPLOY_KEY) would send the push, the throwaway variables
 * and the probes to that deployment.
 */
const LOCAL_ENVIRONMENT: Record<string, string | undefined> = {
  ...PATIENT_BACKEND,
  CONVEX_AGENT_MODE: "anonymous",
  CONVEX_DEPLOY_KEY: undefined,
  CONVEX_DEPLOYMENT_TOKEN: undefined,
  CONVEX_DEPLOYMENT: undefined,
  CONVEX_SELF_HOSTED_URL: undefined,
  CONVEX_SELF_HOSTED_ADMIN_KEY: undefined,
};

/** A copy of the project for a throwaway local backend, with its node_modules linked. */
export function copyForLocalBackend(root: string): string {
  const copy = mkdtempSync(path.join(os.tmpdir(), "praxis-verify-convex-"));
  for (const entry of readdirSync(root)) {
    if (isLeftOut(entry)) continue;
    cpSync(path.join(root, entry), path.join(copy, entry), { recursive: true });
  }
  symlinkSync(path.join(root, "node_modules"), path.join(copy, "node_modules"), "dir");
  return copy;
}

/** Throwaway values for every required variable convex.config.ts declares (an issuer URL where the name says so). */
export function throwawayEnv(configSource: string): Record<string, string> {
  const values: Record<string, string> = {};
  for (const variable of declaredEnv(configSource)) {
    if (variable.type.includes("undefined")) continue;
    const literal = /^"([^"]*)"/.exec(variable.type);
    if (literal) values[variable.name] = literal[1];
    else if (/_URL$|ISSUER|_DOMAIN$/.test(variable.name)) values[variable.name] = "https://issuer.praxis-verify.invalid";
    else if (/APPLICATION_ID$/.test(variable.name)) values[variable.name] = "praxis-verify";
    else values[variable.name] = randomBytes(32).toString("hex");
  }
  return values;
}

/** Files of convex/_generated that differ between two project folders. */
export function generatedDifferences(projectRoot: string, otherRoot: string): string[] {
  const folder = (root: string) => path.join(root, "convex", "_generated");
  const names = new Set([...safeList(folder(projectRoot)), ...safeList(folder(otherRoot))]);
  return [...names].sort().filter((name) => {
    const read = (root: string) => (existsSync(path.join(folder(root), name)) ? readFileSync(path.join(folder(root), name), "utf8") : undefined);
    return read(projectRoot) !== read(otherRoot);
  });
}

function safeList(directory: string): string[] {
  try {
    return readdirSync(directory);
  } catch {
    return [];
  }
}

async function freePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const server = createServer();
    server.unref();
    server.on("error", reject);
    server.listen(0, "127.0.0.1", () => {
      const address = server.address();
      const port = typeof address === "object" && address ? address.port : 0;
      server.close(() => resolve(port));
    });
  });
}

/** The last JSON value a `convex run` printed. */
export function lastJson(output: string): unknown {
  const start = output.search(/[[{]/);
  if (start < 0) return undefined;
  for (let index = start; index < output.length; index += 1) {
    if (output[index] !== "{" && output[index] !== "[") continue;
    try {
      return JSON.parse(output.slice(index).trim());
    } catch {
      // keep looking: a log line may come first
    }
  }
  return undefined;
}

interface LocalBackend {
  copy: string;
  cloudPort: number;
  sitePort: number;
  server?: ChildProcess;
  env: Record<string, string>;
}

function stopBackend(backend: LocalBackend): void {
  if (backend.server && backend.server.exitCode === null) backend.server.kill("SIGTERM");
  // `convex dev` runs the local backend as a child; stop this copy's one.
  spawnSync("pkill", ["-f", `convex-local-backend.*${backend.copy}`], { stdio: "ignore" });
  rmSync(backend.copy, { recursive: true, force: true });
}

export const convexRuntimeStep: VerifyStep = {
  id: "runtime.convex",
  phase: "runtime",
  title: "Convex local backend",
  applies: isConvex,
  requires: () => [tool("npx convex", "to run the Convex local backend", "--fast")],
  needs: [DEPENDENCIES_STEP],
  async run(context): Promise<StepOutcome> {
    const root = context.project.root;
    const bin = path.join(root, "node_modules", ".bin", "convex");
    const configFile = path.join(root, "convex", "convex.config.ts");
    const backend: LocalBackend = {
      copy: copyForLocalBackend(root),
      cloudPort: await freePort(),
      sitePort: await freePort(),
      env: throwawayEnv(existsSync(configFile) ? readFileSync(configFile, "utf8") : ""),
    };
    const release = context.onInterrupt(() => stopBackend(backend));
    const environment = LOCAL_ENVIRONMENT;
    const convex = (args: string[], display: string): CommandSpec => ({ command: bin, args, cwd: backend.copy, display, env: environment });
    const ports = ["--local-cloud-port", String(backend.cloudPort), "--local-site-port", String(backend.sitePort)];
    const failed = (rule: string, message: string, fix: string): StepOutcome => ({ ok: false, findings: [projectFinding(rule, message, fix)] });
    try {
      // 1. Create and select the local deployment (the first push is refused: no variables yet).
      await context.run(convex(["dev", "--once", ...ports, "--typecheck", "disable"], "npx convex dev --once"), { timeoutMs: 10 * 60 * 1000 });
      if (!existsSync(path.join(backend.copy, ".env.local"))) {
        return failed("convex/local-backend", "npx convex dev --once could not create a local deployment.", "Run CONVEX_AGENT_MODE=anonymous npx convex dev --once in a fresh clone and fix what it reports.");
      }
      // 2. Throwaway values for the required variables, then the real push.
      if (Object.keys(backend.env).length) {
        const envFile = path.join(backend.copy, ".env.praxis-verify");
        writeFileSync(envFile, Object.entries(backend.env).map(([name, value]) => `${name}=${value}`).join("\n") + "\n");
        const set = await context.run(convex(["env", "set", "--from-file", envFile], "npx convex env set --from-file <throwaway values>"), { timeoutMs: 120_000 });
        if (set.code !== 0) return failed("convex/env", `Setting throwaway values for the required variables failed:\n${tail(set.output, 10)}`, "Check the env block of convex/convex.config.ts.");
      }
      const push = await context.run(convex(["dev", "--once", "--typecheck", "disable"], "npx convex dev --once"), { timeoutMs: 10 * 60 * 1000 });
      if (push.code !== 0) {
        return failed(
          "convex/push",
          `A local Convex backend refused the push (schema, functions, crons, HTTP routes or the declared environment):\n${tail(push.output, 20)}`,
          "Run CONVEX_AGENT_MODE=anonymous npx convex dev --once in a fresh clone, fix what it reports, then run praxiflow verify again.",
        );
      }
      const findings: Finding[] = [];
      // 3. The code Convex generated against what the project committed.
      for (const name of generatedDifferences(root, backend.copy)) {
        findings.push({
          file: `convex/_generated/${name}`,
          line: null,
          rule: "convex/codegen-stale",
          message: `npx convex dev wrote a different convex/_generated/${name} than the project has: the committed generated code is stale.`,
          fix: "Run npx convex dev --once (or npx convex codegen) and commit convex/_generated.",
        });
      }
      // 4. Serve it, then probe.
      backend.server = spawn(bin, ["dev", "--tail-logs", "disable", "--typecheck", "disable"], {
        cwd: backend.copy,
        env: { ...process.env, ...environment },
        stdio: "ignore",
      });
      const site = `http://127.0.0.1:${backend.sitePort}`;
      let health: { status: number; body: string } | undefined;
      for (let attempt = 0; attempt < 90; attempt += 1) {
        try {
          health = await context.httpGet(`${site}/health`, 2_000);
          if (health.status === 200) break;
        } catch {
          health = undefined;
        }
        await context.sleep(1_000);
      }
      if (health?.status !== 200) {
        return failed("convex/health", `GET ${site}/health did not answer 200 within 90 seconds${health ? ` (last status ${health.status})` : ""}.`, "Check the /health route in convex/http.ts.");
      }
      findings.push(...(await rateLimitProbe(context, convex)));
      findings.push(...(await idempotencyProbe(context, backend, site)));
      return { ok: findings.length === 0, findings };
    } finally {
      stopBackend(backend);
      release();
    }
  },
};

async function rateLimitProbe(
  context: VerifyContext,
  convex: (args: string[], display: string) => CommandSpec,
): Promise<Finding[]> {
  const args = JSON.stringify({ policyKey: "praxis.verify", subjectHash: "0".repeat(64), windowSeconds: 600, limit: 2 });
  const allowed: boolean[] = [];
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const result = await context.run(convex(["run", "_shared/rateLimit:takeRateLimit", args], "npx convex run _shared/rateLimit:takeRateLimit"), { timeoutMs: 60_000 });
    const value = lastJson(result.output) as { allowed?: unknown } | undefined;
    if (result.code !== 0 || typeof value?.allowed !== "boolean") {
      return [projectFinding("convex/rate-limit", `The rate limiter could not be called on the local backend:\n${tail(result.output, 10)}`, "Keep takeRateLimit an internal mutation in convex/_shared/rateLimit.ts with the template's arguments.")];
    }
    allowed.push(value.allowed);
  }
  if (JSON.stringify(allowed) !== JSON.stringify([true, true, false])) {
    return [projectFinding("convex/rate-limit", `With a limit of 2 per window, the local backend's limiter answered allowed ${JSON.stringify(allowed)} for three calls (expected [true,true,false]).`, "Restore the atomic check-and-increment in convex/_shared/rateLimit.ts (takeRateLimitSlot).")];
  }
  return [];
}

async function idempotencyProbe(context: VerifyContext, backend: LocalBackend, site: string): Promise<Finding[]> {
  const http = existsSync(path.join(backend.copy, "convex", "http.ts")) ? readFileSync(path.join(backend.copy, "convex", "http.ts"), "utf8") : "";
  const secret = backend.env.WEBHOOK_SECRET;
  if (!http.includes('path: "/webhooks/review"') || !secret) return [];
  const event = { eventId: `evt_praxis_verify_${randomBytes(6).toString("hex")}`, providerRequestId: "praxis-verify-request", verdict: "approved" };
  const send = (body: unknown) =>
    context.request(`${site}/webhooks/review`, { method: "POST", headers: { "x-webhook-secret": secret }, json: body, timeoutMs: 10_000 });
  const first = await send(event);
  const replay = await send(event);
  const conflict = await send({ ...event, verdict: "rejected" });
  const problems: string[] = [];
  if (first.status !== 200) problems.push(`the first delivery answered ${first.status}`);
  if (replay.status !== 200 || replay.body !== first.body) problems.push("a redelivery did not return the first result");
  if (conflict.status !== 409 || !conflict.body.includes("idempotency_conflict")) problems.push(`a changed event under the same id answered ${conflict.status} instead of 409 idempotency_conflict`);
  return problems.length
    ? [projectFinding("convex/idempotency", `POST /webhooks/review on the local backend: ${problems.join("; ")}.`, "Keep applyReviewResult behind withIdempotency (convex/notes/handler.ts) and the idempotency store in convex/_shared/idempotency.ts.")]
    : [];
}
