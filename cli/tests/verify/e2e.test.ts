import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import Ajv from "ajv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildVerifySchema } from "../../src/verify/schema";
import { buildCli, BuiltCli } from "../helpers/builtCli";

/**
 * Phase 1 acceptance for verify on Express (spec 15), end to end: the built
 * CLI generates and installs an Express project, `praxiflow verify` runs its
 * full pipeline against Docker, a layering violation fails it with the rule,
 * file, line and fix, and a PATH without docker exits 3. It needs Docker and
 * the npm registry and takes a few minutes, so it runs only with
 * PRAXIS_VERIFY_E2E=1.
 */

const enabled = process.env.PRAXIS_VERIFY_E2E === "1";

describe.skipIf(!enabled)("praxiflow verify on a fresh Express project (PRAXIS_VERIFY_E2E=1)", () => {
  let cli: BuiltCli;
  let workspace: string;
  let project: string;
  const validate = new Ajv({ allErrors: true, strict: true, allowUnionTypes: true }).compile(buildVerifySchema());
  // Not inside CI's own environment: verify must start its own PostgreSQL.
  const env = { ...process.env, CI: "", DATABASE_URL: "", PRAXIS_VERIFY_DATABASE_URL: "" };
  const praxiflow = (args: string[], extra: NodeJS.ProcessEnv = {}) =>
    spawnSync(process.execPath, [cli.entry, ...args], { cwd: project, encoding: "utf8", env: { ...env, ...extra }, timeout: 30 * 60 * 1000 });

  beforeAll(() => {
    cli = buildCli();
    workspace = realpathSync(mkdtempSync(path.join(os.tmpdir(), "praxis-verify-e2e-")));
    const created = spawnSync(process.execPath, [cli.entry, "shop", "--type", "backend", "--stack", "express", "--auth", "jwt", "--no-git"], {
      cwd: workspace,
      encoding: "utf8",
      env,
      timeout: 15 * 60 * 1000,
    });
    expect(created.status, created.stdout + created.stderr).toBe(0);
    project = path.join(workspace, "shop");
  }, 20 * 60 * 1000);

  afterAll(() => {
    cli?.cleanup();
    if (workspace) rmSync(workspace, { recursive: true, force: true });
  }, 5 * 60 * 1000);

  it("passes in full: static, tests against PostgreSQL, runtime with Docker Compose", () => {
    const result = praxiflow(["verify", "--json"]);
    const report = JSON.parse(result.stdout);
    expect(validate(report), JSON.stringify(validate.errors)).toBe(true);
    expect(report.ok, result.stdout).toBe(true);
    expect(result.status).toBe(0);
    expect(report.steps.map((step: { id: string }) => step.id)).toEqual(expect.arrayContaining([
      "static.lint", "static.typecheck", "static.architecture", "static.contract", "static.doctor", "static.doctor-architecture",
      "tests.unit", "tests.database", "tests.integration", "tests.database-down",
      "runtime.up", "runtime.migrate", "runtime.health", "runtime.probes", "runtime.down",
    ]));
  }, 30 * 60 * 1000);

  it("fails on a route importing another module's repository, with the rule, file, line and fix (exit code 1)", () => {
    mkdirSync(path.join(project, "src/modules/orders"), { recursive: true });
    writeFileSync(path.join(project, "src/modules/orders/routes.ts"), 'import { Router } from "express";\nimport { createUsersRepository } from "../auth/repository.js";\n\nexport function createOrdersRoutes(): Router {\n  void createUsersRepository;\n  return Router();\n}\n');
    writeFileSync(path.join(project, "src/modules/orders/index.ts"), 'export { createOrdersRoutes } from "./routes.js";\n');
    writeFileSync(path.join(project, "src/modules/orders/orders.test.ts"), 'import { expect, it } from "vitest";\nimport { createOrdersRoutes } from "./index.js";\n\nit("builds", () => expect(createOrdersRoutes()).toBeTypeOf("function"));\n');
    const result = praxiflow(["verify", "--fast", "--json"]);
    expect(result.status).toBe(1);
    const report = JSON.parse(result.stdout);
    expect(validate(report)).toBe(true);
    expect(report.ok).toBe(false);
    expect(report.steps.find((step: { id: string }) => step.id === "static.architecture")).toMatchObject({
      ok: false,
      findings: [{
        file: "src/modules/orders/routes.ts",
        line: 2,
        rule: "dependency-cruiser/praxis-module-public-entry",
        fix: expect.stringContaining("index.ts"),
      }],
    });
    rmSync(path.join(project, "src/modules/orders"), { recursive: true, force: true });
  }, 15 * 60 * 1000);

  it("exits 3 when docker is not on PATH", () => {
    const bin = mkdtempSync(path.join(os.tmpdir(), "praxis-verify-path-"));
    for (const tool of ["node", "npm", "npx"]) symlinkSync(path.join(path.dirname(process.execPath), tool), path.join(bin, tool));
    try {
      const result = praxiflow(["verify", "--json"], { PATH: bin });
      expect(result.status).toBe(3);
      expect(JSON.parse(result.stdout)).toMatchObject({ ok: false, error: { code: "missing_tools", message: expect.stringContaining("docker") } });
    } finally {
      rmSync(bin, { recursive: true, force: true });
    }
  });
});
