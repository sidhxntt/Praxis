import { cpSync, existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { loadVerifyProject } from "../../src/verify/project";
import { defaultSteps } from "../../src/verify/steps";
import {
  convexCodegenStep,
  copyForLocalBackend,
  generatedDifferences,
  lastJson,
  throwawayEnv,
} from "../../src/verify/steps/convex";
import type { VerifyContext } from "../../src/verify/types";
import { fakeProject, removeTemporaryRoots, temporaryRoots } from "./helpers";

afterEach(removeTemporaryRoots);

const TEMPLATE = path.resolve(__dirname, "../../templates/serverless.convex/files/root");
const convexConfig = { schemaVersion: 4, name: "app", shape: "backend", backend: { architecture: "serverless", platform: "convex" }, packageManager: "npm" };

function convexProject(): string {
  const root = fakeProject({ config: convexConfig, installed: true });
  cpSync(path.join(TEMPLATE, "convex"), path.join(root, "convex"), { recursive: true });
  return root;
}

function context(root: string): VerifyContext {
  return {
    project: loadVerifyProject(root),
    run: async () => ({ code: 0, output: "" }),
    httpGet: async () => ({ status: 200, body: "" }),
    request: async () => ({ status: 200, body: "" }),
    env: {},
    praxisVersion: "2.0.0",
    results: new Map(),
    state: new Map(),
    sleep: async () => undefined,
    onInterrupt: () => () => undefined,
  };
}

describe("verify on Convex", () => {
  it("runs Convex's own static and runtime steps instead of the platform notes", () => {
    const steps = defaultSteps().filter((step) => step.applies?.(context(convexProject())) ?? true).map((step) => step.id);
    expect(steps).toContain("static.convex-codegen");
    expect(steps).toContain("runtime.convex");
    expect(steps).not.toContain("static.platform");
    expect(steps).not.toContain("tests.platform");
    expect(steps).not.toContain("runtime.platform");
  });

  it("passes the template's generated code and names the stale file, with the fix", async () => {
    const root = convexProject();
    expect(await convexCodegenStep.run(context(root))).toEqual({ ok: true, findings: [] });
    mkdirSync(path.join(root, "convex", "tasks"));
    writeFileSync(path.join(root, "convex", "tasks", "queries.ts"), "export {};\n");
    const stale = await convexCodegenStep.run(context(root));
    expect(stale.ok).toBe(false);
    expect(stale.findings).toEqual([expect.objectContaining({
      file: "convex/_generated/api.d.ts",
      rule: "convex/codegen-stale",
      fix: expect.stringContaining("npx convex dev --once"),
    })]);
  });

  it("names a missing variable change in server.d.ts", async () => {
    const root = convexProject();
    const config = path.join(root, "convex", "convex.config.ts");
    writeFileSync(config, readFileSync(config, "utf8").replace("    // @praxis:env", "    EXTRA_KEY: v.string(),\n    // @praxis:env"));
    const stale = await convexCodegenStep.run(context(root));
    expect(stale.findings.map((finding) => finding.file)).toEqual(["convex/_generated/server.d.ts"]);
    expect(stale.findings[0].message).toContain("convex/convex.config.ts");
  });

  it("gives throwaway values to the required variables only", () => {
    const env = throwawayEnv(readFileSync(path.join(TEMPLATE, "convex", "convex.config.ts"), "utf8"));
    expect(Object.keys(env).sort()).toEqual(["AUTH_APPLICATION_ID", "AUTH_ISSUER_URL", "RATE_LIMIT_SECRET", "WEBHOOK_SECRET"]);
    expect(env.AUTH_ISSUER_URL).toMatch(/^https:\/\/.+\.invalid$/);
    expect(env.RATE_LIMIT_SECRET).toMatch(/^[0-9a-f]{64}$/);
    expect(env.WEBHOOK_SECRET).not.toBe(throwawayEnv("defineApp({ env: { WEBHOOK_SECRET: v.string() } })").WEBHOOK_SECRET);
  });

  it("copies the project for the local backend without the checkout's deployment, with node_modules linked", () => {
    const root = convexProject();
    writeFileSync(path.join(root, ".env.local"), "CONVEX_DEPLOYMENT=dev:mine\n");
    mkdirSync(path.join(root, ".convex"));
    const copy = copyForLocalBackend(root);
    temporaryRoots.push(copy);
    expect(existsSync(path.join(copy, "convex", "schema.ts"))).toBe(true);
    expect(existsSync(path.join(copy, ".env.local"))).toBe(false);
    expect(existsSync(path.join(copy, ".convex"))).toBe(false);
    expect(lstatSync(path.join(copy, "node_modules")).isSymbolicLink()).toBe(true);
    expect(generatedDifferences(root, copy)).toEqual([]);
    writeFileSync(path.join(copy, "convex", "_generated", "api.d.ts"), "changed");
    rmSync(path.join(copy, "convex", "_generated", "api.js"));
    expect(generatedDifferences(root, copy)).toEqual(["api.d.ts", "api.js"]);
  });

  it("reads the JSON a convex run printed after its log lines", () => {
    expect(lastJson('- Running\n[CONVEX] log line\n{\n  "allowed": true,\n  "remaining": 1\n}\n')).toEqual({ allowed: true, remaining: 1 });
    expect(lastJson("no json here")).toBeUndefined();
  });
});
