import { existsSync } from "node:fs";
import { cp } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { handOver, referenceFolder } from "../../src/adopt/handover";
import { changedCommands } from "../../src/adopt/node";
import { apiPrefixFor, ServerState as AdoptionState } from "../../src/adopt/server";
import { anchorFindings, excludeFindings, generateAll } from "../../src/adopt/stacks/express/checks";
import { handoverSteps, moveSteps } from "../../src/adopt/stacks/express/steps";
import { sha256 } from "../../src/lifecycle/fingerprints";
import { generateEndpoint } from "../../src/generators/endpoint";
import { generateResource } from "../../src/generators/resource";
import { composeServed } from "../../src/adopt/foundation";
import { validateConfig } from "../../src/config/schema";
import { runDiff } from "../../src/lifecycle/diff";
import { runDoctor } from "../../src/lifecycle/doctor";
import { runStatus } from "../../src/lifecycle/status";
import { runSync } from "../../src/lifecycle/sync";
import { runUpgrade } from "../../src/lifecycle/upgrade";
import { stubPrisma } from "../generators/helpers";
import { adoptedByHand } from "./handAdopted";
import { adopt, cleanupScratch, commit, git, read, repository, scratch, write } from "./helpers";

/*
 * Stages 3 and 4 without installing anything: the flat Express API adopted by
 * hand, given its records, must be a Praxis project to every command.
 * e2e.test.ts runs its code, praxiflow verify and the generators for real.
 */

afterAll(cleanupScratch);

