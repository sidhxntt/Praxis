# Use Praxis with your agent

This page is for people who build **with** Praxis through a coding agent. If you are changing Praxis itself, read the [agent guide](agent-guide.md) instead.

The full instructions are on the documentation site:

- [Connect your agent](https://praxissflow.netlify.app/docs/get-started/connect-your-agent): Claude Code, Cursor, any MCP client, or the CLI with `--json`.
- [Your first prompt](https://praxissflow.netlify.app/docs/get-started/first-prompt): what to ask for, and what the agent does with it.
- [MCP tools](https://praxissflow.netlify.app/docs/reference/mcp-tools): every tool of both servers.

## In short

You need Node.js 20 or newer.

In Claude Code, install the plugin, which adds the `praxiflow` MCP server and a skill that teaches the flow:

```text
/plugin marketplace add sidhxntt/Praxis
/plugin install praxiflow@praxis
```

Any other MCP client needs this server:

```json
{
  "mcpServers": {
    "praxiflow": { "command": "npx", "args": ["-y", "praxiflow@latest", "mcp"] }
  }
}
```

Without MCP, every command takes `--json` and prints one JSON document, a failure included. The [exit code](cli-commands.md#exit-codes) says what happened. An agent must not start the interactive builder (`praxiflow` with no flags outside a project): it needs a person.

The tool inputs are also listed in [CLI commands](cli-commands.md#mcp-tools), and [Agent foundation](agent-foundation.md) explains what a generated project tells an agent.
