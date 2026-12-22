import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COMMAND_NAMES } from "../../src/cli/command";
import { validateConfig } from "../../src/config/schema";
import { LIFECYCLE_COMMANDS, runLifecycleCommand, SPECS } from "../../src/lifecycle/cli";
import { createMcpServer } from "../../src/mcp/server";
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
};

/**
 * Tools another slice adds: asserted only once they exist (upgrade's tool,
 * spec 10.6). Remove a name here when its tool lands.
 */
const PENDING_TOOLS: ReadonlySet<string> = new Set(["upgrade"]);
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
      for (const tool of expected) {
        if (PENDING_TOOLS.has(tool) && !names.has(tool)) continue;
        expect(names.has(tool), `praxiflow ${command} has no MCP tool ${tool}`).toBe(true);
      }
    }
  });

  it("exposes the six generators together and verify; a pending tool only once it exists", () => {
    const names = toolNames();
    // spec 10.2 and patterns 3.9: the generators (Convex's function and internal included) are exposed together.
    for (const generator of GENERATOR_TOOLS) expect(names.has(generator), generator).toBe(true);
    expect(names.has("verify")).toBe(true);
    for (const tool of PENDING_TOOLS) {
      if (!names.has(tool)) continue;
      expect(tool).toBe("upgrade");
    }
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

  async function viaCli(command: "sync" | "explain" | "status", args: string[]): Promise<unknown> {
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
});
