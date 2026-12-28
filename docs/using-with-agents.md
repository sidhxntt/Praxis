# Use Praxis with your agent

This page is for people who build **with** Praxis through a coding agent. If you are changing Praxis itself, read the [agent guide](agent-guide.md) instead.

An agent can use Praxis in three ways. All three run the same operations and return the same JSON.

| Your agent | Use |
| --- | --- |
| Claude Code | [The plugin](#claude-code-the-plugin): the MCP server and a skill that teaches the flow |
| Any other MCP client | [The MCP server](#any-mcp-client) |
| No MCP | [The CLI with `--json`](#without-mcp-the-cli) |

You need Node.js 20 or newer.

## Claude Code: the plugin

In a Claude Code session:

```text
/plugin marketplace add sidhxntt/Praxis
/plugin install praxiflow@praxis
```

Or from a terminal:

```bash
claude plugin marketplace add sidhxntt/Praxis
claude plugin install praxiflow@praxis
```

Restart the session, then ask for what you want:

> Build a booking site for my yoga studio where clients log in.

The plugin adds the `praxiflow` MCP server and the `praxiflow` skill. For only the server, without the skill:

```bash
claude mcp add praxiflow -- npx -y praxiflow@latest mcp
```

## Any MCP client

Add this server to your client's MCP configuration. The file and its location differ between clients, so see your client's documentation.

```json
{
  "mcpServers": {
    "praxiflow": { "command": "npx", "args": ["-y", "praxiflow@latest", "mcp"] }
  }
}
```

The server speaks MCP over stdio and has these tools:

| For | Tools |
| --- | --- |
| A new project | `propose_config`, `list_options`, `validate_config`, `dry_run`, `create_project` |
| Feature code | `add_resource`, `add_endpoint`, `add_function`, `add_internal`, `add_rpc`, `add_job`, `add_migration` |
| A generated project | `status`, `explain`, `verify`, `sync`, `add_module`, `doctor`, `doctor_fix`, `diff`, `upgrade` |

The inputs of each tool are in [CLI commands](cli-commands.md#mcp-tools).

## Without MCP: the CLI

Every command below runs without a terminal and prints one JSON document with `--json`, a failure included.

```bash
npx praxiflow propose "a booking site for my yoga studio where clients log in" --json
npx praxiflow yoga-studio --type fullstack --stack express --auth jwt --dry-run --json
npx praxiflow yoga-studio --type fullstack --stack express --auth jwt --json
cd yoga-studio
npx praxiflow add resource bookings --fields "startsAt:datetime,clientId:ref(users)" --json
npx praxiflow verify --fast --json
```

The generators and `verify` run the project's own tools (on Express, `add resource` writes its migration with the project's Prisma CLI), so let `create` install the dependencies. If you create with `--no-install`, install them before the next step. Without them the command exits 3 and writes nothing. Through MCP, `create_project` does not install unless you pass `install: true`.

An agent must not start the interactive builder (`praxiflow` with no flags outside a project): it needs a person. `praxiflow options --json` lists every question and value.

The [exit code](cli-commands.md#exit-codes) says what happened: 0 success, 1 problems found, 2 usage error, 3 a missing tool, 4 a composition conflict, 5 a failed install or `git init`, 130 interrupted.

## The flow to ask for

1. **Propose** a configuration from your own words, and confirm it.
2. **Create** the project, after a dry run.
3. **Generate** each feature (`add_resource`, `add_endpoint` and the others) instead of writing its structure by hand.
4. **Edit** the generated code.
5. **Verify**, and fix every finding until `ok` is true. Docker is needed for the full run; `fast` skips the running stack.

## What the project tells the agent

A generated project carries its own instructions, so an agent without the plugin can still work in it:

- `AGENTS.md`, `CLAUDE.md` and `ARCHITECTURE.md`: the layers, rules and commands.
- `praxis.architecture.json`: the machine-readable record `verify` enforces. Generated for every backend.
- With a frontend: `DESIGN.md`, and the [design and agent kit](design-kit.md).

A prompt that works with any agent:

> Read AGENTS.md. Before adding code, run `npx praxiflow explain <path>`. Add features with the `praxiflow add` generators. Run `npx praxiflow verify --json` and fix every finding before you say you are done.

See [Agent foundation](agent-foundation.md) for how the record, generators and enforcement fit together.
