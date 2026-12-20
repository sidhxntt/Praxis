import { ChildProcessWithoutNullStreams, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { buildCli, BuiltCli } from "../helpers/builtCli";

/**
 * `praxiflow mcp` end to end: the real CLI process, driven by a scripted
 * JSON-RPC client over stdio with newline-delimited messages, as MCP clients
 * such as Claude Code talk to it. No SDK on the client side.
 */

interface RpcResponse {
  jsonrpc: "2.0";
  id?: number;
  result?: Record<string, any>;
  error?: { code: number; message: string };
}

class ScriptedClient {
  private buffer = "";
  private nextId = 1;
  private readonly waiting = new Map<number, (response: RpcResponse) => void>();
  readonly stdoutLines: string[] = [];
  stderr = "";

  constructor(private readonly child: ChildProcessWithoutNullStreams) {
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      this.buffer += chunk;
      let newline: number;
      while ((newline = this.buffer.indexOf("\n")) >= 0) {
        const line = this.buffer.slice(0, newline);
        this.buffer = this.buffer.slice(newline + 1);
        if (!line.trim()) continue;
        this.stdoutLines.push(line);
        const message = JSON.parse(line) as RpcResponse;
        if (message.id !== undefined) this.waiting.get(message.id)?.(message);
      }
    });
    child.stderr.on("data", (chunk: Buffer) => { this.stderr += chunk.toString(); });
  }

  request(method: string, params: Record<string, unknown> = {}): Promise<RpcResponse> {
    const id = this.nextId++;
    const response = new Promise<RpcResponse>((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`No response to ${method}. stderr: ${this.stderr}`)), 30_000);
      this.waiting.set(id, (message) => {
        clearTimeout(timer);
        resolve(message);
      });
    });
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    return response;
  }

  notify(method: string, params: Record<string, unknown> = {}): void {
    this.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method, params })}\n`);
  }

  async call(name: string, args: Record<string, unknown> = {}): Promise<{ data: any; isError: boolean }> {
    const response = await this.request("tools/call", { name, arguments: args });
    if (response.error) throw new Error(`${name}: ${response.error.message}`);
    const result = response.result!;
    const text = result.content[0].text as string;
    return { data: JSON.parse(text), isError: result.isError === true };
  }
}

describe("praxiflow mcp", () => {
  let cli: BuiltCli;
  let workspace: string;
  let child: ChildProcessWithoutNullStreams;
  let client: ScriptedClient;

  beforeAll(async () => {
    cli = buildCli();
    // The server reports real paths (process.cwd() resolves symlinks such as /var -> /private/var).
    workspace = realpathSync(mkdtempSync(path.join(os.tmpdir(), "praxis-mcp-")));
    child = spawn(process.execPath, [cli.entry, "mcp"], { cwd: workspace, stdio: "pipe" });
    client = new ScriptedClient(child);
  }, 120_000);

  afterAll(() => {
    child?.kill();
    cli?.cleanup();
    if (workspace) rmSync(workspace, { recursive: true, force: true });
  });

  it("initializes and lists the five tools", async () => {
    const init = await client.request("initialize", {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "scripted-test-client", version: "1.0.0" },
    });
    expect(init.result).toMatchObject({
      serverInfo: { name: "praxiflow" },
      capabilities: { tools: {} },
    });
    expect(init.result!.instructions).toContain("propose_config");
    client.notify("notifications/initialized");
    const list = await client.request("tools/list");
    const tools = list.result!.tools as Array<{ name: string; inputSchema: Record<string, any>; annotations?: Record<string, unknown> }>;
    expect(tools.map((tool) => tool.name).sort()).toEqual([
      "create_project", "dry_run", "list_options", "propose_config", "validate_config",
    ]);
    const create = tools.find((tool) => tool.name === "create_project")!;
    expect(create.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(create.inputSchema.properties.answers.properties.framework.enum).toEqual(["next", "vite", "vue", "astro", "angular"]);
    expect(tools.find((tool) => tool.name === "dry_run")!.annotations).toMatchObject({ readOnlyHint: true });
  });

  it("list_options returns every question and the JSON Schema", async () => {
    const { data } = await client.call("list_options");
    expect(data.questions.map((question: { key: string }) => question.key)).toContain("capabilities");
    expect(data.rules.join(" ")).toContain("Angular requires TypeScript");
    expect(data.schema.title).toContain("praxis.config.json");
  });

  it("validate_config returns the problem with the valid values, as data", async () => {
    const bad = await client.call("validate_config", {
      config: { schemaVersion: 3, name: "x", projectType: "backend", language: "typescript", backend: { framework: "express", database: "sqlite", auth: "none", cache: "none" }, deployment: [], packageManager: "npm" },
    });
    expect(bad.isError).toBe(false);
    expect(bad.data).toMatchObject({ valid: false, ok: false, error: { code: "invalid_value", validValues: ["postgres", "mongo", "none"] } });
    const good = await client.call("validate_config", { answers: { type: "frontend", framework: "vue" }, name: "site" });
    expect(good.data).toMatchObject({ valid: true, modules: ["frontend.vue", "styling.tailwind-shadcn"], config: { name: "site" } });
  });

  it("propose_config explains each choice", async () => {
    const { data } = await client.call("propose_config", { description: "a landing page for my AI voice receptionist startup" });
    expect(data.config).toMatchObject({ projectType: "frontend", frontend: { ui: { mode: "template", style: "ora" } } });
    expect(data.explanations.length).toBeGreaterThan(4);
    expect(data.nextStep).toContain("dry_run");
  });

  it("dry_run lists files and writes nothing", async () => {
    const before = readdirSync(workspace);
    const { data, isError } = await client.call("dry_run", { answers: { type: "backend", database: "postgres", cache: "redis" }, name: "orders" });
    expect(isError).toBe(false);
    expect(data).toMatchObject({ ok: true, dryRun: true, destination: path.join(workspace, "orders") });
    expect(data.files).toContain("prisma/schema.prisma");
    expect(readdirSync(workspace)).toEqual(before);
  });

  it("create_project writes the project, resolving a team preset, and reports the files", async () => {
    writeFileSync(
      path.join(workspace, "team.json"),
      JSON.stringify({ projectType: "pro-backend", pro: { stack: "go-gin", requestedCapabilities: ["redis-cache"] } }),
    );
    const { data, isError } = await client.call("create_project", { config: { extends: "./team.json" }, name: "billing", git: false });
    expect(isError).toBe(false);
    expect(data).toMatchObject({ ok: true, destination: path.join(workspace, "billing"), commandsRun: [] });
    expect(data.nextSteps).toContain("go mod tidy");
    for (const file of data.files as string[]) expect(existsSync(path.join(workspace, "billing", file))).toBe(true);
    const record = JSON.parse(readFileSync(path.join(workspace, "billing", "praxis.config.json"), "utf8"));
    expect(record).toMatchObject({ name: "billing", pro: { stack: "go-gin", resolvedCapabilities: ["redis-cache"] } });
  });

  it("create_project refuses an existing folder with a machine-readable error", async () => {
    const { data, isError } = await client.call("create_project", { answers: { type: "frontend" }, name: "billing", git: false });
    expect(isError).toBe(true);
    expect(data).toMatchObject({ ok: false, error: { code: "destination_exists" } });
  });

  it("wrote nothing but protocol messages on stdout, and exits when stdin closes", async () => {
    for (const line of client.stdoutLines) expect(JSON.parse(line).jsonrpc).toBe("2.0");
    const exited = new Promise<number | null>((resolve) => child.once("exit", resolve));
    child.stdin.end();
    expect(await exited).toBe(0);
  });
});
