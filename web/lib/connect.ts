import { SITE_URL } from "./site";

/**
 * How each agent adds the Praxis connector, from each app's own documentation
 * (read 28 December 2026): one remote server that takes a person from an idea to
 * a project. Setting up praxiflow and praxis-docs by hand is on the docs page.
 */

/** `mcp` marks an MCP command or configuration: once copied, the first prompt follows. */
type Step = { text: string; code?: string; mcp?: boolean };

export const PRAXIS_MCP_URL = `${SITE_URL}/praxis/mcp`;

const config = (server: string) => `{
  "mcpServers": {
    "praxis": {
      ${server}
    }
  }
}`;

export const AGENT_CONNECTIONS: ReadonlyArray<{ id: string; label: string; steps: Step[] }> = [
  {
    id: "claude-desktop",
    label: "Claude Desktop",
    steps: [
      {
        text: "Open Settings, then Connectors, then Add, then Add custom connector. Enter this address, name it praxis and choose No sign-in. On Team and Enterprise plans an owner adds it.",
        code: PRAXIS_MCP_URL,
        mcp: true,
      },
      { text: "Start a new chat and describe your idea. A chat goes as far as the plan, then hands you the command and the PRD." },
    ],
  },
  {
    id: "claude-code",
    label: "Claude Code",
    steps: [
      { text: "Add the connector.", code: `claude mcp add --transport http praxis ${PRAXIS_MCP_URL}`, mcp: true },
      {
        text: "It is added for the current folder; for every project, add --scope user right after claude mcp add. Check it with claude mcp list, then describe your idea.",
      },
    ],
  },
  {
    id: "codex",
    label: "Codex",
    steps: [
      { text: "Add the connector.", code: `codex mcp add praxis --url ${PRAXIS_MCP_URL}`, mcp: true },
      { text: "Check it with codex mcp list, then describe your idea." },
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
        text: "Add the connector and save. Antigravity names a remote server's address serverUrl.",
        code: config(`"serverUrl": "${PRAXIS_MCP_URL}"`),
        mcp: true,
      },
      { text: "If the server does not appear, restart Antigravity. Then describe your idea." },
    ],
  },
  {
    id: "other",
    label: "Other agents",
    steps: [
      {
        text: "Add a remote, streamable HTTP server to your agent's MCP settings. Most accept this shape; check its documentation for the file and key names.",
        code: config(`"type": "http",\n      "url": "${PRAXIS_MCP_URL}"`),
        mcp: true,
      },
      { text: "No MCP? Your agent can read the docs index and run the CLI with --json.", code: `${SITE_URL}/llms.txt` },
    ],
  },
];
