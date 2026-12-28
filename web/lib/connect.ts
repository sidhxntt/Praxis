import { DOCS_MCP_URL } from "./site";

/**
 * How each agent connects to Praxis's two servers, from each app's own
 * documentation (read 28 December 2026): praxiflow runs on the person's
 * machine, praxis-docs is this site.
 */

type Step = { text: string; code?: string };

const LOCAL = `"praxiflow": {
      "command": "npx",
      "args": ["-y", "praxiflow@latest", "mcp"]
    }`;

const config = (...servers: string[]) => `{
  "mcpServers": {
    ${servers.join(",\n    ")}
  }
}`;

export const AGENT_CONNECTIONS: ReadonlyArray<{ id: string; label: string; steps: Step[] }> = [
  {
    id: "claude-desktop",
    label: "Claude Desktop",
    steps: [
      {
        text: "Add the docs server: Settings, then Connectors, then Add, then Add custom connector. Enter this address, name it praxis-docs and choose No sign-in. On Team and Enterprise plans an owner adds it.",
        code: DOCS_MCP_URL,
      },
      {
        text: "Add the Praxis server: open the Claude menu, Settings, Developer, Edit Config, and add this to the file.",
        code: config(LOCAL),
      },
      { text: "Quit Claude Desktop completely and open it again." },
    ],
  },
  {
    id: "claude-code",
    label: "Claude Code",
    steps: [
      { text: "Add the docs server.", code: `claude mcp add --transport http praxis-docs ${DOCS_MCP_URL}` },
      { text: "Add the Praxis server.", code: "claude mcp add praxiflow -- npx -y praxiflow@latest mcp" },
      { text: "Check that both are connected.", code: "claude mcp list" },
    ],
  },
  {
    id: "codex",
    label: "Codex",
    steps: [
      { text: "Add the docs server.", code: `codex mcp add praxis-docs --url ${DOCS_MCP_URL}` },
      { text: "Add the Praxis server.", code: "codex mcp add praxiflow -- npx -y praxiflow@latest mcp" },
      { text: "Check that both are listed.", code: "codex mcp list" },
    ],
  },
  {
    id: "antigravity",
    label: "Antigravity",
    steps: [
      {
        text: "Open the MCP config file, ~/.gemini/config/mcp_config.json. In the IDE: the ... menu of the agent panel, MCP Servers, Manage MCP Servers, View raw config. In the app: Plugins, Installed, MCP Servers, Copy Config File Path.",
      },
      {
        text: "Add both servers and save. Antigravity names a remote server's address serverUrl.",
        code: config(`"praxis-docs": {\n      "serverUrl": "${DOCS_MCP_URL}"\n    }`, LOCAL),
      },
      { text: "If the servers do not appear, restart Antigravity." },
    ],
  },
  {
    id: "other",
    label: "Other agents",
    steps: [
      {
        text: "Add both servers to your agent's MCP settings. Most accept this shape; check its documentation for the file and key names.",
        code: config(`"praxis-docs": {\n      "type": "http",\n      "url": "${DOCS_MCP_URL}"\n    }`, LOCAL),
      },
      { text: "No MCP? Your agent can read the docs index and run the CLI with --json.", code: DOCS_MCP_URL.replace(/\/mcp$/, "/llms.txt") },
    ],
  },
];
