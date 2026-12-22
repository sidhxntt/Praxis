// The agent step: Claude Code in headless mode (`claude -p`), with a pinned
// version, a pinned model, a turn limit and a wall-clock limit. The transcript
// is kept as newline-delimited JSON, exactly as the CLI streams it.
//
// Model access is either an API key (ANTHROPIC_API_KEY) or the owner's Claude
// subscription (CLAUDE_CODE_OAUTH_TOKEN, from `claude setup-token`). The runner
// passes whichever is set and records which one, never its value.

/** The Claude Code version every run is pinned to (npm, checked 2026-12-22). */
export const CLAUDE_CODE_VERSION = "2.1.355";

/** Where the credentials come from, and what the container needs. */
export function credentials(env = process.env) {
  if (env.CLAUDE_CODE_OAUTH_TOKEN) return { kind: "subscription", variable: "CLAUDE_CODE_OAUTH_TOKEN" };
  if (env.ANTHROPIC_API_KEY) return { kind: "api-key", variable: "ANTHROPIC_API_KEY" };
  return { kind: "none", variable: null };
}

/**
 * The headless Claude Code command for one run. Every limit is explicit, so
 * the arms differ only in what the repository contains and whether the MCP
 * server is configured.
 *
 * @param {{ prompt: string, model: string, maxTurns: number, mcpConfig?: string|null, allowedTools?: string[] }} options
 */
export function agentCommand(options) {
  if (!options.model) throw new Error("--model is required: pin the model id the study is run with");
  if (!Number.isInteger(options.maxTurns) || options.maxTurns < 1) throw new Error("maxTurns must be a whole number");
  const command = [
    "claude",
    "--print",
    "--model",
    options.model,
    "--max-turns",
    String(options.maxTurns),
    "--output-format",
    "stream-json",
    "--verbose",
    "--permission-mode",
    "acceptEdits",
  ];
  if (options.mcpConfig) command.push("--mcp-config", options.mcpConfig, "--strict-mcp-config");
  if (options.allowedTools?.length) command.push("--allowed-tools", options.allowedTools.join(","));
  command.push(options.prompt);
  return command;
}

/** The MCP configuration arm C is given: the project's own Praxis tools. */
export function mcpConfig(praxisCommand) {
  return { mcpServers: { praxis: { command: praxisCommand[0], args: [...praxisCommand.slice(1), "mcp"] } } };
}

/**
 * What a run is allowed to do. Everything the task needs and nothing that
 * reaches outside the repository; the same list for every arm.
 */
export const ALLOWED_TOOLS = ["Read", "Write", "Edit", "Glob", "Grep", "Bash", "TodoWrite", "Task"];
