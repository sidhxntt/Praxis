import { mkdirSync, readFileSync } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import Ajv from "ajv";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { runCli } from "../../src/cli/run";
import { praxisVersion } from "../../src/config/record";
import { validateConfig } from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";
import { runVerifyCommand } from "../../src/verify/command";
import { formatHuman, formatJson, useColor } from "../../src/verify/format";
import { loadVerifyProject } from "../../src/verify/project";
import { runVerify } from "../../src/verify/runner";
import { buildVerifySchema, formatVerifySchema, VERIFY_OUTPUT_VERSION } from "../../src/verify/schema";
import { allTools, fakeHttp, fakeRunner } from "./helpers";

const cliRoot = path.resolve(__dirname, "../..");
const ajv = new Ajv({ allErrors: true, strict: true, allowUnionTypes: true });
const validate = ajv.compile(buildVerifySchema());

let root: string;
let project: string;

beforeAll(async () => {
  root = await mkdtemp(path.join(os.tmpdir(), "praxis-verify-output-"));
  // A project as Praxis writes it today: Express with PostgreSQL and JWT auth.
  project = await generateProject(
    validateConfig({
      schemaVersion: 3,
      name: "shop",
      projectType: "backend",
      language: "typescript",
      backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "none" },
      deployment: [],
      packageManager: "npm",
      installDependencies: false,
      initializeGit: false,
    }),
    { cwd: root },
  );
  mkdirSync(path.join(project, "node_modules"));
});

afterAll(async () => {
  await rm(root, { recursive: true, force: true });
});

/** Durations and the running version vary; snapshots compare the rest. */
function stripTimings(text: string): string {
  return text
    .replace(/\d+(\.\d)?s\b/g, "<t>")
    .replace(/"durationMs": \d+/g, "\"durationMs\": 0")
    .replace(new RegExp(praxisVersion().replace(/\./g, "\\."), "g"), "<version>");
}

// The commands come from the project's praxis.architecture.json. The fake matches by
// prefix, so the scripts whose names extend another's are listed first and pass.
const failingRunner = () => fakeRunner({
  "npm run lint:architecture": { code: 0, output: "" },
  "npm run test:integration": { code: 0, output: "" },
  "npm run lint": {
    code: 1,
    output: `\n${"PROJECT"}/src/server.ts\n  92:7  error  'unusedThing' is assigned a value but never used  @typescript-eslint/no-unused-vars\n\n✖ 1 problem (1 error, 0 warnings)\n`,
  },
  "npm run typecheck": { code: 2, output: "src/server.ts(92,7): error TS2322: Type 'string' is not assignable to type 'number'.\n" },
  "npm run test": { code: 1, output: " FAIL  test/health.test.ts > GET /health > responds 200\nAssertionError: expected 500 to be 200\n" },
});

// The integration tests' database is given, so no Compose PostgreSQL is started.
const testEnv = { PRAXIS_VERIFY_DATABASE_URL: "postgresql://app:app@127.0.0.1:5432/app" };

async function verify(options: { fast?: boolean; runner?: ReturnType<typeof fakeRunner> } = {}) {
  const runner = options.runner ?? fakeRunner();
  return runVerify({
    project: loadVerifyProject(project),
    praxisVersion: praxisVersion(),
    fast: options.fast ?? true,
    // ESLint names files by absolute path: put the project's in.
    run: async (spec, runOptions) => {
      const result = await runner(spec, runOptions);
      return { ...result, output: result.output.replace(/PROJECT/g, project) };
    },
    httpGet: fakeHttp(),
    env: testEnv,
    findExecutable: allTools,
    now: () => 0,
    signals: { on: vi.fn(), off: vi.fn(), exit: vi.fn() },
  });
}

