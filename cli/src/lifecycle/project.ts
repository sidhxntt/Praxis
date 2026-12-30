import { existsSync, readdirSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { isUtf8 } from "node:buffer";
import { composeProject, ProjectPlan } from "../composer/compose";
import { readConfigFile } from "../config/load";
import { praxisVersion, toConfigRecord } from "../config/record";
import { finishStaging } from "../generator/generate";
import { recordedApiShape, recordedDecisionDate, recordedFeatures } from "../generator/foundation";
import { apiPrefixOf, withApiPrefix } from "../foundation/model";
import { DEFAULT_API_PREFIX } from "../foundation/types";
import { resolveModules } from "../config/resolver";
import { PraxisConfig } from "../config/schema";
import { isProvenanceFile } from "./fingerprints";
import { GoShape, goShape, goTree, withGoModule } from "./goProject";
import { createPathMatcher, readTree, Tree } from "./tree";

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
  /** Whether the exclude list in praxis.config.json covers a project path: a foundation file every command leaves alone. */
  excluded: (file: string) => boolean;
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

/** Praxis projects one or two folders below, such as server/ or apps/api/. */
function projectsBelow(start: string, depth = 2): string[] {
  let folders: string[];
  try {
    folders = readdirSync(start, { withFileTypes: true }).filter((entry) => entry.isDirectory() && !entry.name.startsWith(".") && entry.name !== "node_modules").map((entry) => entry.name).sort();
  } catch {
    return [];
  }
  return folders.flatMap((folder) => {
    if (existsSync(path.join(start, folder, CONFIG_FILE))) return [folder];
    return depth > 1 ? projectsBelow(path.join(start, folder), depth - 1).map((inner) => `${folder}/${inner}`) : [];
  });
}

/**
 * What every project command says outside a project, in the terminal, with
 * --json and from the MCP tools: what is wrong with what was looked for, and
 * what to do about it.
 */
export function notAProject(start: string): { message: string; fix: string } {
  const below = projectsBelow(path.resolve(start));
  if (below.length > 0) {
    return {
      message: `${path.resolve(start)} is not a Praxis project itself: there is no ${CONFIG_FILE} in it or in the folders above it. ${below.length === 1 ? "The project is" : "Projects are"} in ${below.join(", ")}.`,
      fix: `Run the command in that folder, or add --project ${below[0]}${below.length > 1 ? " (or another of them)" : ""}. With the MCP tools, pass "project": "${below[0]}".`,
    };
  }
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
    excluded: createPathMatcher(Array.isArray(record.exclude) ? record.exclude as string[] : []),
    notes: notes.filter((note) => !note.startsWith("This configuration was written by Praxis")),
  };
}

export interface Foundation {
  /** The composed project folder. */
  directory: string;
  /** Its files, with the API under the project's own prefix. */
  tree: Tree;
  modules: string[];
  /** The prefix the tree serves the API under; planned contributions need the same (servedPlan). */
  apiPrefix: string;
  /** Gin: the Go module and the migration tool the tree was written for, when they are the project's own; the same for servedPlan. */
  go?: GoShape;
  dispose(): Promise<void>;
}

/** The foundation's text files with "/api/v1" as the project's prefix. The same tree for a generated project. */
function servedTree(tree: Tree, prefix: string): Tree {
  if (prefix === DEFAULT_API_PREFIX) return tree;
  return new Map([...tree].map(([file, value]) => {
    // Decision records are the project's own text, composed as it has them.
    if (isProvenanceFile(file) || file.startsWith("docs/decisions/") || !isUtf8(value.contents)) return [file, value];
    const text = value.contents.toString("utf8");
    const served = withApiPrefix(text, prefix);
    return [file, served === text ? value : { ...value, contents: Buffer.from(served) }];
  }));
}

/** A plan's contributions with "/api/v1" as the project's prefix, so what a module wires in matches the served tree. */
export function servedPlan(plan: ProjectPlan, { apiPrefix: prefix, go }: Pick<Foundation, "apiPrefix" | "go">): ProjectPlan {
  if (prefix === DEFAULT_API_PREFIX && !go) return plan;
  const served = (text: string) => withGoModule(withApiPrefix(text, prefix), go);
  return {
    ...plan,
    contributions: plan.contributions.map((item) => {
      if (item.kind === "file") return isUtf8(item.contents) ? { ...item, contents: Buffer.from(served(item.contents.toString("utf8"))) } : item;
      if (item.kind === "env") return { ...item, lines: item.lines.map(served) };
      if (item.kind !== "patch") return item;
      return { ...item, replacement: served(item.replacement), definition: { ...item.definition, find: served(item.definition.find), replace: served(item.definition.replace) } };
    }),
  };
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
    /** praxiflow upgrade: the version the architecture record names as upgradedFrom. */
    upgradedFrom?: string;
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
    const apiPrefix = apiPrefixOf(options.projectRoot ? await recordedApiShape(options.projectRoot) : undefined);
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
        upgradedFrom: options.upgradedFrom,
      }),
    });
    const go = options.projectRoot && config.projectType === "pro-backend" && config.pro.stack === "go-gin" ? await goShape(options.projectRoot, config.name) : undefined;
    const tree = servedTree(await readTree(directory), apiPrefix);
    return {
      directory,
      tree: go ? goTree(tree, go) : tree,
      modules,
      apiPrefix,
      ...(go ? { go } : {}),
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
