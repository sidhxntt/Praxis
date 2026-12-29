import { spawn } from "node:child_process";
import { cp, mkdtemp, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { composeProject } from "../composer/compose";
import { completePartialConfig } from "../config/load";
import { resolvePresetObject } from "../config/preset";
import { toConfigRecord, praxisVersion } from "../config/record";
import { resolveModuleIds, resolveModules } from "../config/resolver";
import type { FrontendFrameworkV4, FrontendLanguage } from "../config/v4";
import type { GalleryChoice } from "../ui/gallery";
import { uiStylesFor } from "../ui/catalog";
import { PraxisConfig, validateConfig } from "../config/schema";
import { findExecutable, findGitRoot, TOOL_HINTS, unsupportedYarn } from "../generator/environment";
import {
  cachedToolVersion,
  finishStaging,
  generateProject,
  installCommands,
  resolveDestination,
  withPinnedPackageManager,
} from "../generator/generate";
import { flowSteps } from "../workflow/runCreate";
import { proNextSteps } from "../workflow/proNextSteps";
import { AnswerFlags, applyAnswers, hasAnswers } from "./answers";

/**
 * The programmatic surface behind --json, --dry-run and the MCP server:
 * validate a configuration, report what it would write, and create it.
 */

export interface PrepareOptions {
  /** Overrides the configuration's name. */
  name?: string;
  answers?: AnswerFlags;
  /** Where relative "extends" paths resolve. */
  baseDirectory?: string;
}

export interface PreparedConfig {
  config: PraxisConfig;
  modules: string[];
}

/**
 * Turns an in-memory configuration (possibly a partial preset with "extends",
 * possibly empty when answers carry everything) into a validated config and
 * its module list. Throws the validator's error, which lists valid values.
 */
export async function prepareConfig(
  input: unknown,
  options: PrepareOptions = {},
): Promise<PreparedConfig> {
  const { config: resolved } = await resolvePresetObject(
    input ?? {},
    options.baseDirectory ?? process.cwd(),
  );
  let raw = resolved;
  if (raw && typeof raw === "object" && !Array.isArray(raw)) {
    if (hasAnswers(options.answers)) raw = applyAnswers(options.answers, raw);
    if (options.name !== undefined) raw = { ...raw, name: options.name };
    raw = completePartialConfig(raw);
    if (raw.name === undefined) {
      throw new Error("name is required: give the project a name");
    }
  }
  const config = validateConfig(raw);
  return { config, modules: resolveModuleIds(config) };
}

export interface PlannedCommand {
  command: string;
  args: string[];
  purpose: string;
  /** Where it runs, relative to the project root (backend for a Django or Gin backend beside a frontend). */
  cwd?: string;
}

export interface PlanResult {
  destination: string;
  projectName: string;
  config: Record<string, unknown>;
  modules: string[];
  /** Every file the project would contain, relative to the destination, sorted. */
  files: string[];
  /** Commands Praxis would run after writing the files. */
  commands: PlannedCommand[];
  nextSteps: string[];
  warnings: string[];
}

export interface CreateResult extends PlanResult {
  /** Commands Praxis ran after writing the files. */
  commandsRun: PlannedCommand[];
}

export interface LocationOptions {
  cwd?: string;
  outDir?: string;
  templatesRoot?: string;
}

function templatesRootFor(options: LocationOptions): string {
  return options.templatesRoot ?? path.resolve(__dirname, "../../templates");
}

function postCommands(config: PraxisConfig, destination: string, warnings: string[]): PlannedCommand[] {
  const commands: PlannedCommand[] = [];
  if (config.installDependencies ?? true) {
    for (const { command, args, purpose, cwd } of installCommands(config)) {
      commands.push({ command, args, purpose, ...(cwd ? { cwd } : {}) });
    }
  }
  if (config.initializeGit ?? true) {
    const repository = findGitRoot(path.dirname(destination));
    if (repository) {
      warnings.push(`git init would be skipped: ${destination} is inside the Git repository at ${repository}.`);
    } else {
      commands.push({ command: "git", args: ["init"], purpose: "to initialize the Git repository" });
    }
  }
  return commands;
}

async function readRecord(directory: string): Promise<Record<string, unknown>> {
  return JSON.parse(await readFile(path.join(directory, "praxis.config.json"), "utf8")) as Record<string, unknown>;
}

/** Lists files under `root`, relative and sorted, skipping what installs and Git add. */
export async function listFiles(root: string): Promise<string[]> {
  const skip = new Set(["node_modules", ".git", ".venv", "__pycache__", ".pdm-build"]);
  const files: string[] = [];
  const walk = async (directory: string, prefix: string): Promise<void> => {
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      if (skip.has(entry.name)) continue;
      const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
      if (entry.isDirectory()) await walk(path.join(directory, entry.name), relative);
      else files.push(relative);
    }
  };
  await walk(root, "");
  return files.sort();
}

