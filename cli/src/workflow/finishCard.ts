import { readdirSync } from "node:fs";
import path from "node:path";
import { AGENT_SETUPS, DOCS_MCP_SETUP, firstPrompt, MCP_CONFIG_FILE, MCP_SETUP, OTHER_AGENTS_SETUP } from "../agentDocs/agentSetup";
import { columns, displayPath, wrapWords } from "../cli/text";
import { PraxisConfig } from "../config/schema";
import { createTheme } from "../ui/theme";
import { configToCommand, describeConfig, humanNextSteps, learnMore, wrapCommand } from "./summary";

/**
 * The card printed at a terminal once a project is created: what it is, the
 * top of its tree, the steps to run it, the next three praxiflow commands, the
 * MCP setup commands and the first prompt for a coding agent. Colour is optional; without it the card is plain text
 * with the same layout (the snapshot in tests/workflow/finishCard.test.ts).
 * Runs without a terminal keep the plain "Next steps:" text.
 */

export { DOCS_MCP_SETUP, MCP_SETUP };

/** The three commands to reach for next, run inside the project. */
export const NEXT_COMMANDS: ReadonlyArray<readonly [string, string]> = [
  ["praxiflow", "status: architecture, health, what can be added"],
  ["praxiflow verify", "the checks CI runs, with a fix for each problem"],
  ["praxiflow add", "modules and feature code, wired into the architecture"],
];

const TREE_ENTRIES = 8;

/**
 * The project's top level: folders, then files, then the hidden ones, each
 * alphabetical; node_modules and .git left out.
 */
export function topLevelEntries(root: string): string[] {
  try {
    const entries = readdirSync(root, { withFileTypes: true }).filter((entry) => entry.name !== "node_modules" && entry.name !== ".git");
    const rank = (entry: { name: string; isDirectory(): boolean }) => (entry.name.startsWith(".") ? 2 : 0) + (entry.isDirectory() ? 0 : 1);
    return entries
      .sort((a, b) => rank(a) - rank(b) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
      .map((entry) => (entry.isDirectory() ? `${entry.name}/` : entry.name));
  } catch {
    return [];
  }
}

export interface FinishCardOptions {
  color: boolean;
  /** Adds the answer flags that make the same project without questions (after the builder). */
  showCommand?: boolean;
  width?: number;
  /** The top-level entries; read from the destination by default. */
  entries?: readonly string[];
  unicode?: boolean;
}

/** The prompt wrapped to `width`, keeping each `command` in backticks on one line. */
function wrapPrompt(prompt: string, width: number): string[] {
  const joined = prompt.replace(/`[^`]*`/g, (span) => span.replace(/ /g, "\u0001"));
  return wrapWords(joined, width).map((line) => line.replace(/\u0001/g, " "));
}

export function formatFinishCard(
  config: PraxisConfig,
  destination: string,
  cwd: string,
  options: FinishCardOptions,
): string {
  const theme = createTheme(options.color);
  const width = options.width ?? 80;
  const unicode = options.unicode ?? true;
  const branch = unicode ? "├── " : "|-- ";
  const last = unicode ? "└── " : "`-- ";
  const section = (title: string) => ["", `  ${theme.heading(title)}`];
  const lines: string[] = [];

  lines.push(`  ${theme.ok(unicode ? "✓" : "ok")} ${theme.bold(theme.accent(config.name))}  ${theme.dim(`${displayPath(destination, cwd)}${path.sep}`)}`);
  lines.push("", ...columns(describeConfig(config), 2, width - 4).map((line) => `  ${line}`));

  const entries = options.entries ?? topLevelEntries(destination);
  if (entries.length) {
    lines.push(...section("Files"));
    const shown = entries.slice(0, TREE_ENTRIES);
    const more = entries.length - shown.length;
    lines.push(`    ${theme.dim(`${path.basename(destination)}/`)}`);
    shown.forEach((entry, index) => {
      const isLast = index === shown.length - 1 && more === 0;
      lines.push(`    ${theme.dim(isLast ? last : branch)}${entry}`);
    });
    if (more > 0) lines.push(`    ${theme.dim(`${last}and ${more} more`)}`);
  }

  lines.push(...section("Start it"));
  for (const step of humanNextSteps(config, destination, cwd)) {
    lines.push(`    ${step.startsWith("#") ? theme.dim(step) : theme.command(step)}`);
  }

  lines.push(...section("Next 3 commands"));
  const commandWidth = Math.max(...NEXT_COMMANDS.map(([command]) => command.length)) + 2;
  for (const [command, what] of NEXT_COMMANDS) {
    lines.push(`    ${theme.command(command.padEnd(commandWidth))}${theme.dim(what)}`);
  }

  lines.push(...section("Use it from your agent"));
  const note = `${MCP_CONFIG_FILE} in the project has both MCP servers. To add them by hand, inside the project folder:`;
  lines.push(...wrapWords(note, Math.min(width, 100) - 4).map((line) => `    ${theme.dim(line)}`));
  for (const { agent, commands } of AGENT_SETUPS) {
    lines.push(`    ${theme.dim(agent)}`);
    for (const command of commands) {
      lines.push(...wrapCommand(command, Math.min(width, 100) - 6).map((line) => `      ${theme.command(line)}`));
    }
  }
  lines.push(...wrapWords(OTHER_AGENTS_SETUP, Math.min(width, 100) - 4).map((line) => `    ${theme.dim(line)}`));

  lines.push(...section("First prompt for your agent"));
  lines.push(...wrapPrompt(firstPrompt(config), Math.min(width, 100) - 4).map((line) => `    ${line}`));

  const reading = learnMore(config, destination, cwd).filter(([label]) => !label.startsWith("praxiflow "));
  lines.push(...section("Learn more"));
  lines.push(...columns(reading).map((line) => `    ${line}`));

  if (options.showCommand) {
    lines.push(...section("Same project without questions"));
    lines.push(...wrapCommand(configToCommand(config), Math.min(width, 100) - 4).map((line) => `    ${line}`));
  }
  return lines.join("\n");
}
