import { readFileSync } from "node:fs";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import Ajv from "ajv";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { optionsCatalog } from "../../src/cli/catalog";
import { COMMAND_NAMES, SCHEMA_OUTPUTS } from "../../src/cli/command";
import { errorDocument } from "../../src/cli/output";
import { COMMAND_SCHEMA_OUTPUTS, buildCommandSchema, formatCommandSchema } from "../../src/cli/outputSchemas";
import { planProject } from "../../src/cli/project";
import { proposeConfig } from "../../src/cli/propose";
import { runCli } from "../../src/cli/run";
import { validateConfig } from "../../src/config/schema";
import { runLifecycleCommand, SPECS } from "../../src/lifecycle/cli";
import { runUpgrade } from "../../src/lifecycle/upgrade";
import { cleanupScratch, flowConfig, generate, scratch, VERSION } from "../lifecycle/helpers";

/*
 * Spec 11.3: the --json output of every command has a versioned, documented
 * JSON Schema (praxiflow schema --output <command>), and the real outputs
 * validate against it, failures included.
 */

const cliRoot = path.resolve(__dirname, "../..");
const ajv = new Ajv({ allErrors: true, strict: true, strictTypes: false, strictRequired: false, allowUnionTypes: true });

function validator(name: (typeof COMMAND_SCHEMA_OUTPUTS)[number]) {
  return ajv.compile(buildCommandSchema(name));
}

function expectValid(name: (typeof COMMAND_SCHEMA_OUTPUTS)[number], document: unknown): void {
  const validate = validator(name);
  const ok = validate(JSON.parse(JSON.stringify(document)));
  expect(ok, `${name}: ${JSON.stringify(validate.errors, null, 2)}`).toBe(true);
}

afterAll(cleanupScratch);

describe("every command's --json output has a schema", () => {
  /** Each command that takes --json, and the schema outputs that describe it. */
  const OUTPUTS: Readonly<Record<string, readonly string[]>> = {
    create: ["create", "config"],
    options: ["options"],
    propose: ["propose"],
    add: ["add", "add-resource", "add-endpoint", "add-function", "add-internal", "add-job", "add-migration", "add-rpc"],
    doctor: ["doctor"],
    diff: ["diff"],
    upgrade: ["upgrade"],
    verify: ["verify"],
    sync: ["sync"],
    explain: ["explain"],
    status: ["status"],
    templates: ["templates"],
    feature: ["feature"],
    adopt: ["adopt"],
    // Prints a JSON Schema already; --json changes nothing.
    schema: ["config"],
  };
  /** Commands without --json, and why. */
  const NO_JSON: Readonly<Record<string, string>> = {
    help: "prints help text",
    mcp: "speaks the MCP protocol on stdio",
    client: "writes a TypeScript file and prints one line",
    completion: "prints a shell script",
    view: "serves a dashboard for people; it has no --json",
  };

  it("names a schema for every command, and every schema exists", () => {
    for (const command of COMMAND_NAMES) {
      if (command in NO_JSON) continue;
      expect(OUTPUTS[command], `${command} needs a schema (or an entry in NO_JSON)`).toBeDefined();
      for (const output of OUTPUTS[command]) expect(SCHEMA_OUTPUTS, `${command}: ${output}`).toContain(output);
    }
    // The lifecycle commands that take --json say so in their flags.
    for (const [command, spec] of Object.entries(SPECS)) {
      if (command in NO_JSON) continue;
      expect(Object.keys(spec.flags), command).toContain("--json");
    }
  });

  it.each(COMMAND_SCHEMA_OUTPUTS)("%s: committed, printed by praxiflow schema --output, valid draft-07 and versioned", async (name) => {
    expect(readFileSync(path.join(cliRoot, "schema", `${name}.schema.json`), "utf8")).toBe(formatCommandSchema(name));
    let printed = "";
    await runCli(["schema", "--output", name], { create: async () => undefined, write: (text) => { printed = text; } });
    expect(`${printed}\n`).toBe(formatCommandSchema(name));
    const schema = buildCommandSchema(name);
    expect(ajv.validateSchema(schema)).toBe(true);
    expect(schema.title).toMatch(/format version \d+/);
    expect(schema.$comment).toMatch(/format version \d+/);
  });

  it.each(SCHEMA_OUTPUTS)("praxiflow schema --output %s prints a valid JSON Schema", async (name) => {
    let printed = "";
    await runCli(["schema", "--output", name], { create: async () => undefined, write: (text) => { printed = text; } });
    expect(ajv.validateSchema(JSON.parse(printed))).toBe(true);
  });
});