describe("the flat API, adopted by hand", () => {
  let root: string;
  let state: AdoptionState;
  let records: string[];

  beforeAll(async () => {
    ({ root, state, records } = await adoptedByHand());
  }, 120_000);

  it("has its API under its own prefix, and leaves out what it has its own of", () => {
    expect(state.apiPrefix).toBe("/api");
    expect(state.exclude).toEqual(["prisma/migrations/20261221000000_idempotency_keys/", ".github/workflows/ci.yml", ".npmrc"]);
    expect(records).toEqual(expect.arrayContaining(["AGENTS.md", "docs/decisions/0001-architecture.md", "docs/decisions/0002-adopt-praxis.md", "praxis.architecture.json", "praxis.config.json", "praxis.fingerprints.json"]));
    expect(records).not.toContain(".github/workflows/ci.yml");
    // Only records and agent files: none of the project's code.
    expect(records.filter((file) => /\.(ts|js|prisma|sql)$/.test(file))).toEqual([]);
  });

  it("is a Praxis project without drift to doctor, status, sync, diff and upgrade", async () => {
    const doctor = await runDoctor({ cwd: root, architecture: true });
    expect(doctor.findings.filter((finding) => finding.severity !== "info")).toEqual([]);
    expect(doctor.fingerprints).toBe("valid");
    expect(doctor.fixes.filter((fix) => fix.status === "planned")).toEqual([]);
    const status = await runStatus({ cwd: root });
    expect(status).toMatchObject({ ok: true, architecture: { features: ["auth", "orders", "users"] } });
    expect((await runSync({ cwd: root, dryRun: true })).files.filter((file) => file.action !== "unchanged")).toEqual([]);
    expect(await runUpgrade({ cwd: root, dryRun: true })).toMatchObject({ status: "up-to-date", applied: [] });
    // Its own files show as edited, never as something Praxis may overwrite.
    const diff = await runDiff({ cwd: root, stat: true });
    expect(JSON.stringify(diff)).toContain("src/app.ts");
  }, 60_000);

  it("takes a new resource, and a new endpoint in every module it had", async () => {
    expect(await anchorFindings(root)).toEqual([]);
    const copy = path.join(await scratch(), "orders-api");
    await cp(root, copy, { recursive: true });
    await generateResource("invoices", { cwd: copy, fields: "title:string,price:int", prisma: stubPrisma() });
    for (const module of ["auth", "orders", "users"]) await generateEndpoint(module, "POST", `/${module}/{id}/archive`, { cwd: copy });
    expect(await read(copy, "openapi/openapi.yaml")).toContain("  /api/invoices/{id}:");
    // users checks its body without zod, which the new schemas need; auth has it already.
    for (const module of ["auth", "users"]) expect((await read(copy, `src/modules/${module}/schemas.ts`)).match(/import \{ z \} from "zod";/g)).toHaveLength(1);
    const doctor = await runDoctor({ cwd: copy, architecture: true });
    expect(doctor.findings.filter((finding) => finding.severity !== "info")).toEqual([]);
  }, 60_000);

  it("names the module that lacks what the generators need", async () => {
    const copy = path.join(await scratch(), "orders-api");
    await cp(root, copy, { recursive: true });
    await write(copy, { "src/modules/users/routes.ts": (await read(copy, "src/modules/users/routes.ts")).replace("// @praxis:endpoints", "") });
    expect(await anchorFindings(copy)).toMatchObject([{ rule: "adopt/generators", file: "src/modules/users", message: expect.stringContaining("@praxis:endpoints") }]);
  });

  it("asks nothing of a module that only has jobs, and still tries the ones with routes", async () => {
    const copy = path.join(await scratch(), "orders-api");
    await cp(root, copy, { recursive: true });
    await write(copy, { "src/modules/housekeeping/index.ts": 'export { createCleanupJobs } from "./jobs.js";\n', "src/modules/housekeeping/jobs.ts": "export const createCleanupJobs = () => ({ run: async () => 0 });\n" });
    expect(await anchorFindings(copy)).toEqual([]);
    expect((await generateAll(copy, stubPrisma())).findings).toEqual([]);
    expect(existsSync(path.join(copy, "src/modules/housekeeping/routes.ts"))).toBe(false);
    expect(await read(copy, "src/modules/orders/routes.ts")).toContain("praxis-adoption-trial");
    // Routes written in another file are routes: that module lacks what the generators need.
    await write(copy, { "src/modules/housekeeping/index.ts": 'import { Router } from "express";\nexport const createHousekeepingRouter = () => Router();\n' });
    expect(await anchorFindings(copy)).toMatchObject([{ rule: "adopt/generators", file: "src/modules/housekeeping" }]);
  }, 60_000);

  it("does not ask .env.example for a variable the configuration does not read", async () => {
    const copy = path.join(await scratch(), "orders-api");
    await cp(root, copy, { recursive: true });
    const drop = async (file: string, line: RegExp) => write(copy, { [file]: (await read(copy, file)).replace(line, "") });
    const missing = async () => (await runDoctor({ cwd: copy })).findings.filter((finding) => finding.code === "env-missing").map((finding) => finding.message);
    await drop(".env.example", /^RATE_LIMIT_MAX=.*\n/m);
    expect(await missing()).toEqual([expect.stringContaining("does not list RATE_LIMIT_MAX")]);
    await drop("src/config/index.ts", /^ {2}RATE_LIMIT_MAX:.*\n/m);
    await drop("src/config/index.ts", /RATE_LIMIT_MAX/g);
    expect(await missing()).toEqual([]);
  }, 60_000);

  it("does not let the exclude list cover what the commands work on", () => {
    const files = ["src/app.ts", "openapi/openapi.yaml", "Dockerfile", ".github/dependabot.yml"];
    expect(excludeFindings({ ...state, exclude: ["Dockerfile", ".github/"] }, files)).toEqual([]);
    expect(excludeFindings({ ...state, exclude: ["src/", "*.yaml"] }, files).map((finding) => finding.rule)).toEqual(["adopt/exclude", "adopt/exclude"]);
  });

  it("gives the agent a reference with an example module, under the API's prefix", async () => {
    const reference = referenceFolder(root);
    expect(await read(reference, "src/modules/examples/routes.ts")).toContain("// @praxis:endpoints");
    expect(await read(reference, "openapi/openapi.yaml")).toContain("  /api/examples:");
    const steps = moveSteps(state, reference).map((step) => step.do).join("\n");
    expect(steps).toContain("Keep the server's own timeouts");
    expect(steps).toContain("orders (GET /api/orders, POST /api/orders, GET /api/orders/:id, POST /api/orders/:id/close)");
    expect(steps).toContain("Routes outside the prefix (GET /health)");
    // What an agent could only learn from a failure.
    expect(steps).toContain("(^[a-z][a-z0-9_]*$); health, api, modules, generated are taken");
    expect(steps).toContain("Write each path in full below /api");
    expect(steps).toContain("A background worker goes to src/jobs");
    expect(steps).toContain("Express's Router() minds neither");
    const loose = { ...state, apiPrefix: "", matching: { trailingSlash: "same", letterCase: "same" } as const, routes: [{ method: "GET", path: "/health" }, { method: "GET", path: "/v1/me" }, { method: "GET", path: "/.well-known/app" }] };
    const others = moveSteps(loose, reference).map((step) => step.do).join("\n");
    expect(others).toContain("health_status (GET /health); me (GET /v1/me); well_known (GET /.well-known/app)");
    expect(others).toContain("the application does not mind a trailing slash and does not mind the letter case of a path, and the reference is written that way");
  });

  it("writes accepted answers, changed commands and tests that were left out in the decision record", async () => {
    const before = JSON.parse(await read(root, "package.json"));
    await write(root, { "package.json": JSON.stringify({ ...before, scripts: { ...before.scripts, start: "node dist/server.js" } }) });
    const commands = await changedCommands(root, { ...state, startCommit: git(root, "rev-parse", "main").trim() });
    await write(root, { "package.json": `${JSON.stringify(before, null, 2)}\n` });
    // Every one: a CI that runs npm test may run fewer tests now, and nothing else would say so.
    expect(commands.find((command) => command.name === "start")).toEqual({ name: "start", before: "node dist/index.js", after: "node dist/server.js" });
    expect(commands.map((command) => command.name)).toEqual(expect.arrayContaining(["build", "test"]));

    const copy = path.join(await scratch(), "orders-api");
    await cp(root, copy, { recursive: true });
    const accepted = [{ route: "GET /api/users", what: ["total"], reason: "Nobody reads it." }];
    const written = await handOver(copy, { ...state, accepted, testsLeftOut: ["uploads a photo"] }, undefined, commands);
    const decision = [...written].find(([file]) => file.endsWith("-adopt-praxis.md"))![1].contents.toString("utf8");
    expect(decision).toContain("## Answers that changed");
    expect(decision).toContain("- `GET /api/users`: `total`. Nobody reads it.");
    expect(decision).toContain("- `start` ran `node dist/index.js` and runs `node dist/server.js`.");
    expect(decision).toContain("## Tests that were left out");
    expect(decision).toContain("- `uploads a photo`");
    expect(await read(root, "docs/decisions/0002-adopt-praxis.md")).not.toMatch(/## (Answers|Commands|Tests) that/);
    const steps = handoverSteps({ ...state, testsLeftOut: ["uploads a photo"] }, commands).map((step) => step.do).join("\n");
    expect(steps).toContain("A host that has the old line itself must get the new one");
    expect(steps).toContain("did not run during the adoption, and run them where their services are: uploads a photo");
  }, 60_000);

  it("applies the sign-in limit when the API is at the root", async () => {
    const config = validateConfig({ schemaVersion: 4, name: "orders-api", shape: "backend", backend: { architecture: "server", stack: "express", auth: { provider: "none" } }, packageManager: "npm" });
    const app = (await composeServed(config, { apiPrefix: "" })).get("src/app.ts")!.contents.toString("utf8");
    expect(app).toContain('export const API_PREFIX = "/";');
    expect(app).toContain("export const AUTH_PREFIX = `/auth`;");
  }, 60_000);
});

it.each([
  [["/api/users", "/api/orders/:id", "/health"], "/api"],
  [["/api/v2/users", "/api/v2/orders", "/healthz"], "/api/v2"],
  [["/api/users", "/webhooks/stripe"], ""],
  [["/users", "/orders"], ""],
  [["/health"], ""],
])("the prefix of %j is %j", (paths, prefix) => {
  expect(apiPrefixFor(paths.map((item) => ({ path: item })))).toBe(prefix);
});

it("stage 3 stops before running anything when the old entry stays, the start changed or too much is excluded", async () => {
  const root = await repository();
  await adopt(root);
  const state = JSON.parse(await read(root, "praxis.adoption.json"));
  Object.assign(state, { stage: "move", behaviour: {}, exclude: ["src/"], started: { start: "npm run start", portVariable: "PORT", port: 3000, environment: [] } });
  state.environment.JWT_SECRET = "now needed";
  const answers = '{"$comment":"","answers":{},"paths":{}}\n';
  state.answers = sha256(answers);
  await write(root, { "praxis.adoption.answers.json": answers, "praxis.adoption.json": `${JSON.stringify(state, null, 2)}\n` });
  commit(root);
  const { data, exitCode } = await adopt(root, "--next");
  expect(exitCode).toBe(1);
  expect(data.stage).toBe("move");
  expect([...new Set(data.findings.map((finding: { rule: string }) => finding.rule))]).toEqual(["adopt/exclude", "adopt/entry-left", "adopt/start-changed"]);
  expect(existsSync(referenceFolder(root))).toBe(true);
  expect(data.notes[0]).toContain(referenceFolder(root));
}, 60_000);

it("refuses an application that builds its database address from parts", async () => {
  const root = await repository({ "src/db.ts": 'export const url = `postgresql://${process.env.DB_USER}@${process.env.DB_HOST}/orders`;\n' });
  const { data } = await adopt(root, "--check");
  expect(data.blockers).toMatchObject([{ code: "database-parts", message: expect.stringContaining("DB_HOST") }]);
});
