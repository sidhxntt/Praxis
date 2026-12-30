/**
 * Runs the real dependency-cruiser (the version Express projects pin) with the
 * config Praxis writes, against a small Express layout, to prove the rules
 * report forbidden imports and leave allowed ones alone.
 */
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildArchitectureRecord, renderDependencyCruiserConfig } from "../../src/foundation";
import { checkExpressImports } from "../../src/foundation/expressImports";
import { INPUTS } from "./fixtures";

const run = promisify(execFile);

function findDependencyCruiser(): string {
  let directory = path.resolve(__dirname);
  for (;;) {
    const candidate = path.join(directory, "node_modules", "dependency-cruiser", "bin", "dependency-cruiser.mjs");
    if (existsSync(candidate)) return candidate;
    const parent = path.dirname(directory);
    if (parent === directory) throw new Error("dependency-cruiser is not installed (npm ci).");
    directory = parent;
  }
}

/** A clean Express layout: every import here is allowed. */
const CLEAN: Record<string, string> = {
  "tsconfig.json": JSON.stringify({ compilerOptions: { target: "ES2022", module: "commonjs", strict: true } }),
  "src/server.ts": 'import { loadConfig } from "./config";\nimport { createApp } from "./app";\nimport { lifecycle } from "./platform/lifecycle";\nexport const app = createApp(loadConfig(), lifecycle);\n',
  "src/app.ts": 'import { router } from "./http/router";\nimport { requestId } from "./http/middleware/request-id";\nexport function createApp(config: unknown, lifecycle: unknown) { return { config, lifecycle, router, requestId }; }\n',
  "src/config/index.ts": "export function loadConfig() { return { port: 3000 }; }\n",
  "src/platform/lifecycle.ts": 'import { loadConfig } from "../config";\nexport const lifecycle = { config: loadConfig };\n',
  "src/platform/database.ts": 'import { loadConfig } from "../config";\nexport const database = { config: loadConfig };\n',
  "src/http/middleware/request-id.ts": "export const requestId = () => undefined;\n",
  "src/http/errors.ts": "export class AppError extends Error {}\n",
  "src/http/health.ts": 'import { database } from "../platform/database";\nexport const health = () => database;\n',
  // router.ts belongs to the composition root, so it may mount module routers.
  "src/http/router.ts": 'import { usersRouter } from "../modules/users";\nimport { ordersRouter } from "../modules/orders";\nexport const router = [usersRouter, ordersRouter];\n',
  "src/modules/users/index.ts": 'export { usersRouter } from "./routes";\nexport { findUser } from "./service";\n',
  "src/modules/users/routes.ts": 'import { findUser } from "./service";\nexport const usersRouter = { findUser };\n',
  "src/modules/users/service.ts": 'import { AppError } from "../../http/errors";\nimport { selectUser } from "./repository";\nexport const findUser = (id: string) => selectUser(id) ?? new AppError();\n',
  "src/modules/users/repository.ts": 'import { database } from "../../platform/database";\nexport const selectUser = (id: string) => (database ? id : undefined);\n',
  "src/modules/users/users.test.ts": 'import { selectUser } from "./repository";\nexport const covered = selectUser;\n',
  "src/modules/orders/index.ts": 'export { ordersRouter } from "./routes";\nexport { placeOrder } from "./service";\n',
  "src/modules/orders/routes.ts": 'import { placeOrder } from "./service";\nexport const ordersRouter = { placeOrder };\n',
  "src/modules/orders/service.ts": 'import { findUser } from "../users";\nimport { insertOrder } from "./repository";\nexport const placeOrder = (user: string) => insertOrder(String(findUser(user)));\n',
  "src/modules/orders/repository.ts": 'import { database } from "../../platform/database";\nexport const insertOrder = (id: string) => (database ? id : undefined);\n',
  // A test may reach into another module for fixtures.
  "src/modules/orders/orders.test.ts": 'import { selectUser } from "../users/repository";\nexport const fixture = selectUser;\n',
  "src/jobs/worker.ts": 'import { placeOrder } from "../modules/orders";\nexport const worker = placeOrder;\n',
};

