import { existsSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { composeProject } from "../composer/compose";
import { readConfigFile } from "../config/load";
import { praxisVersion, toConfigRecord } from "../config/record";
import { finishStaging } from "../generator/generate";
import { recordedDecisionDate, recordedFeatures } from "../generator/foundation";
import { resolveModules } from "../config/resolver";
import { PraxisConfig } from "../config/schema";
import { readTree, Tree } from "./tree";

export const CONFIG_FILE = "praxis.config.json";

export function defaultTemplatesRoot(): string {
  // src/lifecycle and dist/lifecycle both sit two levels below the package root.
  return path.resolve(__dirname, "../../templates");
}

export interface LoadedProject {
  root: string;
  config: PraxisConfig;
  /** praxis.config.json exactly as stored, including fields this version does not model. */
  record: Record<string, unknown>;
  /** The Praxis version that wrote the project, when the record says. */
  writtenBy?: string;
  notes: string[];
}

/**
 * Finds the project that contains `start`: the nearest folder at or above it
 * with a praxis.config.json, without leaving the Git work tree it is in.
 */
export function findProjectRoot(start: string): string | undefined {
  let directory = path.resolve(start);
  for (;;) {
    if (existsSync(path.join(directory, CONFIG_FILE))) return directory;
    if (existsSync(path.join(directory, ".git"))) return undefined;
    const parent = path.dirname(directory);
    if (parent === directory) return undefined;
    directory = parent;
  }
}

/**
 * What every project command says outside a project, in the terminal, with
 * --json and from the MCP tools: what is wrong with what was looked for, and
 * what to do about it.
 */
export function notAProject(start: string): { message: string; fix: string } {
  return {
    message: `${path.resolve(start)} is not a Praxis project: there is no ${CONFIG_FILE} in it or in the folders above it.`,
    fix: "Run the command inside a project Praxis generated, or pass that project's folder with --project <dir>. To create a project: npx praxiflow <name>.",
  };
}

/** A project command run outside a project: code project_not_found, exit code 2. */
export class ProjectNotFoundError extends Error {
  readonly exitCode = 2;
  constructor(start: string) {
    const { message, fix } = notAProject(start);
    super(`${message}\n${fix}`);
    this.name = "ProjectNotFoundError";
  }
}

export async function loadProject(
  start: string,
  runningVersion: string = praxisVersion(),
): Promise<LoadedProject> {
  const root = findProjectRoot(start);
  if (!root) throw new ProjectNotFoundError(path.resolve(start));
  const file = path.join(root, CONFIG_FILE);
  const record = JSON.parse(await readFile(file, "utf8")) as Record<string, unknown>;
  const { config, notes } = await readConfigFile(file, runningVersion);
  return {
    root,
    config,
    record,
    writtenBy: typeof record.praxisVersion === "string" ? record.praxisVersion : undefined,
    notes: notes.filter((note) => !note.startsWith("This configuration was written by Praxis")),
  };
}

export interface Foundation {
  /** The composed project folder. */
  directory: string;
  tree: Tree;
  modules: string[];
  dispose(): Promise<void>;
}

/**
 * Composes `config` with the running templates into a temporary folder: the
 * foundation a project with this configuration starts from today. Composition
 * is deterministic, so the same config and version give the same tree.
 */
export async function composeFoundation(
  config: PraxisConfig,
  options: {
    templatesRoot?: string;
    recordVersion?: string;
    /**
     * The project whose foundation this is: its decision record's date, the
     * features its record lists (the generators' resources) and its feature
     * folders (what praxiflow sync records) are kept.
     */
    projectRoot?: string;
  } = {},
): Promise<Foundation> {
  const parent = await mkdtemp(path.join(os.tmpdir(), "praxis-foundation-"));
  const directory = path.join(parent, config.name);
  const templatesRoot = options.templatesRoot ?? defaultTemplatesRoot();
  const modules = resolveModules(config, { templatesRoot });
  try {
    const version = options.recordVersion ?? praxisVersion();
    const decisionDate = options.projectRoot ? await recordedDecisionDate(options.projectRoot) : undefined;
    const features = options.projectRoot ? await recordedFeatures(options.projectRoot) : undefined;
    await composeProject(config, modules, {
      templatesRoot,
      destination: directory,
      record: toConfigRecord(config, version),
      // Same .checkov.yaml, agent files and fingerprints as a fresh project, so add carries
      // their updates and doctor and diff do not report them as drift.
      beforePublish: (staging) => finishStaging(staging, config, {
        templatesRoot,
        praxisVersion: version,
        modules,
        decisionDate,
        features,
        projectRoot: options.projectRoot,
      }),
    });
    return {
      directory,
      tree: await readTree(directory),
      modules,
      dispose: () => rm(parent, { recursive: true, force: true }),
    };
  } catch (error) {
    await rm(parent, { recursive: true, force: true });
    throw error;
  }
}

/** Compares dotted versions numerically; a pre-release sorts before its release. */
export function compareVersions(left: string, right: string): number {
  const parse = (value: string) => {
    const [core, pre] = value.split("-", 2);
    return { parts: core.split(".").map((part) => Number.parseInt(part, 10) || 0), pre };
  };
  const a = parse(left);
  const b = parse(right);
  for (let index = 0; index < Math.max(a.parts.length, b.parts.length); index += 1) {
    const difference = (a.parts[index] ?? 0) - (b.parts[index] ?? 0);
    if (difference !== 0) return Math.sign(difference);
  }
  if (a.pre && !b.pre) return -1;
  if (!a.pre && b.pre) return 1;
  if (a.pre && b.pre) return a.pre < b.pre ? -1 : a.pre > b.pre ? 1 : 0;
  return 0;
}
