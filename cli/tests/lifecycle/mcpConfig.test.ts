import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  ANTIGRAVITY_CONFIG_FILE,
  CODEX_CONFIG_FILE,
  CURSOR_CONFIG_FILE,
  MCP_CONFIG_FILE,
  renderMcpConfig,
} from "../../src/agentDocs/agentSetup";
import { praxisVersion } from "../../src/config/record";
import { PraxisConfig, quickConfig, validateConfig } from "../../src/config/schema";
import { generateProject } from "../../src/generator/generate";
import { addModule } from "../../src/lifecycle/add";
import { runDoctor } from "../../src/lifecycle/doctor";
import { FINGERPRINTS_FILE, sha256 } from "../../src/lifecycle/fingerprints";
import { runUpgrade } from "../../src/lifecycle/upgrade";

const folders: string[] = [];
afterEach(async () => {
  await Promise.all(folders.splice(0).map((folder) => rm(folder, { recursive: true, force: true })));
});

async function project(input: PraxisConfig, version = praxisVersion()): Promise<string> {
  const parent = await mkdtemp(path.join(os.tmpdir(), "praxis-mcp-config-"));
  folders.push(parent);
  return generateProject(
    { ...input, installDependencies: false, initializeGit: false },
    { cwd: parent, praxisVersion: version },
  );
}

const read = (root: string, file = MCP_CONFIG_FILE) => readFile(path.join(root, file), "utf8");
const fingerprint = async (root: string): Promise<string | undefined> =>
  (JSON.parse(await read(root, FINGERPRINTS_FILE)) as { files: Record<string, string> }).files[MCP_CONFIG_FILE];

const v4 = (name: string, rest: Record<string, unknown>) => validateConfig({ schemaVersion: 4, name, ...rest });
const shapes: Array<[string, PraxisConfig]> = [
  ["frontend only", validateConfig({ ...quickConfig("site"), projectType: "frontend", backend: undefined })],
  ["Express full-stack", quickConfig("shop")],
  ["Django", v4("api", { shape: "backend", backend: { architecture: "server", stack: "django", database: "postgres", auth: { provider: "jwt" } } })],
  ["Gin", v4("api", { shape: "backend", backend: { architecture: "server", stack: "gin", database: "postgres", auth: { provider: "jwt" } } })],
  ["Convex", v4("api", { shape: "backend", packageManager: "npm", backend: { architecture: "serverless", platform: "convex", auth: { provider: "platform" } } })],
  ["Supabase", v4("api", { shape: "backend", packageManager: "npm", backend: { architecture: "serverless", platform: "supabase", auth: { provider: "platform" } } })],
];