/** Each change adds exactly one forbidden import; the rule that must report it. */
const VIOLATIONS: Array<{ name: string; file: string; contents: string; rule: string; to: string }> = [
  {
    name: "a module importing another module's repository",
    file: "src/modules/orders/routes.ts",
    contents: 'import { placeOrder } from "./service";\nimport { selectUser } from "../users/repository";\nexport const ordersRouter = { placeOrder, selectUser };\n',
    rule: "praxis-module-public-entry",
    to: "src/modules/users/repository.ts",
  },
  {
    name: "a route touching its own repository",
    file: "src/modules/orders/routes.ts",
    contents: 'import { placeOrder } from "./service";\nimport { insertOrder } from "./repository";\nexport const ordersRouter = { placeOrder, insertOrder };\n',
    rule: "praxis-flow-routes",
    to: "src/modules/orders/repository.ts",
  },
  {
    name: "a service touching the database adapter",
    file: "src/modules/orders/service.ts",
    contents: 'import { findUser } from "../users";\nimport { database } from "../../platform/database";\nimport { insertOrder } from "./repository";\nexport const placeOrder = (user: string) => insertOrder(String(findUser(user)) + String(database));\n',
    rule: "praxis-data-access",
    to: "src/platform/database.ts",
  },
  {
    name: "a platform adapter importing a module",
    file: "src/platform/cache.ts",
    contents: 'import { findUser } from "../modules/users";\nexport const cache = findUser;\n',
    rule: "praxis-layer-platform",
    to: "src/modules/users/index.ts",
  },
  {
    name: "config importing a platform adapter",
    file: "src/config/extra.ts",
    contents: 'import { database } from "../platform/database";\nexport const extra = database;\n',
    rule: "praxis-layer-config",
    to: "src/platform/database.ts",
  },
  {
    name: "the http layer importing the composition root",
    file: "src/http/errors.ts",
    contents: 'import { createApp } from "../app";\nexport class AppError extends Error {}\nexport const app = createApp;\n',
    rule: "praxis-layer-http",
    to: "src/app.ts",
  },
  {
    name: "a worker importing a module's internals",
    file: "src/jobs/worker.ts",
    contents: 'import { placeOrder } from "../modules/orders/service";\nexport const worker = placeOrder;\n',
    rule: "praxis-jobs-module-public-entry",
    to: "src/modules/orders/service.ts",
  },
  {
    name: "a route with a type-only import of the database adapter",
    file: "src/modules/orders/routes.ts",
    contents: 'import { placeOrder } from "./service";\nimport type { database } from "../../platform/database.js";\nexport const ordersRouter = (db: typeof database) => ({ placeOrder, db });\n',
    rule: "praxis-data-access",
    to: "src/platform/database.ts",
  },
];

/** The rule doctor --architecture names for a rule of the config. */
const DOCTOR_RULES: Array<[RegExp, string]> = [
  [/^praxis-data-access$/, "data-access"],
  [/module-public-entry$/, "module-internals"],
  [/^praxis-flow-/, "call-order"],
  [/^praxis-layer-/, "layer-import"],
];

interface Violation {
  from: string;
  to: string;
  rule: { name: string; severity: string };
}

describe("dependency-cruiser with the generated config", () => {
  const bin = findDependencyCruiser();
  const record = buildArchitectureRecord(INPUTS.express);
  const config = renderDependencyCruiserConfig(record);
  let base: string;

  beforeAll(async () => {
    base = await mkdtemp(path.join(os.tmpdir(), "praxis-depcruise-"));
  });
  afterAll(async () => {
    await rm(base, { recursive: true, force: true });
  });

  async function cruise(name: string, overrides: Record<string, string>): Promise<Violation[]> {
    const root = path.join(base, name.replace(/[^a-z0-9]+/gi, "-"));
    const files = { ...CLEAN, ...overrides, ".dependency-cruiser.cjs": config };
    for (const [file, contents] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(root, file)), { recursive: true });
      await writeFile(path.join(root, file), contents);
    }
    let stdout: string;
    try {
      ({ stdout } = await run(process.execPath, [bin, "src", "--config", ".dependency-cruiser.cjs", "--output-type", "json"], {
        cwd: root,
        maxBuffer: 32 * 1024 * 1024,
      }));
    } catch (error) {
      // dependency-cruiser exits non-zero when it finds errors; the JSON is still on stdout.
      stdout = (error as { stdout?: string }).stdout ?? "";
      if (!stdout) throw error;
    }
    const result = JSON.parse(stdout) as { summary: { violations: Violation[]; totalCruised: number } };
    expect(result.summary.totalCruised).toBeGreaterThan(15);
    return result.summary.violations.filter((violation) => violation.rule.severity === "error");
  }

  it("accepts the clean layout, including router.ts mounting modules and tests reaching into modules", async () => {
    expect(await cruise("clean", {})).toEqual([]);
    expect(checkExpressImports(record, new Map(Object.entries({ ...CLEAN, ".dependency-cruiser.cjs": config })))).toEqual([]);
  });

  it.each(VIOLATIONS)("reports $name as $rule", async ({ name, file, contents, rule, to }) => {
    const violations = await cruise(name, { [file]: contents });
    expect(violations.map((violation) => ({ from: violation.from, to: violation.to, rule: violation.rule.name }))).toEqual([
      { from: file, to, rule },
    ]);
    // doctor --architecture reports the same import without the tool.
    const doctor = checkExpressImports(record, new Map(Object.entries({ ...CLEAN, [file]: contents, ".dependency-cruiser.cjs": config })));
    expect(doctor).toEqual([expect.objectContaining({
      file,
      severity: "error",
      rule: DOCTOR_RULES.find(([name]) => name.test(rule))![1],
      message: expect.stringContaining(`${file} imports ${to}: `),
    })]);
  });
});
