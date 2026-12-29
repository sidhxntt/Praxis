import { ChildProcessWithoutNullStreams, spawn, spawnSync } from "node:child_process";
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

  it("initializes and lists the twenty-six tools", async () => {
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
      "add_endpoint", "add_function", "add_internal", "add_job", "add_migration", "add_module", "add_resource", "add_rpc", "adopt", "choose_template", "client", "create_project", "diff", "doctor", "doctor_fix", "dry_run", "explain", "feature", "list_options", "propose_config", "status", "sync", "template_choice", "upgrade", "validate_config", "verify", "view",
    ]);
    expect(tools.find((tool) => tool.name === "verify")!.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(Object.keys(tools.find((tool) => tool.name === "verify")!.inputSchema.properties).sort()).toEqual(["fast", "project"]);
    expect(init.result!.instructions).toContain("verify");
    expect(tools.find((tool) => tool.name === "status")!.annotations).toMatchObject({ readOnlyHint: true });
    expect(tools.find((tool) => tool.name === "explain")!.annotations).toMatchObject({ readOnlyHint: true });
    expect(tools.find((tool) => tool.name === "explain")!.inputSchema.required).toEqual(["path"]);
    expect(tools.find((tool) => tool.name === "sync")!.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(init.result!.instructions).toContain("sync regenerates");
    expect(tools.find((tool) => tool.name === "doctor")!.annotations).toMatchObject({ readOnlyHint: true });
    expect(tools.find((tool) => tool.name === "diff")!.annotations).toMatchObject({ readOnlyHint: true });
    expect(tools.find((tool) => tool.name === "doctor_fix")!.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(tools.find((tool) => tool.name === "add_module")!.annotations).toMatchObject({ readOnlyHint: false, destructiveHint: false });
    expect(tools.find((tool) => tool.name === "add_module")!.inputSchema.required).toEqual(["module"]);
    expect(init.result!.instructions).toContain("add_module");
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
    expect(good.data).toMatchObject({ valid: true, modules: ["foundation.core", "frontend.vue", "styling.tailwind-shadcn", "foundation.design"], config: { name: "site" } });
  });

  it("propose_config explains each choice", async () => {
    const { data } = await client.call("propose_config", { description: "a landing page for my image recognition product that watches cameras" });
    expect(data.config).toMatchObject({ schemaVersion: 4, shape: "frontend", frontend: { ui: { mode: "template", style: "omni" } } });
    expect(data.explanations.length).toBeGreaterThan(4);
    expect(data.nextStep).toContain("dry_run");
  });

  it("propose_config reads a Next.js frontend on Netlify as a frontend with no name (#129)", async () => {
    const { data, isError } = await client.call("propose_config", { description: "a Next.js frontend deployed on Netlify, pnpm" });
    expect(isError).toBe(false);
    expect(data).toMatchObject({
      ok: true,
      config: { schemaVersion: 4, name: "my-app", shape: "frontend", frontend: { framework: "next", deployment: ["netlify"] }, packageManager: "pnpm" },
    });
    expect(data.config.backend).toBeUndefined();
    const why = data.explanations.find((item: { field: string }) => item.field === "shape").why;
    expect(why).not.toContain("Nothing");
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
    // The 1.x preset is read; the record is schema version 4.
    expect(record).toMatchObject({ schemaVersion: 4, name: "billing", backend: { stack: "gin", capabilities: { resolved: ["redis-cache"] } } });
  });

  it("create_project refuses an existing folder with a machine-readable error", async () => {
    const { data, isError } = await client.call("create_project", { answers: { type: "frontend" }, name: "billing", git: false });
    expect(isError).toBe(true);
    expect(data).toMatchObject({ ok: false, error: { code: "destination_exists" } });
  });

  it("doctor and diff report a fresh project as clean", async () => {
    const created = await client.call("create_project", { answers: { type: "backend", auth: "none" }, name: "orders-api", git: false });
    expect(created.isError).toBe(false);
    const doctor = await client.call("doctor", { project: "orders-api" });
    expect(doctor.isError, JSON.stringify(doctor.data)).toBe(false);
    expect(doctor.data).toMatchObject({ ok: true, root: path.join(workspace, "orders-api"), findings: [] });
    const diff = await client.call("diff", { project: "orders-api" });
    expect(diff.data).toMatchObject({ ok: true, changed: false, entries: [] });
    // doctor --architecture: the fresh Express code follows its architecture record.
    const architecture = await client.call("doctor", { project: "orders-api", architecture: true });
    expect(architecture.data).toMatchObject({ ok: true, findings: [] });
  });

  it("verify returns the same document as praxiflow verify --json, and the same errors", async () => {
    const created = await client.call("create_project", { answers: { type: "frontend" }, name: "site", git: false });
    expect(created.isError).toBe(false);
    // Not installed: the dependencies step fails, the scripts are skipped, doctor still runs.
    const verified = await client.call("verify", { project: "site", fast: true });
    expect(verified.isError).toBe(false);
    expect(verified.data.ok).toBe(false);
    expect(Object.keys(verified.data).sort()).toEqual(["ok", "steps"]);
    expect(verified.data.steps[0]).toMatchObject({ id: "static.dependencies", ok: false, findings: [expect.objectContaining({ rule: "verify/dependencies-missing" })] });

    const printed = spawnSync(process.execPath, [cli.entry, "verify", "--fast", "--json", "--project", "site"], { cwd: workspace, encoding: "utf8" });
    expect(printed.status).toBe(1);
    const withoutTimes = (report: { steps: Array<Record<string, unknown>> }) =>
      ({ ...report, steps: report.steps.map(({ durationMs: _durationMs, ...step }) => step) });
    expect(withoutTimes(verified.data)).toEqual(withoutTimes(JSON.parse(printed.stdout)));

    const missing = await client.call("verify", { project: "no-such-project" });
    expect(missing.isError).toBe(true);
    expect(missing.data).toMatchObject({ ok: false, error: { code: "project_not_found" } });
    const cliMissing = spawnSync(process.execPath, [cli.entry, "verify", "--json", "--project", "no-such-project"], { cwd: workspace, encoding: "utf8" });
    expect(cliMissing.status).toBe(2);
    expect(JSON.parse(cliMissing.stdout)).toEqual(missing.data);
  });

  it("doctor lists the fixes and doctor_fix records fingerprints for a project without them", async () => {
    const created = await client.call("create_project", { answers: { type: "backend", auth: "none" }, name: "legacy-api", git: false });
    expect(created.isError).toBe(false);
    const project = path.join(workspace, "legacy-api");
    rmSync(path.join(project, "praxis.fingerprints.json"));
    const recordPath = path.join(project, "praxis.config.json");
    const record = JSON.parse(readFileSync(recordPath, "utf8"));
    delete record.fingerprints;
    writeFileSync(recordPath, `${JSON.stringify(record, null, 2)}\n`);

    const doctor = await client.call("doctor", { project: "legacy-api" });
    expect(doctor.data).toMatchObject({ ok: true, fingerprints: "missing", fixes: [expect.objectContaining({ id: "fingerprints", status: "planned" })] });
    expect(existsSync(path.join(project, "praxis.fingerprints.json"))).toBe(false);

    const fixed = await client.call("doctor_fix", { project: "legacy-api" });
    expect(fixed.isError, JSON.stringify(fixed.data)).toBe(false);
    expect(fixed.data).toMatchObject({ ok: true, fixed: true, fingerprints: "valid", findings: [], fixes: [expect.objectContaining({ status: "applied" })] });
    expect(existsSync(path.join(project, "praxis.fingerprints.json"))).toBe(true);
  });

  it("add_module previews with dryRun, then adds the module and updates AGENTS.md", async () => {
    const project = path.join(workspace, "orders-api");
    const agentsBefore = readFileSync(path.join(project, "AGENTS.md"), "utf8");
    const preview = await client.call("add_module", { project: "orders-api", module: "cache.redis", dryRun: true });
    expect(preview.isError).toBe(false);
    expect(preview.data).toMatchObject({ ok: true, status: "dry-run", module: "cache.redis", addedModules: ["cache.redis"] });
    expect(preview.data.changes.map((change: { path: string }) => change.path)).toEqual(
      expect.arrayContaining(["AGENTS.md", "praxis.config.json", "src/platform/cache.ts"]),
    );
    expect(existsSync(path.join(project, "src/platform/cache.ts"))).toBe(false);
    expect(readFileSync(path.join(project, "AGENTS.md"), "utf8")).toBe(agentsBefore);

    const added = await client.call("add_module", { project: "orders-api", module: "redis" });
    expect(added.isError).toBe(false);
    expect(added.data).toMatchObject({ ok: true, status: "added", module: "cache.redis", environment: [{ file: ".env.example", keys: ["REDIS_CONNECT_TIMEOUT_MS", "REDIS_URL"] }] });
    expect(added.data.nextSteps).toEqual(expect.arrayContaining(["Install the new dependencies: npm install"]));
    expect(existsSync(path.join(project, "src/platform/cache.ts"))).toBe(true);
    const record = JSON.parse(readFileSync(path.join(project, "praxis.config.json"), "utf8"));
    expect(record.backend.capabilities.requested).toEqual(["redis-cache"]);
    // The agent files are written from the architecture record, which now lists the capability.
    expect(readFileSync(path.join(project, "AGENTS.md"), "utf8")).toContain("`redis-cache`");
    expect(JSON.parse(readFileSync(path.join(project, "praxis.architecture.json"), "utf8")).capabilities).toEqual(["redis-cache"]);

    const doctor = await client.call("doctor", { project: "orders-api" });
    expect(doctor.data).toMatchObject({ ok: true, findings: [] });
    expect(doctor.data.modules).toContain("cache.redis");
    const again = await client.call("add_module", { project: "orders-api", module: "cache.redis" });
    expect(again.data).toMatchObject({ ok: true, status: "already-present", changes: [] });
  });

  it("doctor finds drift, and diff shows it", async () => {
    const project = path.join(workspace, "orders-api");
    rmSync(path.join(project, "src/platform/cache.ts"));
    const doctor = await client.call("doctor", { project: "orders-api" });
    expect(doctor.isError).toBe(false);
    expect(doctor.data.ok).toBe(false);
    expect(doctor.data.findings).toEqual(expect.arrayContaining([
      expect.objectContaining({ severity: "error", code: "file-missing", module: "cache.redis", file: "src/platform/cache.ts" }),
    ]));
    const diff = await client.call("diff", { project: "orders-api", stat: true });
    expect(diff.data).toMatchObject({ changed: true, entries: [expect.objectContaining({ path: "src/platform/cache.ts", status: "deleted" })] });
    expect(diff.data.entries[0].patch).toBeUndefined();
  });

  it("day-two tools return machine-readable errors", async () => {
    const unknown = await client.call("add_module", { project: "orders-api", module: "cache.sqlite" });
    expect(unknown.isError).toBe(true);
    expect(unknown.data).toMatchObject({ ok: false, error: { code: "usage" } });
    expect(unknown.data.error.message).toContain("Modules you can add");
    const replace = await client.call("add_module", { project: "orders-api", module: "cache.memcached" });
    expect(replace.data).toMatchObject({ ok: false, error: { code: "usage" } });
    const missing = await client.call("diff", { project: "no-such-project" });
    expect(missing.data).toMatchObject({ ok: false, error: { code: "project_not_found" } });
    // JWT auth mounts its module at the router's routes anchor.
    const conflict = path.join(workspace, "orders-api", "src/http/router.ts");
    writeFileSync(conflict, readFileSync(conflict, "utf8").replace(/^.*@praxis:routes.*$/m, ""));
    const refused = await client.call("add_module", { project: "orders-api", module: "auth.self-hosted" });
    expect(refused.isError).toBe(true);
    expect(refused.data).toMatchObject({ ok: false, error: { code: "add_conflict", module: "auth.self-hosted" } });
    expect(refused.data.error.problems.length).toBeGreaterThan(0);
  });

  it("wrote nothing but protocol messages on stdout, and exits when stdin closes", async () => {
    for (const line of client.stdoutLines) expect(JSON.parse(line).jsonrpc).toBe("2.0");
    const exited = new Promise<number | null>((resolve) => child.once("exit", resolve));
    child.stdin.end();
    expect(await exited).toBe(0);
  });
});
