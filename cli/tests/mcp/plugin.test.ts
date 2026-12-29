import { readFileSync } from "node:fs";
import path from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it } from "vitest";
import { DOCS_MCP_NAME, DOCS_MCP_URL } from "../../src/agentDocs/agentSetup";
import { createMcpServer } from "../../src/mcp/server";

const repositoryRoot = path.resolve(__dirname, "../../..");
const pluginRoot = path.join(repositoryRoot, "plugin");
const readJson = (file: string) => JSON.parse(readFileSync(file, "utf8"));

async function toolNames(): Promise<string[]> {
  const server = createMcpServer();
  const client = new Client({ name: "plugin-test", version: "1.0.0" });
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  const { tools } = await client.listTools();
  await client.close();
  return tools.map((tool) => tool.name).sort();
}

describe("Claude Code plugin", () => {
  it("has a manifest whose name matches the marketplace entry", () => {
    const manifest = readJson(path.join(pluginRoot, ".claude-plugin", "plugin.json"));
    const marketplace = readJson(path.join(repositoryRoot, ".claude-plugin", "marketplace.json"));
    expect(manifest.name).toBe("praxiflow");
    expect(marketplace.plugins).toEqual([
      expect.objectContaining({ name: manifest.name, source: "./plugin" }),
    ]);
  });

  it("wires the praxiflow mcp command and the documentation server", () => {
    const config = readJson(path.join(pluginRoot, ".mcp.json"));
    expect(config.mcpServers).toEqual({
      praxiflow: { command: "npx", args: ["-y", "praxiflow@latest", "mcp"] },
      // The same server a generated project's .mcp.json names.
      [DOCS_MCP_NAME]: { type: "http", url: DOCS_MCP_URL },
    });
    const manifest = readJson(path.join(pluginRoot, ".claude-plugin", "plugin.json"));
    expect(manifest.network.hosts).toContain(new URL(DOCS_MCP_URL).host);
    expect(readFileSync(path.join(pluginRoot, "README.md"), "utf8")).toContain(DOCS_MCP_URL);
  });

  it("has a skill with frontmatter that names every tool the server offers", async () => {
    const skill = readFileSync(path.join(pluginRoot, "skills", "praxiflow", "SKILL.md"), "utf8");
    const frontmatter = /^---\n([\s\S]*?)\n---\n/.exec(skill)?.[1] ?? "";
    expect(frontmatter).toMatch(/^name: praxiflow$/m);
    expect(frontmatter).toMatch(/^description: .{40,}$/m);
    const names = await toolNames();
    expect(names).toEqual(["add_endpoint", "add_function", "add_internal", "add_job", "add_migration", "add_module", "add_resource", "add_rpc", "adopt", "choose_template", "client", "create_project", "diff", "doctor", "doctor_fix", "dry_run", "explain", "feature", "list_options", "propose_config", "status", "sync", "template_choice", "upgrade", "validate_config", "verify", "view"]);
    for (const name of names) expect(skill).toContain(`\`${name}\``);
  });

  it("teaches the 2.0 flow: propose, create, generators, edit, verify, as one product", () => {
    const skill = readFileSync(path.join(pluginRoot, "skills", "praxiflow", "SKILL.md"), "utf8");
    const steps = ["## 1. Propose", "## 2. Create", "## 3. Generators", "## 4. Edit", "## 5. Verify"].map((heading) => skill.indexOf(heading));
    for (const at of steps) expect(at).toBeGreaterThan(0);
    expect([...steps].sort((a, b) => a - b)).toEqual(steps);
    expect(skill).toContain("Never hand-roll structure a generator covers");
    expect(skill).toContain("the architecture foundation for agentic development");
    // One product (F4): no Flow or Pro, no 1.x auth spelling.
    expect(skill).not.toMatch(/\b(Praxis )?(Flow|Pro)\b/);
    expect(skill).not.toContain("self-hosted");
  });
});
