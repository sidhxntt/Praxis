import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import path from "node:path";
import { detect } from "../../src/adopt/detect";
import { handOver, writeReference } from "../../src/adopt/handover";
import { newState, ServerState as AdoptionState } from "../../src/adopt/server";
import { proposedExclude } from "../../src/adopt/stacks/express/index";
import { planFoundation } from "../../src/adopt/stacks/express/foundation";
import { validateConfig } from "../../src/config/schema";
import { FIXTURES, read as readText, repository, write } from "./helpers";

/** The flat Express fixture, adopted by hand and given its records, without installing anything. */
export async function adoptedByHand(folder?: string): Promise<{ root: string; state: AdoptionState; records: string[] }> {
  const root = await repository({}, { folder });
  const { detected } = await detect(root);
  const config = { schemaVersion: 4, name: "orders-api", shape: "backend", backend: { architecture: "server", stack: "express", auth: { provider: "none" } }, packageManager: "npm" };
  const start = newState(detected!, config, "0123456789abcdef", "2.5.1");
  const plan = await planFoundation(root, validateConfig(config), detected!, start);
  await write(root, Object.fromEntries([...plan.files].map(([file, { contents }]) => [file, contents.toString("utf8")])));
  await write(root, { "prisma/schema.prisma": `${await readText(root, "prisma/schema.prisma")}\n${plan.schema}\n` });
  const state: AdoptionState = { ...start, stage: "move", exclude: proposedExclude(detected!, plan.tree) };
  moveCode(root, await writeReference(root, state));
  return { root, state, records: [...(await handOver(root, state)).keys()].sort() };
}

/*
 * The agent's work in stage 3 on the flat Express fixture, done by hand: the
 * code moved into modules (fixtures/express-flat-adopted), and the files the
 * steps say to copy from the reference folder and merge. It reads them from
 * the reference, so a template change shows here instead of leaving an old copy.
 */