describe(".mcp.json in a generated project", () => {
  it.each(shapes)("is written, fingerprinted and mentioned in AGENTS.md: %s", async (_name, config) => {
    const root = await project(config, "2.1.0");
    expect(await read(root)).toBe(renderMcpConfig("2.1.0"));
    expect(await fingerprint(root)).toBe(`sha256:${sha256(renderMcpConfig("2.1.0"))}`);
    expect(await read(root, "AGENTS.md")).toContain("`.mcp.json`");
    expect(await read(root, "AGENTS.md")).toContain("`praxis-docs`");
  }, 60_000);

  it("is a doctor warning when deleted, and nothing when it is as written", async () => {
    const root = await project(quickConfig("shop"));
    expect((await runDoctor({ cwd: root })).summary).toMatchObject({ errors: 0, warnings: 0 });
    await rm(path.join(root, MCP_CONFIG_FILE));
    const report = await runDoctor({ cwd: root });
    expect(report.findings).toContainEqual(expect.objectContaining({ code: "file-missing", severity: "warning", file: MCP_CONFIG_FILE }));
    expect(report.ok).toBe(true);
  }, 60_000);

  it("keeps the user's edits through add and upgrade", async () => {
    const root = await project(quickConfig("shop"), "2.1.0");
    const edited = renderMcpConfig("2.1.0").replace('"praxiflow": {', '"mine": { "command": "mine" },\n    "praxiflow": {');
    await writeFile(path.join(root, MCP_CONFIG_FILE), edited);

    const added = await addModule("sentry", { cwd: root, install: false, praxisVersion: "2.1.0" });
    expect(added.changes.map((change) => change.path)).not.toContain(MCP_CONFIG_FILE);
    const upgraded = await runUpgrade({ cwd: root, praxisVersion: "2.2.0" });
    expect(upgraded.manual).toContainEqual(expect.objectContaining({ path: MCP_CONFIG_FILE, reason: "edited" }));
    expect(await read(root)).toBe(edited);
  }, 60_000);

  it("moves to the upgrading version when it is as Praxis wrote it", async () => {
    const root = await project(quickConfig("shop"), "2.1.0");
    const report = await runUpgrade({ cwd: root, praxisVersion: "2.2.0" });
    expect(report.applied).toContainEqual(expect.objectContaining({ path: MCP_CONFIG_FILE, action: "update" }));
    expect(await read(root)).toBe(renderMcpConfig("2.2.0"));
  }, 60_000);

  it("is described in the directory map of a frontend-only project, from 2.1.0 only", async () => {
    const config = validateConfig({ ...quickConfig("site"), projectType: "frontend", backend: undefined });
    const current = await read(await project(config, "2.1.0"), "ARCHITECTURE.md");
    expect(current).toContain("| `.mcp.json` | MCP servers for a coding agent: praxis-docs and praxiflow |");
    expect(await read(await project(config, "2.0.0"), "ARCHITECTURE.md")).not.toContain(".mcp.json");
  }, 60_000);

  describe("on a project from before it", () => {
    /** As 2.0.0 left it: no .mcp.json, and no fingerprint of one. */
    async function older(): Promise<string> {
      const root = await project(quickConfig("shop"), "2.0.0");
      await rm(path.join(root, MCP_CONFIG_FILE));
      const prints = JSON.parse(await read(root, FINGERPRINTS_FILE)) as { files: Record<string, string> };
      delete prints.files[MCP_CONFIG_FILE];
      for (const file of [CURSOR_CONFIG_FILE, ANTIGRAVITY_CONFIG_FILE, CODEX_CONFIG_FILE]) {
        await rm(path.join(root, file));
        delete prints.files[file];
      }
      const text = `${JSON.stringify(prints, null, 2)}\n`;
      await writeFile(path.join(root, FINGERPRINTS_FILE), text);
      const record = JSON.parse(await read(root, "praxis.config.json")) as Record<string, unknown>;
      record.fingerprints = `sha256:${sha256(text)}`;
      await writeFile(path.join(root, "praxis.config.json"), `${JSON.stringify(record, null, 2)}\n`);
      return root;
    }

    it("doctor finds nothing wrong: no missing file, no stale agent files", async () => {
      const report = await runDoctor({ cwd: await older(), praxisVersion: "2.1.0" });
      expect(report.findings.filter((finding) => finding.severity !== "info")).toEqual([]);
    }, 60_000);

    it("upgrade creates it, and says so in AGENTS.md", async () => {
      const root = await older();
      const report = await runUpgrade({ cwd: root, praxisVersion: "2.1.0" });
      expect(report.applied).toContainEqual(expect.objectContaining({ path: MCP_CONFIG_FILE, action: "create" }));
      expect(await read(root)).toBe(renderMcpConfig("2.1.0"));
      expect(await read(root, "AGENTS.md")).toContain("`.mcp.json`");
      expect(await fingerprint(root)).toBe(`sha256:${sha256(renderMcpConfig("2.1.0"))}`);
    }, 60_000);

    it("upgrade leaves the user's own .mcp.json for them to merge", async () => {
      const root = await older();
      await writeFile(path.join(root, MCP_CONFIG_FILE), '{ "mcpServers": {} }\n');
      const report = await runUpgrade({ cwd: root, praxisVersion: "2.1.0" });
      expect(report.manual).toContainEqual(expect.objectContaining({ path: MCP_CONFIG_FILE, reason: "added-by-project" }));
      expect(await read(root)).toBe('{ "mcpServers": {} }\n');
    }, 60_000);
  });
});
