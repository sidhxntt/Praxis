import path from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dependencyCruiserFindings, importLine, isDependencyCruiserOutput } from "../../src/verify/depcruise";
import { loadVerifyProject } from "../../src/verify/project";
import { runVerify } from "../../src/verify/runner";
import { architectureStep } from "../../src/verify/steps/static";
import { allTools, fakeHttp, fakeProject, fakeRunner, removeTemporaryRoots } from "./helpers";

afterEach(removeTemporaryRoots);

/** What `npm run lint:architecture` prints for a route importing another module's repository. */
const OUTPUT = `
> lint:architecture
> depcruise src test --config .dependency-cruiser.cjs --output-type err-long


  error praxis-module-public-entry: src/modules/orders/routes.ts → src/modules/auth/repository.ts
    A module imports another module only through index.ts, never its internals.
    Fix: export what you need from that module's index.ts and import it from
    there.

  warn praxis-not-to-unresolvable: src/a.ts → missing-package

x 1 dependency violations (1 errors, 1 warnings). 64 modules, 162 dependencies cruised.
`;

const ROUTES = [
  'import { Router } from "express";',
  'import { createOrdersService } from "./service.js";',
  'import { createUsersRepository } from "../auth/repository.js";',
  "",
  "export const routes = Router();",
].join("\n");

describe("dependency-cruiser output", () => {
  it("becomes one finding per forbidden import, with the import's line and the rule's own fix", () => {
    const root = fakeProject({ files: { "src/modules/orders/routes.ts": ROUTES } });
    expect(isDependencyCruiserOutput(OUTPUT)).toBe(true);
    expect(isDependencyCruiserOutput("src/a.ts(1,1): error TS1005")).toBe(false);
    expect(dependencyCruiserFindings(OUTPUT, { root, cwd: root, display: "npm run lint:architecture" })).toEqual([{
      file: "src/modules/orders/routes.ts",
      line: 3,
      rule: "dependency-cruiser/praxis-module-public-entry",
      message: "src/modules/orders/routes.ts imports src/modules/auth/repository.ts: A module imports another module only through index.ts, never its internals.",
      fix: "export what you need from that module's index.ts and import it from there. Then run: npm run lint:architecture",
    }]);
  });

  it("finds the import line for relative, index and package imports, or gives null", () => {
    const root = fakeProject({ files: { "src/a.ts": 'import x from "./b/index.js";\nimport "pino";\nconst y = await import("../c");\n' } });
    const file = path.join(root, "src/a.ts");
    expect(importLine(file, path.join(root, "src/b/index.ts"))).toBe(1);
    expect(importLine(file, path.join(root, "src/b.ts"))).toBeNull();
    expect(importLine(file, path.join(root, "node_modules/pino/pino.js"))).toBe(2);
    expect(importLine(file, path.join(root, "c.ts"))).toBe(3);
    expect(importLine(path.join(root, "missing.ts"), "x")).toBeNull();
  });

  it("makes the architecture step fail with those findings, and say how to check again", async () => {
    const root = fakeProject({
      installed: true,
      packageJson: { scripts: { "lint:architecture": "depcruise src --config .dependency-cruiser.cjs --output-type err-long" } },
      files: { "src/modules/orders/routes.ts": ROUTES },
    });
    const run = await runVerify({
      project: loadVerifyProject(root),
      praxisVersion: "2.0.0",
      fast: true,
      steps: [architectureStep],
      run: fakeRunner({ "npm run lint:architecture": { code: 1, output: OUTPUT } }),
      httpGet: fakeHttp(),
      env: {},
      findExecutable: allTools,
      signals: { on: vi.fn(), off: vi.fn(), exit: vi.fn() },
    });
    expect(run.report.steps).toEqual([{
      id: "static.architecture",
      ok: false,
      durationMs: expect.any(Number),
      findings: [expect.objectContaining({ file: "src/modules/orders/routes.ts", line: 3, rule: "dependency-cruiser/praxis-module-public-entry" })],
    }]);
  });
});