/** The steps a person runs after generation, relative to `cwd`. */
export function nextStepsFor(config: PraxisConfig, destination: string, cwd: string): string[] {
  const relative = path.relative(cwd, destination) || ".";
  const steps = [`cd ${relative}`];
  if (config.projectType === "pro-backend") return [...steps, ...proNextSteps(config)];
  return [...steps, ...flowSteps(config, destination)];
}

/**
 * Resolves everything a real run would and writes nothing at the destination.
 * The project is composed in a private temporary folder, listed and removed,
 * so the file list is exactly what a real run writes.
 */
export async function planProject(
  config: PraxisConfig,
  options: LocationOptions = {},
): Promise<PlanResult> {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  // The same packageManager pin a real run would write.
  const validated = withPinnedPackageManager(
    validateConfig(config),
    (name) => findExecutable(name),
    (name) => cachedToolVersion(name, cwd),
  );
  const destination = resolveDestination(validated, cwd, options.outDir);
  const templatesRoot = templatesRootFor(options);
  const modules = resolveModules(validated, { templatesRoot });
  const warnings: string[] = [];
  const commands = postCommands(validated, destination, warnings);
  for (const step of commands) {
    if (!findExecutable(step.command)) {
      warnings.push(
        `${step.command} is not on PATH; a real run would stop before writing anything (${TOOL_HINTS[step.command] ?? "install it"}), unless ${step.command === "git" ? "--no-git" : "--no-install"} is passed.`,
      );
    } else if (step.command === "yarn") {
      const reason = unsupportedYarn(cachedToolVersion("yarn", cwd));
      if (reason) warnings.push(`A real run would stop before writing anything. ${reason}`);
    }
  }
  const scratch = await mkdtemp(path.join(os.tmpdir(), "praxis-dry-run-"));
  try {
    const target = path.join(scratch, path.basename(destination));
    const version = praxisVersion();
    // Same record, .checkov.yaml, agent files and fingerprints as a real run, so the file list matches.
    await composeProject(validated, modules, {
      templatesRoot,
      destination: target,
      record: toConfigRecord(validated, version),
      beforePublish: (staging) => finishStaging(staging, validated, { templatesRoot, praxisVersion: version, modules }),
    });
    const files = await listFiles(target);
    // Exactly what the real run would see when computing next steps.
    const nextSteps = nextStepsFor(validated, target, cwd).map((step, index) =>
      index === 0 ? `cd ${path.relative(cwd, destination) || "."}` : step,
    );
    return {
      destination,
      projectName: validated.name,
      // The record as written, including its fingerprint digest.
      config: await readRecord(target),
      modules: resolveModuleIds(validated),
      files,
      commands,
      nextSteps,
      warnings,
    };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}

export interface CreateOptions extends LocationOptions {
  /**
   * Where install and git output goes. "inherit" shows it in the terminal;
   * "stderr" keeps stdout clean for JSON and for the MCP protocol.
   */
  childOutput?: "inherit" | "stderr";
  onNote?: (message: string) => void;
}

/** Creates the project and reports what was written. */
export async function createProject(
  config: PraxisConfig,
  options: CreateOptions = {},
): Promise<CreateResult> {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  // Resolved here so the reported record is the one generation writes.
  const validated = withPinnedPackageManager(
    validateConfig(config),
    (name) => findExecutable(name),
    (name) => cachedToolVersion(name, cwd),
  );
  const warnings: string[] = [];
  const commandsRun: PlannedCommand[] = [];
  let files: string[] | undefined;
  const destinationGuess = resolveDestination(validated, cwd, options.outDir);
  const planned = postCommands(validated, destinationGuess, []);
  const destination = await generateProject(validated, {
    cwd,
    outDir: options.outDir,
    templatesRoot: options.templatesRoot,
    onNote: (message) => {
      warnings.push(message);
      options.onNote?.(message);
    },
    findExecutable: (name) => findExecutable(name),
    runCommand: async (command, args, directory) => {
      // List the files Praxis wrote before installs add their own.
      files ??= await listFiles(directory);
      await runChild(command, args, directory, options.childOutput ?? "inherit");
      const step = planned.find((item) => item.command === command);
      commandsRun.push({ command, args, purpose: step?.purpose ?? "" });
    },
  });
  files ??= await listFiles(destination);
  return {
    destination,
    projectName: validated.name,
    config: await readRecord(destination),
    modules: resolveModuleIds(validated),
    files,
    commands: planned,
    commandsRun,
    nextSteps: nextStepsFor(validated, destination, cwd),
    warnings,
  };
}

function runChild(
  command: string,
  args: string[],
  cwd: string,
  output: "inherit" | "stderr",
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      // fd 2 for the child's stdout keeps our stdout for JSON or MCP messages.
      stdio: output === "inherit" ? "inherit" : ["ignore", 2, 2],
    });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} exited with code ${code}`));
    });
  });
}

/*
 * praxiflow templates, and the MCP tools choose_template and template_choice.
 */

export interface TemplateRequest {
  framework?: FrontendFrameworkV4;
  language?: FrontendLanguage;
}

export interface TemplateResult {
  ok: true;
  /** A template id, or "starter". */
  id: GalleryChoice;
  framework?: string;
  language?: string;
  out?: string;
  /** The files of the project in out that the pick is made of. */
  files?: string[];
}

/** Praxis's records and agent files describe the temporary project, so they are never copied. */
const NOT_COPIED = new Set(["praxis.config.json", "praxis.fingerprints.json", "AGENTS.md", "ARCHITECTURE.md", "CLAUDE.md", "README.md"]);

async function templateConfig(request: TemplateRequest, id: GalleryChoice): Promise<PraxisConfig> {
  const { config } = await prepareConfig({
    schemaVersion: 4,
    name: "praxis-template",
    shape: "frontend",
    packageManager: "npm",
    frontend: {
      framework: request.framework ?? "next",
      language: request.language ?? "typescript",
      ui: id === "starter" ? { mode: "starter" } : { mode: "template", style: id },
    },
  });
  return config;
}

export async function assertEmptyFolder(folder: string): Promise<void> {
  const entries = await readdir(folder).catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return [];
    throw error;
  });
  if (entries.length) throw new Error(`${folder} already exists and is not empty. Give a new or empty folder.`);
}

/** Run before the gallery opens, so a refused choice is reported at once. */
export async function checkTemplateRequest(request: TemplateRequest, out?: string): Promise<void> {
  await templateConfig(request, "starter");
  if (out !== undefined) await assertEmptyFolder(out);
}

/**
 * The pick and, with a folder, a frontend-only project with it (no install, no
 * git). Its files to copy are those a template changes over the starter page,
 * or for the starter, those the starter changes over a template.
 */
export async function templateResult(id: GalleryChoice, request: TemplateRequest, out?: string): Promise<TemplateResult> {
  const framework = request.framework ?? "next";
  const picked: TemplateResult = {
    ok: true,
    id,
    ...(request.framework || out !== undefined ? { framework, language: request.language ?? "typescript" } : {}),
  };
  if (out === undefined) return picked;
  await assertEmptyFolder(out);
  const scratch = await mkdtemp(path.join(os.tmpdir(), "praxis-template-"));
  try {
    const generate = async (folder: string, choice: GalleryChoice) => generateProject(
      { ...(await templateConfig(request, choice)), installDependencies: false, initializeGit: false },
      { cwd: scratch, outDir: path.join(scratch, folder) },
    );
    const chosen = await generate("chosen", id);
    const other = await generate("other", id === "starter" ? uiStylesFor(framework)[0].id : "starter");
    const files: string[] = [];
    for (const file of await listFiles(chosen)) {
      if (NOT_COPIED.has(file)) continue;
      const theirs = await readFile(path.join(other, file)).catch(() => undefined);
      if (!theirs?.equals(await readFile(path.join(chosen, file)))) files.push(file);
    }
    await cp(chosen, out, { recursive: true });
    return { ...picked, out, files };
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}
