import { cp, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import Ajv from "ajv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildCommandSchema } from "../../src/cli/outputSchemas";
import { validateConfig } from "../../src/config/schema";
import { addModule, AddConflictError } from "../../src/lifecycle/add";
import { runLifecycleCommand } from "../../src/lifecycle/cli";
import { runDoctor } from "../../src/lifecycle/doctor";
import { fingerprintsDigest, sha256 } from "../../src/lifecycle/fingerprints";
import { displayModuleId, modulesAddableTo } from "../../src/lifecycle/modules";
import { runUpgrade } from "../../src/lifecycle/upgrade";
import { adoptedByHand } from "./handAdopted";
import { cleanupScratch, read, scratch, snapshot, write } from "./helpers";

/*
 * What an adopted project does next: praxiflow add on the flat Express API
 * adopted by hand, whose src/app.ts, config and contract test say in their own
 * words what a module's patches look for, and praxiflow upgrade.
 */

afterAll(cleanupScratch);

const validate = new Ajv({ allErrors: true, strict: true, strictTypes: false, strictRequired: false, allowUnionTypes: true })
  .compile(buildCommandSchema("add"));

async function add(cwd: string, ...args: string[]) {
  const output: string[] = [];
  const code = await runLifecycleCommand("add", [...args, "--no-install", "--json"], { cwd, write: (text: string) => { output.push(text); } } as Parameters<typeof runLifecycleCommand>[2]);
  const data = JSON.parse(output[0]);
  expect(validate(data), JSON.stringify(validate.errors)).toBe(true);
  return { code, data };
}

const errors = async (cwd: string) => (await runDoctor({ cwd })).findings.filter((finding) => finding.severity === "error");

describe("an adopted project", () => {
  let adopted: string;
  const copy = async () => {
    const root = path.join(await scratch(), "orders-api");
    await cp(adopted, root, { recursive: true });
    return root;
  };
  const edit = async (root: string, file: string, from: string, to: string) => {
    const text = await read(root, file);
    expect(text.split(from), `${file}: ${from}`).toHaveLength(2);
    await write(root, { [file]: text.replace(from, () => to) });
  };

  beforeAll(async () => { adopted = (await adoptedByHand()).root; }, 120_000);

  it("takes every module add lists, with a step for each change it cannot make, or says why it keeps its own sign-in", async () => {
    const config = validateConfig(JSON.parse(await read(adopted, "praxis.config.json")));
    const modules = modulesAddableTo(config);
    expect(modules.length).toBeGreaterThan(30);
    const before = await snapshot(adopted);
    const steps: Record<string, string[]> = {};
    for (const { id, needsCloud } of modules) {
      const run = addModule(id, { cwd: adopted, install: false, dryRun: true, ...(needsCloud ? { cloud: "aws" } : {}) });
      if (/^auth\.(self-hosted|clerk|supabase)$/.test(id)) {
        await expect(run, id).rejects.toThrow(/signs people in with its own code \(src\/modules\/auth\)[\s\S]*Keep yours[\s\S]*praxiflow feature jwt-auth/);
        continue;
      }
      const result = await run;
      expect(result.status, id).toBe("dry-run");
      for (const step of result.steps) expect(step.code.trim(), id).not.toBe("");
      if (result.steps.length > 0) steps[displayModuleId(id)] = result.steps.map((step) => step.file);
    }
    expect(steps).toEqual({
      "capability.redis-cache": ["test/integration/cache.test.ts"],
      "capability.background-jobs": ["test/integration/cache.test.ts"],
      "capability.scheduled-jobs": ["test/integration/cache.test.ts"],
      "capability.email-tasks": ["test/integration/cache.test.ts"],
      "capability.realtime": ["test/contract/openapi.test.ts", "test/integration/cache.test.ts"],
      "capability.sentry": ["src/app.ts", "src/config/index.ts"],
      "capability.prometheus": ["test/contract/openapi.test.ts"],
      "capability.synthetic-monitoring": ["test/contract/openapi.test.ts"],
      "capability.opentelemetry": ["src/config/index.ts"],
      "capability.compliance-audit": ["src/config/index.ts", "test/unit/audit.test.ts", "test/unit/audit.test.ts"],
    });
    expect(await snapshot(adopted)).toEqual(before);
  }, 300_000);

  it("is not complete until its steps are done: exit code 1, ok false, and doctor reports each one", async () => {
    const root = await copy();
    const { code, data } = await add(root, "sentry");
    expect(code).toBe(1);
    expect(data).toMatchObject({ ok: false, status: "incomplete", steps: [{ file: "src/app.ts", module: "capability.sentry" }, { file: "src/config/index.ts" }] });
    expect(data.nextSteps[0]).toMatch(/^Do the 2 steps/);
    expect(data.steps[0].code).toContain("app.use(reportServerErrors());");
    // Everything that has one place is written.
    expect(await read(root, "src/app.ts")).toContain('import { reportServerErrors } from "./http/middleware/error-reporting.js";');
    expect(await read(root, "src/server.ts")).toContain("createSentry(config.sentry, logger)");

    const left = async () => (await errors(root)).map(({ code, file, message }) => `${code} ${file} ${message}`);
    expect(await left()).toEqual([
      expect.stringMatching(/^wiring-missing src\/config\/index\.ts capability\.sentry is not complete/),
      expect.stringMatching(/^wiring-missing src\/app\.ts capability\.sentry is not complete/),
    ]);
    // The import alone is not the change.
    await edit(root, "src/config/index.ts", "  return config;\n}\n", `  if (isProduction && config.sentry.dsn?.startsWith("http://")) throw new ConfigError("SENTRY_DSN", "needs https");\n  return config;\n}\n`);
    expect(await left()).toEqual([expect.stringMatching(/^wiring-missing src\/app\.ts/)]);
    await edit(root, "src/app.ts", "  app.use(apiErrorHandler(", "  app.use(reportServerErrors());\n  app.use(apiErrorHandler(");
    expect(await left()).toEqual([]);
  }, 120_000);

  it("asks for the test of rate limits it does not have to go", async () => {
    const root = await copy();
    const { data } = await add(root, "capability.redis-cache");
    expect(data.status).toBe("incomplete");
    const [step] = data.steps;
    expect(step.do).toContain("This API has no rate limits");
    expect((await errors(root)).map((finding) => finding.file)).toEqual(["test/integration/cache.test.ts"]);
    await edit(root, "test/integration/cache.test.ts", `${step.code}\n`, "");
    expect(await errors(root)).toEqual([]);
  }, 120_000);

  it("reads Mailpit at Mailpit's own path, not under the API's prefix", async () => {
    const root = await copy();
    await add(root, "capability.email-tasks");
    expect(await read(root, "test/integration/email.test.ts")).toContain("${process.env.MAILPIT_URL}/api/v1/search");
  }, 60_000);

  it("changes nothing when a file of its own is where a module writes", async () => {
    const root = await copy();
    await write(root, { "src/platform/cache.ts": "export const cache = new Map();\n", "src/platform/metrics.ts": "export const metrics = {};\n" });
    const before = await snapshot(root);
    const refused = addModule("capability.redis-cache", { cwd: root, install: false });
    await expect(refused).rejects.toBeInstanceOf(AddConflictError);
    await expect(refused).rejects.toThrow("This project has a cache of its own (src/platform/cache.ts). capability.redis-cache would run Praxis's beside it, two for one job. Keep yours");
    await expect(refused).rejects.toThrow("praxiflow feature redis-cache --stack express --out <new folder>");
    // The file that is in the way belongs to the module this one brings along.
    await expect(addModule("synthetic-monitoring", { cwd: root, install: false })).rejects.toThrow(/has metrics of its own \(src\/platform\/metrics\.ts\)\. capability\.synthetic-monitoring [\s\S]*praxiflow feature prometheus --stack/);
    expect(await snapshot(root)).toEqual(before);
  }, 60_000);

  it("wires services into a Compose file with names of its own", async () => {
    const root = await copy();
    // As a project that kept its own Compose file has it: another database service and password, a shell image, no volumes.
    const compose = (await read(root, "docker-compose.yml"))
      .replace("      # @praxis:api-environment", "      JWT_SECRET: ${JWT_SECRET:-local-only}\n      # @praxis:api-environment")
      .replace(/^ {2}postgres:$/m, "  db:")
      .replace(/^ {6}postgres:$/gm, "      db:")
      .replace(/postgresql:\/\/app:app@postgres:5432\/app/g, "postgresql://orders:sekrit@db:5432/orders")
      .replace(/^ {4}volumes:\n {6}- postgres-data.*\n/m, "")
      .replace(/^volumes:\n {2}postgres-data:\n/m, "");
    expect(compose).not.toContain("postgres-data");
    const dockerfile = await read(root, "Dockerfile");
    await write(root, { "docker-compose.yml": compose, Dockerfile: dockerfile.replace(/^FROM gcr\.io\/distroless\S*/m, "FROM node:24-alpine").replace(/distroless/g, "alpine") });

    for (const module of ["capability.scheduled-jobs", "capability.email-tasks", "capability.object-storage"]) {
      const { data } = await add(root, module);
      expect(data.steps.filter((step: { file: string }) => step.file === "docker-compose.yml"), module).toEqual([]);
    }
    const text = await read(root, "docker-compose.yml");
    const worker = /^ {2}worker:\n(?: {4}.*\n)+/m.exec(text)![0];
    expect(worker).toContain("DATABASE_URL: postgresql://orders:sekrit@db:5432/orders");
    expect(worker).toContain('entrypoint: ["node", "dist/jobs/worker.js"]');
    expect(worker).toContain("SMTP_HOST: mailpit");
    // The variables a later module brings reach the services written before it.
    expect(worker).toContain("S3_ENDPOINT: http://object-storage:7070");
    expect(/^ {2}scheduler:\n(?: {4}.*\n)+/m.exec(text)![0]).toContain("S3_ENDPOINT: http://object-storage:7070");
    // Secrets the API was given are the worker's too.
    expect(worker).toContain("JWT_SECRET:");
    expect(text).toMatch(/^volumes:\n(?: {2}[\w-]+:\n)+/m);
    expect(text).not.toMatch(/@postgres:|^ {6}postgres:/m);
    const compose2 = (await errors(root)).filter((finding) => finding.file === "docker-compose.yml");
    expect(compose2).toEqual([]);
    // Taking a variable out again is seen.
    await write(root, { "docker-compose.yml": text.replace(/^ {6}REDIS_URL: .*\n/gm, "") });
    expect((await errors(root)).some((finding) => finding.file === "docker-compose.yml")).toBe(true);
  }, 180_000);

  it("follows an older foundation: untouched files are updated, edited and excluded ones left", async () => {
    const root = await copy();
    // As an older Praxis would have left it: one file it wrote differently, and a version of its own.
    const untouched = "src/http/middleware/request-id.ts";
    const current = await read(root, untouched);
    const older = `// An older foundation wrote this line.\n${current}`;
    const prints = JSON.parse(await read(root, "praxis.fingerprints.json"));
    prints.files[untouched] = sha256(Buffer.from(older));
    prints.files["src/app.ts"] = "0".repeat(64);
    prints.praxisVersion = "2.5.0";
    const printsText = `${JSON.stringify(prints, null, 2)}\n`;
    const config = JSON.parse(await read(root, "praxis.config.json"));
    await write(root, {
      [untouched]: older,
      "praxis.fingerprints.json": printsText,
      "praxis.config.json": `${JSON.stringify({ ...config, praxisVersion: "2.5.0", fingerprints: fingerprintsDigest(printsText) }, null, 2)}\n`,
    });
    const before = await snapshot(root);
    const report = await runUpgrade({ cwd: root, praxisVersion: "2.5.1" });
    expect(report.status).toBe("upgraded");
    expect(report.applied.map((change) => change.path)).toContain(untouched);
    expect(await read(root, untouched)).toBe(current);
    const after = await snapshot(root);
    const changed = Object.keys(after).filter((file) => after[file] !== before[file]);
    // Its own code, and what it has its own version of, stay as they are.
    expect(changed.filter((file) => /\.(ts|js|sql|prisma)$/.test(file))).toEqual([untouched]);
    expect(changed).not.toContain(".github/workflows/ci.yml");
    expect(after[".npmrc"]).toBe(before[".npmrc"]);
    expect(report.manual.map((item) => item.path)).toContain("src/app.ts");
    expect(await errors(root)).toEqual([]);
  }, 120_000);
});

describe("what add never does", () => {
  it("overwrites a line of the project's own", async () => {
    const { root } = await adoptedByHand();
    const own = await readFile(path.join(root, "src/app.ts"), "utf8");
    await writeFile(path.join(root, "src/app.ts"), own);
    await addModule("sentry", { cwd: root, install: false });
    const lines = new Set((await read(root, "src/app.ts")).split("\n"));
    expect(own.split("\n").filter((line) => !lines.has(line))).toEqual([]);
  }, 120_000);
});
