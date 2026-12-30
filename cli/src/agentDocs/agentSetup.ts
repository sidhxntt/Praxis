import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * How a coding agent is connected to a generated project: the project's
 * .mcp.json and the same two servers in the files Cursor, Antigravity and Codex
 * read, the commands that add them by hand, and the first prompt the screen
 * after creation shows.
 */

export const MCP_CONFIG_FILE = ".mcp.json";
/** Cursor's project file: https://cursor.com/docs/mcp */
export const CURSOR_CONFIG_FILE = ".cursor/mcp.json";
/** Antigravity's workspace file, where a remote server's key is serverUrl: https://antigravity.google/docs/mcp */
export const ANTIGRAVITY_CONFIG_FILE = ".agents/mcp_config.json";
/** Codex's project file, read only in a project the user trusts: https://developers.openai.com/codex/mcp */
export const CODEX_CONFIG_FILE = ".codex/config.toml";
/** The folders that hold the three files above. */
export const AGENT_CONFIG_DIRECTORIES: readonly string[] = [CURSOR_CONFIG_FILE, ANTIGRAVITY_CONFIG_FILE, CODEX_CONFIG_FILE]
  .map((file) => file.split("/")[0]);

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

/** An mcpServers document, formatted as Prettier formats it. */
function mcpServersJson(servers: Record<string, Record<string, string | string[]>>): string {
  const entries = Object.entries(servers).map(([name, server]) => {
    const fields = Object.entries(server).map(([key, value]) => {
      const text = Array.isArray(value) ? `[${value.map((item) => JSON.stringify(item)).join(", ")}]` : JSON.stringify(value);
      return `      ${JSON.stringify(key)}: ${text}`;
    });
    return `    ${JSON.stringify(name)}: {\n${fields.join(",\n")}\n    }`;
  });
  return `{\n  "mcpServers": {\n${entries.join(",\n")}\n  }\n}\n`;
}

const serverArgs = (version: string) => ["-y", `praxiflow@${version}`, "mcp"];

export function renderCursorConfig(version: string): string {
  return mcpServersJson({
    [DOCS_MCP_NAME]: { url: DOCS_MCP_URL },
    praxiflow: { type: "stdio", command: "npx", args: serverArgs(version) },
  });
}

export function renderAntigravityConfig(version: string): string {
  return mcpServersJson({
    [DOCS_MCP_NAME]: { serverUrl: DOCS_MCP_URL },
    praxiflow: { command: "npx", args: serverArgs(version) },
  });
}

export function renderCodexConfig(version: string): string {
  const args = serverArgs(version).map((value) => JSON.stringify(value)).join(", ");
  return `[mcp_servers.${DOCS_MCP_NAME}]
url = ${JSON.stringify(DOCS_MCP_URL)}

[mcp_servers.praxiflow]
command = "npx"
args = [${args}]
`;
}

/** .mcp.json and the same two servers for Cursor, Antigravity and Codex. */
export async function writeMcpConfig(root: string, version: string): Promise<void> {
  const files: ReadonlyArray<readonly [string, string]> = [
    [MCP_CONFIG_FILE, renderMcpConfig(version)],
    [CURSOR_CONFIG_FILE, renderCursorConfig(version)],
    [ANTIGRAVITY_CONFIG_FILE, renderAntigravityConfig(version)],
    [CODEX_CONFIG_FILE, renderCodexConfig(version)],
  ];
  for (const [file, contents] of files) {
    const target = path.join(root, ...file.split("/"));
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, contents);
  }
}

function fromVersion(version: string, major: number, minor: number, patch = 0): boolean {
  const [ours, oursMinor, oursPatch] = version.split(".").map((part) => Number.parseInt(part, 10));
  return ours > major || (ours === major && (oursMinor > minor || (oursMinor === minor && oursPatch >= patch)));
}

/**
 * Whether the agent files written for `version` mention .mcp.json. Praxis
 * writes it from 2.1.0; `praxiflow sync` renders an older project's files from
 * its record's version, so their text must not change under a newer CLI.
 */
export function mentionsMcpConfig(version: string): boolean {
  return fromVersion(version, 2, 1);
}

/** The same for the Cursor, Antigravity and Codex files, from 2.3.0. */
export function mentionsAgentConfigs(version: string): boolean {
  return fromVersion(version, 2, 3);
}

/** The "How to work here" section is written from 2.5.0, so sync leaves older projects' files as they are. */
export function mentionsHowToWork(version: string): boolean {
  return fromVersion(version, 2, 5);
}

/** praxiflow verify checks a full-stack project's frontend from the release after 2.5.1, and AGENTS.md says so from then. */
export function verifyChecksFrontend(version: string): boolean {
  return fromVersion(version, 2, 5, 2);
}

/**
 * From the release after 2.6.0, a database passed in as an argument is an error of
 * doctor --architecture, and the agent files tell the rules a check enforces from the
 * ones that are guidance. In a project an older version wrote, the first only warns.
 */
export function checksPassedDatabase(version: string): boolean {
  return fromVersion(version, 2, 6, 1);
}

const PRD_LINE =
  "**Read first:** `docs/PRD.md`, if it exists. It is the product requirements the person approved: build what it says, and ask before building something it does not.";

