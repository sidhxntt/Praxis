import { existsSync } from "node:fs";
import { cp } from "node:fs/promises";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { detect } from "../../src/adopt/detect";
import { planFoundation } from "../../src/adopt/foundation";
import { anchorFindings, apiPrefixFor, excludeFindings, handOver, moveSteps, proposedExclude, referenceFolder, writeReference } from "../../src/adopt/handover";
import { AdoptionState, newState } from "../../src/adopt/stages";
import { validateConfig } from "../../src/config/schema";
import { generateEndpoint } from "../../src/generators/endpoint";
import { generateResource } from "../../src/generators/resource";
import { runDiff } from "../../src/lifecycle/diff";
import { runDoctor } from "../../src/lifecycle/doctor";
import { runStatus } from "../../src/lifecycle/status";
import { runSync } from "../../src/lifecycle/sync";
import { runUpgrade } from "../../src/lifecycle/upgrade";
import { stubPrisma } from "../generators/helpers";
import { moveCode } from "./handAdopted";
import { adopt, cleanupScratch, commit, read, repository, scratch, write } from "./helpers";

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
    root = await repository();
    const { detected } = await detect(root);
    const config = { schemaVersion: 4, name: "orders-api", shape: "backend", backend: { architecture: "server", stack: "express", auth: { provider: "none" } }, packageManager: "npm" };
    state = newState(detected!, config, "0123456789abcdef", "2.5.1");
    const plan = await planFoundation(root, validateConfig(config), detected!, state);
    await write(root, Object.fromEntries([...plan.files].map(([file, { contents }]) => [file, contents.toString("utf8")])));
    await write(root, { "prisma/schema.prisma": `${await read(root, "prisma/schema.prisma")}\n${plan.schema}\n` });
    state = { ...state, stage: "move", exclude: proposedExclude(detected!, plan.tree) };
    moveCode(root, await writeReference(root, state));
    records = [...(await handOver(root, state)).keys()].sort();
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
    expect(steps).toContain("orders (GET /api/orders, POST /api/orders, GET /api/orders/:id, POST /api/orders/:id/close)");
    expect(steps).toContain("Routes outside the prefix (GET /health)");
  });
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
  await write(root, { "praxis.adoption.json": `${JSON.stringify(state, null, 2)}\n` });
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
