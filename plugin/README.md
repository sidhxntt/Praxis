# Praxis plugin for Claude Code

This plugin lets Claude create projects with Praxis from a plain
description, and change them afterwards. It adds:

- the `praxiflow` MCP server (`npx -y praxiflow@latest mcp`), with the
  tools `list_options`, `validate_config`, `propose_config`, `dry_run` and
  `create_project` for new projects, and `add_module`, `doctor`,
  `doctor_fix` and `diff` for a project Praxis already generated;
- the `praxiflow` skill, which teaches Claude the flow: ask what the user
  is building, propose a configuration and explain each choice, preview
  it, create it, and hand over the next steps; and later add a module with
  a preview first, check the project and show what changed.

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

The MCP server needs Node.js 20 or newer and praxiflow 1.4.5 or later, the first
release with the `mcp` command (1.4.4, npm's `latest` until 1.4.5 is published, has
none, so `npx -y praxiflow@latest mcp` fails until then). Check the plugin with
`claude plugin validate ./plugin`.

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
