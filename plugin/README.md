# Praxis plugin for Claude Code

Other agents and setups: [Use Praxis with your agent](../docs/using-with-agents.md).

This plugin lets Claude build with Praxis, the architecture foundation for
agentic development: propose and create a production-ready project from a
plain description, add every feature through the generators, and check the
work with `verify`. It adds:

- the `praxiflow` MCP server (`npx -y praxiflow@latest mcp`), with the
  tools `list_options`, `validate_config`, `propose_config`, `dry_run` and
  `create_project` for new projects; `choose_template` and `template_choice`
  to pick a landing-page template in the local gallery (a chat without a
  terminal uses the [website's previews](https://praxissflow.netlify.app/preview)); the generators `add_resource`,
  `add_endpoint`, `add_job`, `add_migration`, `add_function`,
  `add_internal` and `add_rpc`; and `verify`, `explain`, `status`, `sync`,
  `add_module`, `doctor`, `doctor_fix`, `diff`, `upgrade` and `view` for a
  project Praxis generated; and `client` for an OpenAPI file. Each tool takes the same inputs and returns the same
  JSON as the CLI command it names;
- the `praxis-docs` MCP server (`https://praxissflow.netlify.app/mcp`): the
  Praxis documentation, read-only and without a login, with the tools
  `search_docs`, `read_page` and `list_pages`;
- the `praxiflow` skill, which teaches Claude the flow: propose a
  configuration and explain each choice, create the project, use the
  generators for every feature, edit the generated code, and run `verify`
  until it passes; and later add modules, check, diff and upgrade the
  project with a preview first.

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

The `praxiflow` server needs Node.js 20 or newer. Its tools above are those of
praxiflow 2.5.0; `npx -y praxiflow@latest mcp` runs the latest release from
npm. Check the plugin with `claude plugin validate ./plugin`.

## Without the plugin

Any MCP client can use the two servers directly:

```json
{
  "mcpServers": {
    "praxiflow": { "command": "npx", "args": ["-y", "praxiflow@latest", "mcp"] },
    "praxis-docs": { "type": "http", "url": "https://praxissflow.netlify.app/mcp" }
  }
}
```

Agents without MCP can use the CLI with `--json`; see `praxiflow --help`.
