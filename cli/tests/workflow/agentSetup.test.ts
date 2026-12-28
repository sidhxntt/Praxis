import { describe, expect, it } from "vitest";
import {
  DOCS_MCP_SETUP,
  FIRST_PROMPT_BODY,
  MCP_SETUP,
  mentionsMcpConfig,
  renderMcpConfig,
} from "../../src/agentDocs/agentSetup";
import { quickConfig, validateConfig } from "../../src/config/schema";
import { formatFinishCard } from "../../src/workflow/finishCard";
import { formatNextSteps } from "../../src/workflow/runCreate";

const frontendOnly = validateConfig({ ...quickConfig("site"), projectType: "frontend", backend: undefined });
const serverless = (platform: "convex" | "supabase") =>
  validateConfig({ schemaVersion: 4, name: "api", shape: "backend", packageManager: "npm", backend: { architecture: "serverless", platform, auth: { provider: "platform" } } });
const gin = validateConfig({ schemaVersion: 4, name: "api", shape: "backend", backend: { architecture: "server", stack: "gin", database: "postgres", auth: { provider: "jwt" } } });

describe(".mcp.json", () => {
  it("names the documentation server and this version's own server", () => {
    expect(JSON.parse(renderMcpConfig("2.1.0"))).toEqual({
      mcpServers: {
        "praxis-docs": { type: "http", url: "https://praxissflow.netlify.app/mcp" },
        praxiflow: { command: "npx", args: ["-y", "praxiflow@2.1.0", "mcp"] },
      },
    });
    // As Prettier formats it, so a generated project's format check passes.
    expect(renderMcpConfig("2.1.0")).toContain('"args": ["-y", "praxiflow@2.1.0", "mcp"]\n');
  });

  it("is mentioned by the agent files from 2.1.0, so sync does not call an older project's files stale", () => {
    expect(["2.1.0", "2.1.0-rc.1", "2.10.0", "3.0.0"].map(mentionsMcpConfig)).toEqual([true, true, true, true]);
    expect(["1.4.6", "2.0.0", "2.0.9"].map(mentionsMcpConfig)).toEqual([false, false, false]);
  });

  it("gives the commands that add the servers by hand", () => {
    expect(DOCS_MCP_SETUP).toBe("claude mcp add --transport http praxis-docs https://praxissflow.netlify.app/mcp");
    expect(MCP_SETUP).toBe("claude mcp add praxiflow -- npx -y praxiflow@latest mcp");
  });
});

describe("the first prompt", () => {
  it("is on the finish card and in the plain next steps for every project, with the connect commands", () => {
    for (const config of [frontendOnly, quickConfig("shop"), serverless("convex"), serverless("supabase"), gin]) {
      const card = formatFinishCard(config, "/work/site", "/work", { color: false, width: 80, entries: [] });
      const joined = card.replace(/\\\n/g, "").replace(/\s+/g, " ");
      // Unindented and unwrapped, so it copies exactly.
      expect(card).toContain(`\n${FIRST_PROMPT_BODY}\n`);
      expect(joined).toContain(DOCS_MCP_SETUP);
      expect(joined).toContain(MCP_SETUP);

      const plain = formatNextSteps(config, "/work/shop", "/work", false);
      expect(plain).toContain(`\n${FIRST_PROMPT_BODY}\n`);
      for (const line of [DOCS_MCP_SETUP, MCP_SETUP]) expect(plain.split("\n")).toContain(`  ${line}`);
    }
  });
});
