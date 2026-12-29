import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { commandFirst } from "../../src/lifecycle/cli";
import { createMcpServer } from "../../src/mcp/server";
import { buildCli, BuiltCli } from "../helpers/builtCli";

/**
 * Project commands run where there is no project: each says so, names the
 * folder and the file it looked for, says what to do, and exits 2. None may
 * fall through to the create form, whose answer without a terminal is that
 * the interactive builder needs one.
 */

let cli: BuiltCli;
let outside: string;

beforeAll(() => {
  cli = buildCli();
  outside = realpathSync(mkdtempSync(path.join(os.tmpdir(), "praxis-outside-")));
  // A Git folder stops the search for a project above it.
  mkdirSync(path.join(outside, ".git"));
}, 180_000);

afterAll(() => {
  cli?.cleanup();
  rmSync(outside, { recursive: true, force: true });
});

function praxiflow(args: string[]) {
  return spawnSync(process.execPath, [cli.entry, ...args], {
    cwd: outside,
    encoding: "utf8",
    env: { HOME: os.homedir(), PATH: "", CI: "true", NO_COLOR: "1" },
    timeout: 60_000,
  });
}

const expected = () => `${outside} is not a Praxis project: there is no praxis.config.json in it or in the folders above it.
Run the command inside a project Praxis generated, or pass that project's folder with --project <dir>. To create a project: npx praxiflow <name>.`;

/** Every form of the project commands that can print the error as JSON. */
const COMMANDS = [
  ["add"],
  ["add", "sentry"],
  ["add", "resource"],
  ["add", "resource", "orders"],
  ["add", "rpc", "close_order", "--role", "authenticated"],
  ["explain"],
  ["explain", "src/a.ts"],
  ["status"],
  ["diff"],
  ["verify"],
  ["sync"],
  ["upgrade"],
];

describe("project commands outside a project", () => {
  it.each([...COMMANDS, ["view", "--no-open"]].map((args) => [args.join(" "), args] as const))("praxiflow %s says so and exits 2", (_label, args) => {
    const result = praxiflow([...args]);
    expect(result.status).toBe(2);
    expect(result.stderr).toContain(expected());
    expect(result.stderr + result.stdout).not.toContain("needs a terminal");
  });

  it.each(COMMANDS.map((args) => [args.join(" "), args] as const))("praxiflow %s --json prints project_not_found, with --json last or first", (_label, args) => {
    for (const line of [[...args, "--json"], ["--json", ...args]]) {
      const result = praxiflow([...line]);
      expect(result.status).toBe(2);
      expect(JSON.parse(result.stdout)).toMatchObject({ ok: false, error: { code: "project_not_found", message: expected() } });
      expect(result.stderr).toBe("");
    }
  });

  // doctor's report outside a project is part of its contract (docs/cli-commands.md): config-missing, exit code 1.
  it("praxiflow doctor keeps its config-missing report, with the same words", () => {
    const text = praxiflow(["doctor"]);
    expect(text.status).toBe(1);
    expect(text.stdout).toBe(`praxiflow doctor: ${expected()}\n`);
    const json = praxiflow(["--json", "doctor"]);
    expect(json.status).toBe(1);
    const [message, fix] = expected().split("\n");
    expect(JSON.parse(json.stdout)).toMatchObject({ ok: false, findings: [{ code: "config-missing", message, fix }] });
  });

  it("names the folder --project gave", () => {
    const result = praxiflow(["--project", "nowhere", "explain", "--json"]);
    expect(result.status).toBe(2);
    expect(JSON.parse(result.stdout).error.message).toContain(`${path.join(outside, "nowhere")} is not a Praxis project`);
  });

  it("leaves the interactive builder's own message as it was", () => {
    for (const args of [[], ["my-app"], ["create", "my-app"]]) {
      const result = praxiflow(args);
      expect(result.status).toBe(2);
      expect(result.stderr).toMatch(/^Error: The interactive builder needs a terminal, and none is attached\.\n\nRun Praxis non-interactively with one of:/);
    }
    expect(readdirSync(outside)).toEqual([".git"]);
  });
});

describe("the MCP tools outside a project", () => {
  it.each([
    ["add_module", { module: "sentry" }],
    ["add_resource", { name: "orders" }],
    ["add_endpoint", { module: "orders", method: "GET", path: "/orders/stats" }],
    ["add_function", { name: "archive", auth: "user" }],
    ["add_internal", { feature: "notes", name: "recount" }],
    ["add_job", { module: "orders", name: "send-receipts" }],
    ["add_migration", { name: "add_status" }],
    ["add_rpc", { name: "close_order", role: "authenticated" }],
    ["explain", { path: "src/a.ts" }],
    ["status", {}],
    ["diff", {}],
    ["verify", { fast: true }],
    ["sync", {}],
    ["upgrade", {}],
    ["view", {}],
  ])("%s returns the same project_not_found error", async (name, args) => {
    const server = createMcpServer();
    const client = new Client({ name: "outside-test", version: "1.0.0" });
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
    const response = await client.callTool({ name, arguments: { ...args, project: outside } });
    expect(response.isError).toBe(true);
    expect(response.structuredContent).toMatchObject({ ok: false, error: { code: "project_not_found", message: expected() } });
    await client.close();
  });
});

describe("commandFirst", () => {
  it("moves a command behind its own options to the front, and nothing else", () => {
    expect(commandFirst(["--json", "status"])).toEqual(["status", "--json"]);
    expect(commandFirst(["--json", "options"])).toEqual(["options", "--json"]);
    expect(commandFirst(["--project", "status", "explain", "src"])).toEqual(["explain", "--project", "status", "src"]);
    expect(commandFirst(["--project=../shop", "--fast", "verify"])).toEqual(["verify", "--project=../shop", "--fast"]);
    // Not options of the command: these stay the create form.
    for (const args of [[], ["shop", "--quick"], ["--quick", "status"], ["create", "status"], ["--config", "team.json", "shop"], ["--json", "shop"]]) {
      expect(commandFirst(args)).toEqual(args);
    }
  });
});