describe("verify's human output", () => {
  it("is calm when every step passes, and ends with the notes' fixes", async () => {
    const run = await verify();
    const text = formatHuman(run, { color: false, praxisVersion: praxisVersion() });
    // No ANSI codes without colour, and no line longer than a terminal needs for the step list.
    expect(text).not.toMatch(/\u001b\[/);
    await expect(stripTimings(text)).toMatchFileSnapshot("__snapshots__/human-passing.txt");
  });

  it("lists each problem with its location and rule, and ends with the fix for each", async () => {
    const run = await verify({ runner: failingRunner() });
    const text = formatHuman(run, { color: false, praxisVersion: praxisVersion() });
    await expect(stripTimings(text)).toMatchFileSnapshot("__snapshots__/human-failing.txt");
    const lines = text.trimEnd().split("\n");
    // The last line is the fix for the last finding.
    expect(lines[lines.length - 1]).toMatch(/^ {5}Fix: /);
    expect(lines.filter((line) => line.trim().startsWith("Fix: "))).toHaveLength(3);
  });

  it("uses colour only for meaning, and only at a terminal without NO_COLOR", async () => {
    const run = await verify({ runner: failingRunner() });
    const text = formatHuman(run, { color: true, praxisVersion: praxisVersion() });
    // Every coloured span is a mark or a status: ✓, ✗, · or the problem and note counts.
    // (Headings and "Fix:" are bold, which is weight, not colour.)
    const coloured = [...text.matchAll(/\u001b\[3\dm([^\u001b]*)\u001b\[\d+m/g)].map((match) => match[1]);
    expect(coloured.length).toBeGreaterThan(0);
    for (const span of coloured) expect(span).toMatch(/^(✓|✗|·|\d+ (problems?|notes?)|[✓✗] .+\.)$/);
    expect(useColor({ isTTY: true }, {})).toBe(true);
    expect(useColor({ isTTY: true }, { NO_COLOR: "1" })).toBe(false);
    expect(useColor({ isTTY: true }, { TERM: "dumb" })).toBe(false);
    expect(useColor({ isTTY: false }, {})).toBe(false);
  });
});

describe("verify --json", () => {
  it("prints exactly { ok, steps } and matches its snapshot", async () => {
    const passing = JSON.parse(formatJson((await verify()).report));
    expect(Object.keys(passing)).toEqual(["ok", "steps"]);
    for (const step of passing.steps) expect(Object.keys(step)).toEqual(["id", "ok", "durationMs", "findings"]);
    const failing = formatJson((await verify({ runner: failingRunner() })).report);
    await expect(stripTimings(failing).replace(new RegExp(project, "g"), "<project>")).toMatchFileSnapshot("__snapshots__/json-failing.json");
  });

  it("validates against its versioned JSON Schema, passing and failing, with and without --fast", async () => {
    for (const run of [await verify(), await verify({ runner: failingRunner() }), await verify({ fast: false })]) {
      const document = JSON.parse(formatJson(run.report));
      expect(validate(document), JSON.stringify(validate.errors)).toBe(true);
    }
    expect(validate({ ok: false, error: { code: "missing_tools", message: "required tools are missing" } })).toBe(true);
    expect(validate({ ok: true, steps: [{ id: "lint", ok: true, durationMs: 0, findings: [] }] })).toBe(false);
    expect(validate({ ok: true, steps: [], extra: 1 })).toBe(false);
    expect(buildVerifySchema().title).toContain(`format version ${VERIFY_OUTPUT_VERSION}`);
  });

  it("is what the command prints, with exit code 1 on problems", async () => {
    const write = vi.fn();
    const code = await runVerifyCommand({ kind: "verify", fast: true, json: true, help: false }, {
      write,
      cwd: path.join(project, "src"),
      praxisVersion: praxisVersion(),
      run: failingRunner(),
      env: testEnv,
      findExecutable: allTools,
      signals: { on: vi.fn(), off: vi.fn(), exit: vi.fn() },
    });
    expect(code).toBe(1);
    expect(write).toHaveBeenCalledOnce();
    expect(validate(JSON.parse(write.mock.calls[0][0]))).toBe(true);
  });
});

describe("praxiflow schema --output verify", () => {
  it("prints the schema committed at cli/schema/verify.schema.json", async () => {
    const committed = readFileSync(path.join(cliRoot, "schema", "verify.schema.json"), "utf8");
    expect(committed).toBe(formatVerifySchema());
    const write = vi.fn();
    await runCli(["schema", "--output", "verify"], { create: vi.fn(), write });
    expect(`${write.mock.calls[0][0]}\n`).toBe(formatVerifySchema());
    await runCli(["schema", "--output=config"], { create: vi.fn(), write });
    expect(JSON.parse(write.mock.calls[1][0]).title).toBe("Praxis configuration (praxis.config.json)");
  });
});