export function moveCode(root: string, ref: string): void {
  const w = (file: string, text: string) => { const f = path.join(root, file); mkdirSync(path.dirname(f), { recursive: true }); writeFileSync(f, text); };
  const read = (file: string) => readFileSync(path.join(root, file), "utf8");
  const reference = (file: string) => readFileSync(path.join(ref, file), "utf8");
  const fixture = path.join(FIXTURES, "express-flat-adopted");
  const paths = readFileSync(path.join(fixture, "openapi-paths.yaml"), "utf8");
  const schemas = readFileSync(path.join(fixture, "openapi-schemas.yaml"), "utf8");
  const edit = (text: string, pairs: Array<[string, string]>) => pairs.reduce((result, [from, to]) => {
    if (result.split(from).length !== 2) throw new Error(`The template no longer has this once: ${from}`);
    return result.replace(from, () => to);
  }, text);

  for (const file of ["test/unit", "test/health", "test/integration", "test/support", "test/contract", "vitest.config.ts", "eslint.config.js", ".prettierrc.json", ".prettierignore", ".dependency-cruiser.cjs", "tsconfig.json", "tsconfig.build.json", "prisma.config.ts", "Dockerfile", ".dockerignore", "docker-compose.yml"]) cpSync(path.join(ref, file), path.join(root, file), { recursive: true });
  for (const file of readdirSync(path.join(root, "test/integration"))) if (/^examples/.test(file)) rmSync(path.join(root, "test/integration", file));

  for (const file of ["src/index.ts", "src/db.ts", "src/auth.ts", "src/errors.ts", "src/money.ts", "src/money.test.ts", "src/routes", "jest.config.js"]) rmSync(path.join(root, file), { recursive: true, force: true });

  /* ------------------------------------------------------------------ http */
  w("src/http/router.ts", edit(reference("src/http/router.ts"), [
    ['import { createExamplesRouter } from "../modules/examples/index.js";\n', 'import { createAuthRouter } from "../modules/auth/index.js";\nimport { createOrdersRouter } from "../modules/orders/index.js";\nimport { createUsersRouter } from "../modules/users/index.js";\n'],
    ["  void deps; // Unused until the first module is mounted below.\n", ""],
    ["  router.use(createExamplesRouter(deps));\n", "  router.use(createAuthRouter(deps));\n  router.use(createUsersRouter(deps));\n  router.use(createOrdersRouter(deps));\n"],
  ]));
  w("src/app.ts", edit(reference("src/app.ts"), [
    ['import { jsonBody } from "./http/middleware/body-limit.js";\nimport { corsPolicy } from "./http/middleware/cors.js";\nimport { errorHandler, notFound } from "./http/middleware/error-handler.js";\n', ""],
    ['import { rateLimiter, type RateLimitStoreFactory } from "./http/middleware/rate-limit.js";\n', 'import type { RateLimitStoreFactory } from "./http/middleware/rate-limit.js";\n'],
    ['import { securityHeaders } from "./http/middleware/security-headers.js";\n', ""],
    ['import { createApiRouter, type ApiDependencies } from "./http/router.js";\n', 'import { apiErrorHandler } from "./http/legacy-errors.js";\nimport { createPlainHealthRouter } from "./http/plain-health.js";\nimport { createApiRouter, type ApiDependencies } from "./http/router.js";\n'],
    ["/** Routes under this prefix get the stricter AUTH_RATE_LIMIT_* limit as well as the global one. */\nexport const AUTH_PREFIX = `${API_PREFIX}/auth`;\n", ""],
    ["  /** Where rate-limit counters live; this process's memory when omitted. */\n", "  /** Where rate-limit counters would live. This API has no rate limits yet (docs/decisions). */\n"],
  ]).replace(/ \*   1\. health probes[\s\S]*?export function createApp/, ` *   1. health probes (before everything, so they never depend on the rest)
 *   2. request ID → access log
 *   3. JSON body → authenticate (when auth is selected) → Idempotency-Key
 *   4. capability middleware
 *   5. /api routes → Express's own 404 → the API's error format
 *
 * Praxis's rate limits, security headers and CORS rules are not here: the API
 * had none before it adopted Praxis (docs/decisions).
 */
export function createApp`).replace(/  app\.disable\("x-powered-by"\);\n[\s\S]*?  app\.set\("trust proxy", config\.http\.trustedProxies\);\n/, "  app.set(\"trust proxy\", config.http.trustedProxies);\n")
    .replace("  app.use(requestId(logger));", "  app.use(createPlainHealthRouter());\n\n  app.use(requestId(logger));")
    .replace(/  app\.use\(securityHeaders[\s\S]*?  if \(deps\.authenticate\)/, "  app.use(express.json());\n  if (deps.authenticate)")
    .replace("  app.use(notFound());\n  app.use(errorHandler({ logger, isProduction: config.isProduction }));", "  app.use(apiErrorHandler({ logger, isProduction: config.isProduction }));"));
  w("src/server.ts", reference("src/server.ts"));

  /* ---------------------------------------------------------------- config */
  w("src/config/index.ts", edit(read("src/config/index.ts"), [
    ["  // Settings capabilities add (auth, redis, ...), each under its own key.\n", "  auth: { jwtSecret: string };\n  // Settings capabilities add (auth, redis, ...), each under its own key.\n"],
    ["export const DEFAULT_PORT = 4000;", "export const DEFAULT_PORT = 3000;"],
    ["  SHUTDOWN_TASK_TIMEOUT_MS: duration(5_000),\n", "  SHUTDOWN_TASK_TIMEOUT_MS: duration(5_000),\n  JWT_SECRET: z.string({ error: \"is required\" }).min(1, \"is required\"),\n"],
    ["taskTimeoutMs: env.SHUTDOWN_TASK_TIMEOUT_MS },\n    // @praxis:config-values", "taskTimeoutMs: env.SHUTDOWN_TASK_TIMEOUT_MS },\n    auth: { jwtSecret: env.JWT_SECRET },\n    // @praxis:config-values"],
    ["  if (isProduction) assertProductionSafe(source);\n", "  // JWT_SECRET was never checked for length; refusing a short one now would stop a running deployment.\n  if (isProduction)\n    assertProductionSafe(\n      source,\n      Object.keys(environmentSchema.shape).filter((key) => key !== \"JWT_SECRET\"),\n    );\n"],
  ]));

  /* ---------------------------------------------------------- the contract */
  w("openapi/openapi.yaml", edit(read("openapi/openapi.yaml"), [
    ["  # @praxis:openapi-paths\n", `${paths}  # @praxis:openapi-paths\n`],
    ["    # @praxis:openapi-schemas\n", `${schemas}    # @praxis:openapi-schemas\n`],
    ["\n  parameters:\n", "\n  parameters:\n    OrderId:\n      name: id\n      in: path\n      required: true\n      schema:\n        type: string\n"],
    ["http://localhost:4000", "http://localhost:3000"],
  ]));

  /* ----------------------------------------------------------------- tests */
  w(".prettierignore", read(".prettierignore").trimEnd() + "\n# Written against the old code and never changed, not even in layout: praxiflow adopt compares them.\ntest/behaviour/\n");
  w("test/support/env.ts", edit(read("test/support/env.ts"), [["  // @praxis:config\n", "  JWT_SECRET: \"for-tests-only\",\n  // @praxis:config\n"]]));
  w("test/health/health.test.ts", read("test/health/health.test.ts").replace(/\(await get\((url), ("[^"]*(?:live\/|Health\/live)")\)\)\.status/g, "(await fetch(`${$1}${$2}`)).status").replace(/\$\{("[^"]*")\}/g, (_m, q) => q.slice(1, -1)));
  let http = read("test/unit/http.test.ts");
  const [from, to] = ['describe("security headers and CORS"', 'describe("errors"'].map((heading) => http.indexOf(heading));
  if (from < 0 || to < 0) throw new Error("test/unit/http.test.ts no longer has these parts");
  http = http.slice(0, from) + http.slice(to);
  http = http.replace(/      expect\(response\.status\)\.toBe\(404\);\n      expect\(await response\.json\(\)\)\.toEqual\(\{\n        error: \{ status: 404[\s\S]*?      \}\);\n/, "      expect(response.status).toBe(404);\n")
    .replace("generates one, echoes it and puts it in the error envelope", "generates one and echoes it")
    .replace(/      expect\(body\)\.toEqual\(\{\n        error: \{\n          status: 500,[\s\S]*?      \}\);\n/, '      expect(body).toEqual({ error: "internal error" });\n')
    .replace("import { buildApp, captureLogger, readError, route, withServer }", "import { buildApp, captureLogger, route, withServer }");
  w("test/unit/http.test.ts", http);
  w("test/unit/config.test.ts", edit(read("test/unit/config.test.ts"), [["expect(config.http.port).toBe(4000);", "expect(config.http.port).toBe(3000);"]]));
  w("test/integration/shutdown.test.ts", edit(read("test/integration/shutdown.test.ts"), [
    ['    expect(JSON.parse(text).error.code).toBe("route_not_found");\n', '    expect(text).toContain("Cannot POST");\n'],
    ['    const env: NodeJS.ProcessEnv = { ...process.env, DATABASE_URL: "", NODE_ENV: "test" };', '    const env: NodeJS.ProcessEnv = { ...REQUIRED_TEST_ENV, ...process.env, DATABASE_URL: "", NODE_ENV: "test" };'],
  ]));
  w("test/contract/openapi.test.ts", read("test/contract/openapi.test.ts").replace(/    for \(const path of Object\.keys\(document\.paths \?\? \{\}\)\) expect/, "    // GET /health is from before the API had a prefix.\n    const paths = Object.keys(document.paths ?? {}).filter((path) => path !== \"/health\");\n    for (const path of paths) expect"));

  /* ------------------------------------------------------ package and rest */
  const ours = JSON.parse(read("package.json")) as Record<string, any>;
  const theirs = JSON.parse(reference("package.json")) as Record<string, any>;
  for (const name of ["dotenv"]) delete ours.dependencies[name];
  for (const name of ["jest", "ts-jest", "@types/jest"]) delete ours.devDependencies[name];
  ours.scripts = { ...theirs.scripts };
  for (const field of ["dependencies", "devDependencies"]) {
    for (const [name, version] of Object.entries(theirs[field])) if (!ours.dependencies[name] && !ours.devDependencies[name]) ours[field][name] = version;
    ours[field] = Object.fromEntries(Object.entries(ours[field]).sort(([a], [b]) => (a < b ? -1 : 1)));
  }
  ours.overrides = theirs.overrides;
  w("package.json", JSON.stringify(ours, null, 2) + "\n");
  w("prisma/schema.prisma", read("prisma/schema.prisma").replace(/generator client \{\n  provider = "prisma-client"\n  output   = "\.\.\/src\/db\/client"\n\}\n\n/, "").replace("generator praxis", "generator client").trimEnd() + "\n\n// @praxis:models\n");
  w(".gitignore", "node_modules\ndist\ncoverage\n.env\nsrc/generated/\n");
  w(".env.example", reference(".env.example").replace(/^PORT=4000$/m, "PORT=3000").trimEnd() + "\nJWT_SECRET=\n");
  if (existsSync(path.join(root, "src/generated"))) rmSync(path.join(root, "src/generated"), { recursive: true });
  cpSync(path.join(fixture, "src"), path.join(root, "src"), { recursive: true });
}
