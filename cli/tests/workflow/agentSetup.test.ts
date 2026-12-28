import { describe, expect, it } from "vitest";
import {
  DOCS_MCP_SETUP,
  firstPrompt,
  MCP_SETUP,
  mentionsMcpConfig,
  renderMcpConfig,
} from "../../src/agentDocs/agentSetup";
import { quickConfig, validateConfig } from "../../src/config/schema";
import { formatFinishCard } from "../../src/workflow/finishCard";
import { formatNextSteps } from "../../src/workflow/runCreate";

/** The prompt for every project with a backend; the website quotes it too. */
const PROMPT =
  "Read AGENTS.md. Use the praxis-docs MCP server whenever you need to know how Praxis works. " +
  "Before you promise anything, read its limits and disclaimers page. " +
  "Run `npx praxiflow status` and tell me in a few lines what this project is and what the next command is. " +
  "Then ask me what to build. Add features with the praxiflow generators, " +
  "and run `npx praxiflow verify` and fix every finding before you say you are done.";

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
  it("is the same for every project with a backend, serverless included: status, the generators and verify work there", () => {
    for (const config of [quickConfig("shop"), serverless("convex"), serverless("supabase"), gin]) {
      expect(firstPrompt(config)).toBe(PROMPT);
    }
  });

  it("asks a frontend-only project for no generator, which it does not have", () => {
    expect(firstPrompt(frontendOnly)).toBe(PROMPT.replace(
      "Add features with the praxiflow generators,",
      "Build features by following AGENTS.md (a frontend-only project has no praxiflow feature generators),",
    ));
  });

  it("is on the finish card and in the plain next steps, with the connect commands", () => {
    const card = formatFinishCard(frontendOnly, "/work/site", "/work", { color: false, width: 80, entries: [] });
    const joined = card.replace(/\\\n/g, "").replace(/\s+/g, " ");
    expect(joined).toContain(firstPrompt(frontendOnly));
    expect(joined).toContain(DOCS_MCP_SETUP);
    expect(joined).toContain(MCP_SETUP);

    const plain = formatNextSteps(quickConfig("shop"), "/work/shop", "/work", false).split("\n");
    // Each on a line of its own, so it copies as one.
    for (const line of [PROMPT, DOCS_MCP_SETUP, MCP_SETUP]) expect(plain).toContain(`  ${line}`);
  });
});