/** What an agent does by default in a project with a backend: habits, not locks. */
export function howToWork(version: string): string {
  const praxis = `npx praxiflow@${version}`;
  return [
    "## How to work here",
    PRD_LINE,
    "**Run these by default, without being asked:**",
    [
      `1. When you start: \`${praxis} status\` (what the project is and what to do next).`,
      `2. After each change: \`${praxis} doctor --architecture\` (layer rules and drift; about a second).`,
      `3. When a feature is done: \`${praxis} verify --fast\`. Fix every finding before you say it is done; if it still fails after two tries, tell the person. It needs Docker for the database tests.`,
    ].join("\n"),
    "**Run these only when there is a reason:**",
    [
      `- \`${praxis} verify\` (the full run, minutes): before a release or deploy, or after changing the database, Docker or sign-in.`,
      `- \`${praxis} explain <path>\`: before you create or move a file and are not sure where it goes.`,
      `- \`${praxis} sync\`: after adding or removing a feature folder by hand, or when \`status\` says the agent files are out of date.`,
      `- \`${praxis} doctor --fix\` and \`${praxis} upgrade\`: they change files, so show the preview and ask first.`,
      `- \`${praxis} diff\`, \`view\` and \`templates\`: when the person asks what changed, to see the project, or to change its design.`,
    ].join("\n"),
    "Add structure with a generator (below), then edit the code it writes. Never hand-roll what a generator covers.",
  ].join("\n\n");
}

/** The same for a frontend-only project, which has no architecture record. */
export function howToWorkFrontend(version: string): string | false {
  if (!mentionsHowToWork(version)) return false;
  return [
    "## How to work here",
    PRD_LINE.replace(/`/g, ""),
    "**Run these by default, without being asked:**",
    [
      "1. After each change: `npm run lint`.",
      "2. When a feature is done: the checks under \"Before you finish a change\". Fix every failure before you say it is done; if it still fails after two tries, tell the person.",
    ].join("\n"),
    "**Run these only when there is a reason:**",
    [
      `- \`npx praxiflow@${version} doctor\`: after a refactor or a dependency change.`,
      `- \`npx praxiflow@${version} doctor --fix\` and \`upgrade\`: they change files, so show the preview and ask first.`,
      `- \`npx praxiflow@${version} view\` and \`templates\`: when the person asks to see the project or change its design.`,
    ].join("\n"),
  ].join("\n\n");
}

/** "Changing the landing page": praxiflow templates is new in 2.5.0, so older projects' files stay as they are. */
export function templateChangeSection(version: string, frontend: string): string | false {
  if (!fromVersion(version, 2, 5)) return false;
  const folder = frontend ? `\`${frontend}/\`` : "the project";
  return [
    "## Changing the landing page",
    "Praxis does not swap the template of an existing project: you do, by copying from a temporary project.",
    [
      `1. Run \`npx praxiflow@${version} templates --framework <this project's framework> --out <a new temporary folder>\` (add \`--language javascript\` for JavaScript). The person picks a template or the starter page in their browser; the command lists the files to copy.`,
      `2. Copy those files into ${folder}: the home page, its components, its public pictures and fonts, the media lock and its fetch script, theme.css, DESIGN.md and NOTICE. Add to package.json the scripts and dependencies the new page needs, and to .gitignore its new lines, keeping every line already there.`,
      "3. Never overwrite a file the person edited without showing them the difference and asking. Copy the project's own Design decisions section into the new DESIGN.md, and keep site.json and the SEO files.",
      "4. Keep the earlier template's component and pictures: praxis.config.json still records it, so doctor reports them if they are gone.",
      `5. If the new page is a template, run the media script its package.json adds. Then run \`npx praxiflow@${version} verify\` and delete the temporary folder.`,
    ].join("\n"),
  ].join("\n\n");
}

/** The sentence about the other three files, for the agent files and the screens. */
export function otherAgentConfigs(quote: (file: string) => string = (file) => file): string {
  return `${quote(CURSOR_CONFIG_FILE)} (Cursor), ${quote(ANTIGRAVITY_CONFIG_FILE)} (Antigravity) and ${quote(CODEX_CONFIG_FILE)} (Codex, in a project you trust)`;
}

/**
 * The first prompt to give an agent in a new project, the same for every
 * project type. Word for word FIRST_PROMPT_BODY in web/lib/first-prompt.ts.
 */
export const FIRST_PROMPT_BODY = `You are working in a project created by Praxis.
1. Learn it. Read AGENTS.md, ARCHITECTURE.md, README.md, praxis.config.json, and praxis.architecture.json and docs/PRD.md if they exist. If the praxiflow and praxis-docs MCP servers are not connected, tell me how to connect them. Use praxis-docs for how Praxis works and what it can't do.
2. Brief me. Run \`npx praxiflow status\`, then show what was created: the stack, folders, features, sign-in and deploy targets, and which parts are ready and which are still empty.
3. Set it up. Do the README's setup steps: dependencies, settings files, database and migrations. Ask me for any key or account you need. Never invent one.
4. Check it. Run \`npx praxiflow doctor\` and \`npx praxiflow verify --fast\`, plus the frontend's own lint, tests and build if there is one, and fix what fails. Start the app, tell me where to open it, and offer \`npx praxiflow view\`.
5. Get going. Give me a short list of what to do next, in order. If there is a PRD, propose the first feature from it. If not, ask me what to build. Wait for my go-ahead.
While building, add features with \`npx praxiflow add\` and run \`npx praxiflow explain\` before adding or moving files, where the project supports them, and run verify before you say anything is done.`;
