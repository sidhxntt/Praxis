# Praxis plugin for Claude Code

This plugin lets Claude create projects with Praxis from a plain
description. It adds:

- the `praxiflow` MCP server (`npx -y praxiflow@latest mcp`), with the
  tools `list_options`, `validate_config`, `propose_config`, `dry_run` and
  `create_project`;
- the `praxiflow` skill, which teaches Claude the flow: ask what the user
  is building, propose a configuration and explain each choice, preview
  it, create it, and hand over the next steps.

## Install

From a Claude Code session:

```text
/plugin marketplace add sidhxntt/Praxis
/plugin install praxiflow@praxis
```

Or load it from a checkout while developing:

```bash
claude --plugin-dir ./plugin
```

The MCP server needs Node.js 20 or newer and a Praxis release that has the
`mcp` command. Check the plugin with `claude plugin validate ./plugin`.

## Without the plugin

Any MCP client can run the server directly:

```json
{
  "mcpServers": {
    "praxiflow": { "command": "npx", "args": ["-y", "praxiflow@latest", "mcp"] }
  }
}
```

Agents without MCP can use the CLI with `--json`; see `praxiflow --help`.
