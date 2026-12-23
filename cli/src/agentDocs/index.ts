import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { PraxisConfig } from "../config/schema";
import { regenerateCommand, renderAgents } from "./agents";
import { findAnchors } from "./anchors";
import { renderArchitecture } from "./architecture";
import { ciChecks, flowCommands, flowPackages, proCommands } from "./commands";
import { frontendDirectory, RenderContext } from "./context";
import { DESIGN_KIT_PROBE, designKitClaudeLines } from "./designKit";
import { appendNextManagedBlocks, NEXT_AGENTS_MD, nextManagedBlocks } from "./frameworks";
import { loadLibrary } from "./library";
import { code, fence } from "./markdown";
import { describeModules } from "./modules";
import { joinPath, scanProject } from "./project";

export { regenerateCommand } from "./agents";

export interface AgentDocsOptions {
  templatesRoot: string;
  praxisVersion: string;
  /** The resolved module list, in composition order. */
  modules: readonly string[];
}

export interface AgentDocs {
  "AGENTS.md": string;
  "ARCHITECTURE.md": string;
  "CLAUDE.md": string;
  /** The section appended to the root README.md. */
  readmeSection: string;
  /**
   * Files a framework writes on its first run, keyed by project path:
   * frontend/AGENTS.md with Next.js's managed blocks in a full-stack Next.js
   * project. In a Next.js frontend project the blocks end the root AGENTS.md.
   */
  frameworkFiles: Record<string, string>;
}

/** Claude Code reads CLAUDE.md; the @ import pulls AGENTS.md in. */
export const CLAUDE_MD = "Read @AGENTS.md before changing this project: it has the commands, the rules CI enforces and the map in ARCHITECTURE.md.\n";

/** CLAUDE.md, with foundation.design's pointers when the project has the kit. */
function claudeMd(config: PraxisConfig, designKit: boolean): string {
  const frontend = frontendDirectory(config);
  return designKit && frontend !== undefined ? `${CLAUDE_MD}\n${designKitClaudeLines(frontend)}\n` : CLAUDE_MD;
}

export const README_MARKER ="## Working on this project with agents";

/**
 * Renders AGENTS.md, ARCHITECTURE.md and CLAUDE.md for the project in `root`
 * from its files and the resolved manifests, without writing anything.
 */
export async function renderAgentDocs(
  root: string,
  config: PraxisConfig,
  options: AgentDocsOptions,
): Promise<AgentDocs> {
  const [project, library] = await Promise.all([scanProject(root), loadLibrary(options.templatesRoot)]);
  const context: RenderContext = {
    config,
    project,
    praxisVersion: options.praxisVersion,
    modules: options.modules,
    contributions: await describeModules(options.modules, library, options.templatesRoot, config, project),
    anchors: findAnchors(project, config, library),
    commands: config.projectType === "pro-backend" ? proCommands(project, config) : flowCommands(project, config),
    checks: ciChecks(project),
    packages: flowPackages(project, config),
  };
  let agents = renderAgents(context);
  if (nextAppDirectory(config) === "") agents = appendNextManagedBlocks(agents, nextManagedBlocks(NEXT_AGENTS_MD));
  return {
    frameworkFiles: frameworkAgentFiles(config),
    "AGENTS.md": agents,
    "ARCHITECTURE.md": renderArchitecture(context),
    "CLAUDE.md": claudeMd(config, project.files.has(DESIGN_KIT_PROBE)),
    readmeSection: readmeSection(options.praxisVersion, config.name),
  };
}

/**
 * Writes the agent files into `root` and links them from the root README.md.
 * Composition calls this on the staging folder, so the files describe exactly
 * what was written and appear atomically with the rest of the project.
 */
export async function writeAgentDocs(
  root: string,
  config: PraxisConfig,
  options: AgentDocsOptions,
): Promise<void> {
  const docs = await renderAgentDocs(root, config, options);
  await Promise.all([
    writeFile(path.join(root, "AGENTS.md"), docs["AGENTS.md"]),
    writeFile(path.join(root, "ARCHITECTURE.md"), docs["ARCHITECTURE.md"]),
    writeFile(path.join(root, "CLAUDE.md"), docs["CLAUDE.md"]),
    ...Object.entries(docs.frameworkFiles).map(([file, contents]) =>
      writeFile(path.join(root, ...file.split("/")), contents)),
  ]);
  await replaceReadmeSection(root, config, docs.readmeSection);
}

/**
 * Ends the root README.md with the section that introduces the agent files
 * (replacing an earlier one). `bullets` describe the files; the section adds
 * how to regenerate the project with the same Praxis version.
 */
export async function appendReadmeSection(
  root: string,
  config: PraxisConfig,
  bullets: string,
  version: string,
): Promise<void> {
  await replaceReadmeSection(root, config, readmeSection(version, config.name, bullets));
}

/**
 * Files a framework writes on its first run, keyed by project path:
 * frontend/AGENTS.md with Next.js's managed blocks in a full-stack Next.js
 * project. In a Next.js frontend project the blocks end the root AGENTS.md.
 */
export function frameworkAgentFiles(config: PraxisConfig): Record<string, string> {
  const nextApp = nextAppDirectory(config);
  return nextApp ? { [joinPath(nextApp, "AGENTS.md")]: NEXT_AGENTS_MD } : {};
}

async function replaceReadmeSection(root: string, config: PraxisConfig, section: string): Promise<void> {
  const readmePath = path.join(root, "README.md");
  let readme = "";
  try {
    readme = await readFile(readmePath, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    readme = `# ${config.name}\n`;
  }
  const marker = readme.indexOf(README_MARKER);
  const base = marker === -1 ? readme : readme.slice(0, marker);
  await writeFile(readmePath, `${base.replace(/\s*$/, "")}\n\n${section}`);
}

/** Folder of the Next.js app, where `next dev` writes its AGENTS.md blocks. */
function nextAppDirectory(config: PraxisConfig): string | undefined {
  if (config.projectType === "pro-backend" || config.frontend?.framework !== "next") return undefined;
  return frontendDirectory(config);
}

const AGENT_FILE_BULLETS = `- ${code("AGENTS.md")} has the commands, the rules CI enforces, the \`@praxis:\` anchors and the conventions to follow. Coding agents such as Codex and Cursor read it automatically, and ${code("CLAUDE.md")} points Claude Code at it.
- ${code("ARCHITECTURE.md")} maps the request flow, startup and shutdown order, configuration and the modules Praxis composed.
`;

function readmeSection(version: string, name: string, bullets: string = AGENT_FILE_BULLETS): string {
  return `${README_MARKER}

${bullets}
This project was generated by Praxis ${version} from ${code("praxis.config.json")}. To regenerate it with the same version into a new folder:

${fence("sh", [regenerateCommand(version, name)])}
`;
}
