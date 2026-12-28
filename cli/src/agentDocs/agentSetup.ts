import { writeFile } from "node:fs/promises";
import path from "node:path";
import type { PraxisConfig } from "../config/schema";

/**
 * How a coding agent is connected to a generated project: the project's
 * .mcp.json, the commands that add the same servers by hand, and the first
 * prompt the screen after creation shows.
 */

export const MCP_CONFIG_FILE = ".mcp.json";

/** The Praxis documentation as an MCP server: streamable HTTP, read-only, no login. */
export const DOCS_MCP_NAME = "praxis-docs";
export const DOCS_MCP_URL = "https://praxissflow.netlify.app/mcp";

export const DOCS_MCP_SETUP = `claude mcp add --transport http ${DOCS_MCP_NAME} ${DOCS_MCP_URL}`;
export const MCP_SETUP = "claude mcp add praxiflow -- npx -y praxiflow@latest mcp";

/** The same two servers for each agent with a command for it. */
export const AGENT_SETUPS: ReadonlyArray<{ agent: string; commands: readonly string[] }> = [
  { agent: "Claude Code", commands: [DOCS_MCP_SETUP, MCP_SETUP] },
  {
    agent: "Codex",
    commands: [
      `codex mcp add ${DOCS_MCP_NAME} --url ${DOCS_MCP_URL}`,
      "codex mcp add praxiflow -- npx -y praxiflow@latest mcp",
    ],
  },
];

/** For an agent without a command of its own. */
export const OTHER_AGENTS_SETUP = `Any other agent: add the two servers in ${MCP_CONFIG_FILE} to its MCP settings.`;

/**
 * .mcp.json for a project `version` of Praxis writes: the documentation server
 * and this CLI's own server, pinned to that version. Formatted as Prettier
 * formats it (the argument list on one line), so a format check passes.
 */
export function renderMcpConfig(version: string): string {
  const args = ["-y", `praxiflow@${version}`, "mcp"].map((value) => JSON.stringify(value)).join(", ");
  return `{
  "mcpServers": {
    ${JSON.stringify(DOCS_MCP_NAME)}: {
      "type": "http",
      "url": ${JSON.stringify(DOCS_MCP_URL)}
    },
    "praxiflow": {
      "command": "npx",
      "args": [${args}]
    }
  }
}
`;
}

export async function writeMcpConfig(root: string, version: string): Promise<void> {
  await writeFile(path.join(root, MCP_CONFIG_FILE), renderMcpConfig(version));
}

/**
 * Whether the agent files written for `version` mention .mcp.json. Praxis
 * writes it from 2.1.0; `praxiflow sync` renders an older project's files from
 * its record's version, so their text must not change under a newer CLI.
 */
export function mentionsMcpConfig(version: string): boolean {
  const [major, minor] = version.split(".").map((part) => Number.parseInt(part, 10));
  return major > 2 || (major === 2 && minor >= 1);
}

const PROMPT_START =
  `Read AGENTS.md. Use the ${DOCS_MCP_NAME} MCP server whenever you need to know how Praxis works. ` +
  "Before you promise anything, read its limits and disclaimers page. " +
  "Run `npx praxiflow status` and tell me in a few lines what this project is and what the next command is. Then ask me what to build.";
const PROMPT_END = "run `npx praxiflow verify` and fix every finding before you say you are done.";

/**
 * The first prompt to give an agent in a new project. A frontend-only project
 * has no feature generators (they need praxis.architecture.json), so its
 * prompt points at AGENTS.md instead.
 */
export function firstPrompt(config: PraxisConfig): string {
  const build = config.projectType === "frontend"
    ? "Build features by following AGENTS.md (a frontend-only project has no praxiflow feature generators)"
    : "Add features with the praxiflow generators";
  return `${PROMPT_START} ${build}, and ${PROMPT_END}`;
}
