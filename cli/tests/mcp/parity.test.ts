import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COMMAND_NAMES } from "../../src/cli/command";
import { validateConfig } from "../../src/config/schema";
import { LIFECYCLE_COMMANDS, runLifecycleCommand, SPECS } from "../../src/lifecycle/cli";
import { createMcpServer } from "../../src/mcp/server";
import { VERIFY_FLAGS } from "../../src/verify/cliSpec";
import { cleanupScratch, generate } from "../lifecycle/helpers";

/**
 * MCP parity (spec 10.5): every CLI command that reads or changes a project
 * has an MCP tool with the same inputs and the same output.
 */

/** CLI command -> the MCP tools that do the same. */
const PARITY: Readonly<Record<string, readonly string[]>> = {
  // add <module>, and the feature generators add resource|endpoint|function|internal|job|migration.
  add: ["add_module", "add_resource", "add_endpoint", "add_function", "add_internal", "add_job", "add_migration", "add_rpc"],
  doctor: ["doctor", "doctor_fix"],
  diff: ["diff"],
  sync: ["sync"],
  explain: ["explain"],
  status: ["status"],
  verify: ["verify"],
  upgrade: ["upgrade"],
};

/** Commands that do not work on a project, and why. */
const NOT_PROJECT_COMMANDS: Readonly<Record<string, string>> = {
  client: "reads an OpenAPI file and writes a client; it never reads praxis.config.json",
  view: "a dashboard for people in the browser; agents use the JSON commands it draws from (doctor, explain, verify)",
};

const GENERATOR_TOOLS = ["add_resource", "add_endpoint", "add_function", "add_internal", "add_job", "add_migration", "add_rpc"];

let client: Client;
let tools: Array<{ name: string; inputSchema: { properties?: Record<string, unknown>; required?: string[] } }>;