describe("real outputs validate against their schemas", () => {
  let project: string;

  beforeAll(async () => {
    project = await generate(flowConfig({ name: "shop" }));
  });

  async function json(command: Parameters<typeof runLifecycleCommand>[0], args: string[], cwd = project): Promise<unknown> {
    const output: string[] = [];
    try {
      await runLifecycleCommand(command, [...args, "--json"], { write: (text) => output.push(text), cwd, praxisVersion: VERSION });
    } catch {
      // A failure was printed as one JSON document.
    }
    return JSON.parse(output.join("\n"));
  }

  it("options", () => {
    expectValid("options", optionsCatalog());
  });

  it("propose, server and serverless", () => {
    for (const description of ["a booking site where clients log in", "a Supabase backend for a todo app", "a minimal django api", "something"]) {
      expectValid("propose", { ok: true, ...proposeConfig(description) });
    }
    expectValid("propose", errorDocument(new Error("praxiflow propose needs a description")));
  });

  it("create --dry-run, and its failure", async () => {
    const plan = await planProject(validateConfig({ schemaVersion: 4, name: "site", shape: "frontend", frontend: { framework: "astro" }, packageManager: "npm" }), { cwd: await scratch() });
    expectValid("create", { ok: true, dryRun: true, ...plan });
    expectValid("create", errorDocument(Object.assign(new Error("/tmp/site already exists"), { exitCode: 4 })));
  });

  it("add <module>: a dry run, and an unknown module", async () => {
    expectValid("add", await json("add", ["sentry", "--dry-run", "--no-install"]));
    const unknown = await json("add", ["no.such-module", "--no-install"]);
    expect(unknown).toMatchObject({ ok: false });
    expectValid("add", unknown);
  });

  it("doctor, with --architecture, and outside a project", async () => {
    expectValid("doctor", await json("doctor", []));
    expectValid("doctor", await json("doctor", ["--architecture"]));
    // Outside a project doctor still reports: one config-missing finding.
    const outside = await json("doctor", [], await scratch());
    expect(outside).toMatchObject({ ok: false, findings: [expect.objectContaining({ code: "config-missing" })] });
    expectValid("doctor", outside);
    expectValid("doctor", await json("doctor", ["--bogus"]));
  });

  it("diff, after a change", async () => {
    await writeFile(path.join(project, "src/extra.ts"), "export const extra = 1;\n");
    const diff = await json("diff", []);
    expect(diff).toMatchObject({ ok: true, changed: true });
    expectValid("diff", diff);
  });

  it("upgrade in each state", async () => {
    // Up to date.
    expectValid("upgrade", await json("upgrade", []));
    // An older Praxis wrote it.
    const recordPath = path.join(project, "praxis.config.json");
    const record = JSON.parse(await readFile(recordPath, "utf8"));
    await writeFile(recordPath, `${JSON.stringify({ ...record, praxisVersion: "9.0.0" }, null, 2)}\n`);
    expectValid("upgrade", await json("upgrade", ["--dry-run"]));
    // A 1.x Express layout.
    await mkdir(path.join(project, "src/lib"), { recursive: true });
    await writeFile(path.join(project, "src/lib/env.ts"), "export const port = 4000;\n");
    const { rm } = await import("node:fs/promises");
    await rm(path.join(project, "src/platform"), { recursive: true });
    const legacy = await runUpgrade({ cwd: project, praxisVersion: VERSION });
    expect(legacy.status).toBe("layout-changed");
    expectValid("upgrade", legacy);
    // Refused.
    expectValid("upgrade", await json("upgrade", ["--project", project], await scratch()));
    const newer = await json("upgrade", [], project);
    expectValid("upgrade", newer);
  });
});