beforeAll(async () => {
  const server = createMcpServer();
  client = new Client({ name: "parity-test", version: "1.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  tools = (await client.listTools()).tools as typeof tools;
});

afterAll(async () => {
  await client.close();
  await cleanupScratch();
});

const toolNames = () => new Set(tools.map((tool) => tool.name));
const camel = (flag: string) => flag.replace(/^--/, "").replace(/-([a-z])/g, (_, letter: string) => letter.toUpperCase());

describe("MCP parity", () => {
  it("has a tool for every command that reads or changes a project", () => {
    const projectCommands = [...LIFECYCLE_COMMANDS, ...COMMAND_NAMES.filter((name) => name === "verify" || name === "upgrade")]
      .filter((command) => !(command in NOT_PROJECT_COMMANDS));
    const names = toolNames();
    for (const command of new Set(projectCommands)) {
      const expected = PARITY[command];
      expect(expected, `${command} needs an entry in PARITY (or NOT_PROJECT_COMMANDS)`).toBeDefined();
      for (const tool of expected) expect(names.has(tool), `praxiflow ${command} has no MCP tool ${tool}`).toBe(true);
    }
  });

  it("exposes every generator, verify and upgrade", () => {
    const names = toolNames();
    // spec 10.2 and patterns 3.9: the generators (Convex's function and internal included) are exposed together.
    for (const generator of GENERATOR_TOOLS) expect(names.has(generator), generator).toBe(true);
    expect(names.has("verify")).toBe(true);
    expect(names.has("upgrade")).toBe(true);
  });

  /**
   * Each project command's flags, as camelCase inputs, against the tool's
   * inputs. --json is how the CLI asks for the document every tool returns;
   * the other CLI-only flags are listed with the reason.
   */
  const CLI_ONLY: Readonly<Record<string, string>> = {
    "--json": "every tool returns the JSON document",
    "--exit-code": "diff: the tool returns changed, which is what the exit code reports",
    "--fix": "doctor: the separate tool doctor_fix",
    "--no-install": "add: the tool's install input, off by default for agents because installs take minutes",
  };
  const TOOL_INPUTS: ReadonlyArray<{ command: keyof typeof SPECS; tools: string[]; positionals: string[]; omit?: string[] }> = [
    { command: "add", tools: ["add_module"], positionals: ["module"], omit: ["--fields", "--schedule", "--auth", "--kind", "--role", "--function"] },
    { command: "doctor", tools: ["doctor", "doctor_fix"], positionals: [] },
    { command: "diff", tools: ["diff"], positionals: [] },
    { command: "upgrade", tools: ["upgrade"], positionals: [] },
  ];

  it("takes the same inputs as add, doctor, diff, upgrade and verify on the command line", () => {
    for (const { command, tools: names, positionals, omit = [] } of TOOL_INPUTS) {
      const flags = Object.keys(SPECS[command].flags).filter((flag) => !(flag in CLI_ONLY) && !omit.includes(flag)).map(camel);
      const inputs = new Set(names.flatMap((name) => Object.keys(tools.find((tool) => tool.name === name)!.inputSchema.properties ?? {})));
      for (const flag of flags) expect(inputs.has(flag), `${command} ${flag}`).toBe(true);
      for (const input of inputs) {
        // install stands for --no-install.
        if (input === "install") continue;
        expect([...flags, ...positionals].includes(input), `${names.join("/")} input ${input} has no flag on praxiflow ${command}`).toBe(true);
      }
    }
    // The generator flags belong to the generator tools.
    const generatorInputs = new Set(GENERATOR_TOOLS.flatMap((name) => Object.keys(tools.find((tool) => tool.name === name)!.inputSchema.properties ?? {})));
    for (const flag of TOOL_INPUTS[0].omit!) expect(generatorInputs.has(camel(flag)), flag).toBe(true);
    const verify = tools.find((tool) => tool.name === "verify")!;
    expect(Object.keys(verify.inputSchema.properties ?? {}).sort()).toEqual(Object.keys(VERIFY_FLAGS).filter((flag) => flag !== "--json").map(camel).sort());
  });

  it("takes the same inputs as sync, explain and status on the command line", () => {
    for (const command of ["sync", "explain", "status"] as const) {
      const tool = tools.find((item) => item.name === command)!;
      const properties = Object.keys(tool.inputSchema.properties ?? {}).sort();
      const flags = Object.keys(SPECS[command].flags).filter((flag) => flag !== "--json").map(camel);
      const positionals = command === "explain" ? ["path"] : [];
      expect(properties, command).toEqual([...flags, ...positionals].sort());
      expect(tool.inputSchema.required ?? [], command).toEqual(positionals);
    }
  });
});

describe("MCP and CLI give the same output", () => {
  let project: string;

  beforeAll(async () => {
    project = await generate(validateConfig({
      schemaVersion: 4,
      name: "api",
      shape: "backend",
      packageManager: "npm",
      backend: { architecture: "server", stack: "express", auth: { provider: "none" } },
    }));
    await mkdir(path.join(project, "src/modules/orders"), { recursive: true });
    await writeFile(path.join(project, "src/modules/orders/index.ts"), "export const orders = {};\n");
  });

  async function viaCli(command: "sync" | "explain" | "status" | "doctor" | "diff" | "upgrade" | "add", args: string[]): Promise<unknown> {
    const output: string[] = [];
    try {
      await runLifecycleCommand(command, [...args, "--json"], { write: (text) => output.push(text), cwd: project });
    } catch {
      // A failure was printed as a JSON document.
    }
    return JSON.parse(output.join("\n"));
  }

  async function viaMcp(name: string, args: Record<string, unknown>): Promise<{ data: unknown; isError: boolean }> {
    const response = await client.callTool({ name, arguments: { project, ...args } });
    const text = (response.content as Array<{ text: string }>)[0].text;
    expect(response.structuredContent).toEqual(JSON.parse(text));
    return { data: JSON.parse(text), isError: response.isError === true };
  }

  it("status", async () => {
    const mcp = await viaMcp("status", {});
    expect(mcp.isError).toBe(false);
    expect(mcp.data).toEqual(await viaCli("status", []));
    expect((mcp.data as { agentFiles: { stale: string[] } }).agentFiles.stale).toEqual(["praxis.architecture.json", "AGENTS.md"]);
  });

  it("explain, for a path given relative to the project", async () => {
    const mcp = await viaMcp("explain", { path: "src/modules/orders/repository.ts" });
    expect(mcp.data).toEqual(await viaCli("explain", ["src/modules/orders/repository.ts"]));
    const outside = await viaMcp("explain", { path: "../elsewhere.ts" });
    expect(outside.isError).toBe(true);
    // MCP resolves against "project", as the CLI does with --project.
    expect(outside.data).toEqual(await viaCli("explain", ["../elsewhere.ts", "--project", project]));
  });

  it("sync, dry run then for real", async () => {
    const mcp = await viaMcp("sync", { dryRun: true });
    expect(mcp.data).toEqual(await viaCli("sync", ["--dry-run"]));
    expect((mcp.data as { files: Array<{ action: string }> }).files.some((file) => file.action === "update")).toBe(true);
    const written = await viaMcp("sync", {});
    expect((written.data as { written: boolean }).written).toBe(true);
    // Both now find nothing to do, in the same words.
    expect((await viaMcp("sync", {})).data).toEqual(await viaCli("sync", []));
  });

  it("doctor with architecture, and diff", async () => {
    const doctor = await viaMcp("doctor", { architecture: true });
    expect(doctor.data).toEqual(await viaCli("doctor", ["--architecture"]));
    const diff = await viaMcp("diff", { stat: true });
    expect(diff.data).toEqual(await viaCli("diff", ["--stat"]));
    expect(diff.data).toMatchObject({ ok: true, changed: expect.any(Boolean) });
  });

  it("add_module, as a dry run", async () => {
    const mcp = await viaMcp("add_module", { module: "sentry", dryRun: true });
    expect(mcp.isError).toBe(false);
    expect(mcp.data).toEqual(await viaCli("add", ["sentry", "--dry-run", "--no-install"]));
  });

  it("upgrade, as a dry run, and its error documents", async () => {
    // Written by a newer Praxis (the test version): both refuse, the same way.
    const newer = await viaMcp("upgrade", { dryRun: true });
    expect(newer.data).toEqual(await viaCli("upgrade", ["--dry-run"]));
    expect(newer.data).toMatchObject({ ok: false, error: { code: "project_newer" } });
    // As an older Praxis wrote it (the fingerprints stay valid: their digest is of the fingerprint file).
    const recordPath = path.join(project, "praxis.config.json");
    const record = JSON.parse(await readFile(recordPath, "utf8"));
    await writeFile(recordPath, `${JSON.stringify({ ...record, praxisVersion: "1.9.0" }, null, 2)}\n`);
    const mcp = await viaMcp("upgrade", { dryRun: true });
    expect(mcp.data).toEqual(await viaCli("upgrade", ["--dry-run"]));
    expect(mcp.data).toMatchObject({ ok: true, schemaVersion: 1, layout: "current" });
    const refused = await viaMcp("upgrade", { out: "../elsewhere" });
    expect(refused.isError).toBe(true);
    expect(refused.data).toEqual(await viaCli("upgrade", ["--out", "../elsewhere"]));
    expect(refused.data).toMatchObject({ ok: false, error: { code: "usage" } });
  });
});
