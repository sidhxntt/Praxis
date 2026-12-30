import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { composeProject } from "../composer/compose";
import { resolveModules } from "../config/resolver";
import { praxisVersion, toConfigRecord } from "../config/record";
import { writeAgentDocs } from "../agentDocs";
import { writeMcpConfig } from "../agentDocs/agentSetup";
import { writeApiClient } from "./apiClient";
import { writeCheckovConfig } from "./checkov";
import { composesFoundation, writeFoundation } from "./foundation";
import { writeSupabaseTypes } from "./supabaseTypes";
import { writeConvexGenerated } from "../generators/convex/codegen";
import { writeFingerprints } from "../lifecycle/fingerprints";
import { LegacyPraxisConfig, PackageManager, PraxisConfig, validateConfig } from "../config/schema";
import { isFullstackView, nodeSide, ProPraxisConfig } from "../config/legacy";
import { DEFAULT_PACKAGE_MANAGER_VERSIONS, usableToolVersion } from "../composer/packageManagers";
import { findExecutable, findGitRoot, readToolVersion, TOOL_HINTS, unsupportedYarn } from "./environment";
import { SignalTarget, withStagingCleanup } from "./staging";
import { CompositionError } from "../cli/exitCodes";

export interface GenerateOptions {
  cwd?: string;
  templatesRoot?: string;
  /** Folder to write the project to. Defaults to <cwd>/<config.name>. */
  outDir?: string;
  runCommand?: (command: string, args: string[], cwd: string) => Promise<void>;
  /**
   * Looks up a tool before composing. Defaults to a PATH search, except when a
   * custom runCommand is given and this is not: the custom runner is then
   * responsible for its own commands.
   */
  findExecutable?: (name: string) => string | undefined;
  /**
   * Reads a tool's version (`<name> --version`) before composing: the package
   * manager's release becomes the project's `packageManager` pin, and Yarn 2
   * and later are refused when Praxis installs. Defaults like findExecutable:
   * it runs the tool, except when a custom runCommand is given and this is not.
   */
  readToolVersion?: (name: string) => string | undefined;
  /** Receives notes about the run, such as a skipped git init. */
  onNote?: (message: string) => void;
  /** Version recorded in praxis.config.json. Defaults to the running CLI's. */
  praxisVersion?: string;
  /** Receives SIGINT/SIGTERM while composing. Defaults to process. */
  signals?: SignalTarget;
  /** Hears each step as it starts and ends, for progress output. */
  progress?: GenerateProgress;
  /**
   * Captures the output of the install and Git commands instead of passing
   * the terminal through, and hands each line to progress.commandOutput. The
   * last lines are kept on a PostGenerateError. Ignored with a custom
   * runCommand. For the interactive terminal, where a spinner owns the line.
   */
  captureOutput?: boolean;
}

/**
 * Progress of one generation. Composing starts only after the tool checks
 * pass, so a missing tool is reported before any step has begun.
 */
export interface GenerateProgress {
  composing?(): void;
  composed?(destination: string): void;
  /** `remaining` starts with `step` and lists every command still to run. */
  commandStarted?(step: ProjectCommand, remaining: readonly ProjectCommand[]): void;
  commandOutput?(line: string): void;
  commandFinished?(step: ProjectCommand): void;
  commandFailed?(step: ProjectCommand): void;
}

export interface ProjectCommand {
  command: string;
  args: string[];
  /** Why the command runs, for error messages. */
  purpose: string;
  /** The CLI flag that skips it. */
  skipFlag: "--no-install" | "--no-git";
  /** Where it runs, relative to the project root; the root when left out. */
  cwd?: string;
}

/** `pdm install` or `(cd backend && pdm install)`: a step as a person would type it from the project root. */
export function displayStep(step: Pick<ProjectCommand, "command" | "args" | "cwd">): string {
  const text = [step.command, ...step.args].join(" ");
  return step.cwd ? `(cd ${step.cwd} && ${text})` : text;
}

/**
 * Composition succeeded, but a step after it (install or git init) failed.
 * The project is kept; the message says what failed and how to finish.
 */
export class PostGenerateError extends Error {
  constructor(
    readonly destination: string,
    readonly failed: ProjectCommand,
    readonly remaining: ProjectCommand[],
    readonly cause: unknown,
    /** The last lines the failed command printed, when its output was captured. */
    readonly output: readonly string[] = [],
  ) {
    const display = displayStep;
    const detail = cause instanceof Error ? cause.message : String(cause);
    const steps = [failed, ...remaining].map(display).join(" && ");
    super(
      `The project was generated at ${destination}, but "${display(failed)}" failed: ${detail}\n` +
        `The project was kept. To finish setting it up, run:\n  cd ${quoteIfNeeded(destination)} && ${steps}`,
    );
    this.name = "PostGenerateError";
  }
}

export async function generateProject(
  input: PraxisConfig,
  options: GenerateOptions = {},
): Promise<string> {
  let config = validateConfig(input);
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const destination = resolveDestination(config, cwd, options.outDir);
  const note = options.onNote ?? (() => undefined);

  const steps: ProjectCommand[] = [];
  if (config.installDependencies ?? true) steps.push(...installCommands(config));
  if (config.initializeGit ?? true) {
    const repository = findGitRoot(path.dirname(destination));
    if (repository) {
      note(
        `Skipped git init: ${destination} is inside the Git repository at ${repository}.`,
      );
    } else {
      steps.push({
        command: "git",
        args: ["init"],
        purpose: "to initialize the Git repository",
        skipFlag: "--no-git",
      });
    }
  }

  const lookup = options.findExecutable
    ?? (options.runCommand ? undefined : (name: string) => findExecutable(name));
  if (lookup) assertToolsAvailable(steps, lookup);
  const readVersion = options.readToolVersion
    ?? (options.runCommand ? undefined : (name: string) => cachedToolVersion(name, cwd));
  if (readVersion && steps.some((step) => step.command === "yarn")) {
    const reason = unsupportedYarn(readVersion("yarn"));
    if (reason) throw new Error(`Nothing was generated. ${reason}`);
  }
  config = withPinnedPackageManager(config, lookup, readVersion);

  const templatesRoot =
    options.templatesRoot ?? path.resolve(__dirname, "../../templates");
  const modules = resolveModules(config, { templatesRoot });
  const version = options.praxisVersion ?? praxisVersion();
  const progress = options.progress ?? {};
  progress.composing?.();
  // The intent record, the agent files and the fingerprints of every file are
  // written inside the composer's staging folder, so they are part of the
  // same atomic rename as the project.
  await withStagingCleanup(
    destination,
    () => composeProject(config, modules, {
      templatesRoot,
      destination,
      record: toConfigRecord(config, version),
      beforePublish: (staging) => finishStaging(staging, config, { templatesRoot, praxisVersion: version, modules }),
    }).catch((error: unknown) => {
      // The composer discarded its staging folder; nothing was written (exit code 4).
      throw new CompositionError(error);
    }),
    options.signals,
  );
  progress.composed?.(destination);

  const output: string[] = [];
  const capture = options.captureOutput && !options.runCommand;
  const run = options.runCommand
    ?? (capture
      ? (command: string, args: string[], directory: string) =>
          runCapturedCommand(command, args, directory, (line) => {
            output.push(line);
            if (output.length > OUTPUT_TAIL_LINES) output.shift();
            progress.commandOutput?.(line);
          })
      : runCommand);
  for (const [index, step] of steps.entries()) {
    output.length = 0;
    progress.commandStarted?.(step, steps.slice(index));
    try {
      await run(step.command, step.args, step.cwd ? path.join(destination, step.cwd) : destination);
    } catch (error) {
      progress.commandFailed?.(step);
      throw new PostGenerateError(destination, step, steps.slice(index + 1), error, [...output]);
    }
    progress.commandFinished?.(step);
  }
  return destination;
}

/**
 * The configuration with `packageManagerVersion` set to the release the
 * project pins: the one the configuration records, else the installed tool's
 * (the one that writes the lockfile when Praxis installs), else the default
 * kept in composer/packageManagers.ts. Pro configurations are returned as is.
 */
export function withPinnedPackageManager<T extends PraxisConfig>(
  config: T,
  lookup: ((name: string) => string | undefined) | undefined,
  readVersion: ((name: string) => string | undefined) | undefined,
): T {
  const node = nodeSide(config);
  if (!node) return config;
  return { ...config, packageManagerVersion: pinnedVersion(node, lookup, readVersion) };
}

function pinnedVersion(
  config: LegacyPraxisConfig,
  lookup: ((name: string) => string | undefined) | undefined,
  readVersion: ((name: string) => string | undefined) | undefined,
): string {
  if (config.packageManagerVersion !== undefined) return config.packageManagerVersion;
  const packageManager = config.packageManager;
  const installed = readVersion && (!lookup || lookup(packageManager))
    ? usableToolVersion(packageManager, readVersion(packageManager))
    : undefined;
  return installed ?? DEFAULT_PACKAGE_MANAGER_VERSIONS[packageManager];
}

const toolVersions = new Map<string, string | undefined>();

/** readToolVersion, run once per tool and folder in this process. */
export function cachedToolVersion(name: string, cwd: string): string | undefined {
  const key = `${name}\0${cwd}`;
  if (!toolVersions.has(key)) toolVersions.set(key, readToolVersion(name, cwd));
  return toolVersions.get(key);
}

/**
 * The last step inside the composer's staging folder: .checkov.yaml for Pro
 * projects, .mcp.json and the other agents' MCP files, the agent files (which describe the CI step that reads it), then
 * the fingerprint of every file (praxis.fingerprints.json, its digest in
 * praxis.config.json). Create, dry runs and the foundations add, doctor and
 * diff compose all finish the same way, so their trees match.
 */
export async function finishStaging(
  staging: string,
  config: PraxisConfig,
  options: {
    templatesRoot: string;
    praxisVersion: string;
    modules: string[];
    decisionDate?: string;
    features?: readonly string[];
    projectRoot?: string;
    upgradedFrom?: string;
  },
): Promise<void> {
  await writeCheckovConfig(staging, config);
  // A full-stack server project: the frontend's typed client from backend/openapi/openapi.yaml.
  await writeApiClient(staging, config);
  // Supabase: types/database.ts as supabase gen types writes it for the capabilities' migrations.
  await writeSupabaseTypes(staging, config, options.templatesRoot);
  // Convex: api.d.ts and the Env type of server.d.ts follow the function
  // modules and declared variables the composed modules wrote.
  if ("serverless" in config && config.serverless?.platform === "convex") await writeConvexGenerated(staging);
  // foundation.core: the architecture record and the agent files, folder notes,
  // decision record and enforcement config written from it. Projects without it
  // (frontend-only projects in this build) get the 1.x agent files.
  await writeMcpConfig(staging, options.praxisVersion);
  if (composesFoundation(options.modules)) await writeFoundation(staging, config, options);
  else await writeAgentDocs(staging, config, options);
  await writeFingerprints(staging, options.praxisVersion);
}

export function resolveDestination(
  config: PraxisConfig,
  cwd: string,
  outDir: string | undefined,
): string {
  const relative = (target: string) => path.relative(cwd, target) || ".";
  if (outDir !== undefined) {
    const destination = path.resolve(cwd, outDir);
    if (existsSync(destination)) {
      throw new Error(
        `--out ${outDir} already exists. Choose a folder that does not exist yet; Praxis never writes into an existing folder.`,
      );
    }
    return destination;
  }

  const destination = path.resolve(cwd, config.name);
  if (path.dirname(destination) !== cwd) {
    throw new Error("project destination must remain inside the current directory");
  }
  if (existsSync(path.join(cwd, "praxis.config.json"))) {
    throw new Error(
      `This folder is already a Praxis project (it has praxis.config.json), so the new project would be nested at ${relative(destination)}. ` +
        `To regenerate it, choose a new folder with --out, for example: praxiflow --config praxis.config.json --out ../${config.name}-regenerated`,
    );
  }
  if (existsSync(destination)) {
    throw new Error(
      `destination ${relative(destination)} already exists. To regenerate into a new folder, pass --out, for example: --out ${config.name}-2`,
    );
  }
  return destination;
}

function assertToolsAvailable(
  steps: ProjectCommand[],
  lookup: (name: string) => string | undefined,
): void {
  const missing = steps.filter((step) => !lookup(step.command));
  if (missing.length === 0) return;
  const lines = missing.map((step) =>
    `  - ${step.command} ${step.purpose} (${TOOL_HINTS[step.command] ?? "install it and add it to PATH"}); or pass ${step.skipFlag}`,
  );
  throw new MissingToolsError(
    `Nothing was generated because required tools are missing from PATH:\n${lines.join("\n")}`,
    missing,
  );
}

/** A tool Praxis would run after composing is not on PATH; nothing was written. */
export class MissingToolsError extends Error {
  constructor(message: string, readonly missing: readonly ProjectCommand[]) {
    super(message);
    this.name = "MissingToolsError";
  }
  /** The flags that skip the steps needing the missing tools. */
  get skipFlags(): string[] {
    return [...new Set(this.missing.map((step) => step.skipFlag))];
  }
}

/**
 * Every install step of a project, in order: the Node workspace, then a Django
 * or Gin backend beside a frontend (it is no Node workspace, so it installs in
 * backend/ with its own tool).
 */
export function installCommands(config: PraxisConfig): ProjectCommand[] {
  return [...dependencyCommands(config), ...mediaCommands(config)];
}

/**
 * A project with a landing-page template downloads the template's film once its
 * dependencies are in. The script is the project's own, needs only Node, and
 * exits 0 without a network: the page then shows its stills, and the next `dev`
 * or `build` tries again.
 */
export function mediaCommands(config: PraxisConfig): ProjectCommand[] {
  const node = nodeSide(config);
  if (node?.frontend?.ui?.mode !== "template") return [];
  return [{
    command: "node",
    args: ["scripts/fetch-media.mjs"],
    purpose: "to download the landing page's film",
    skipFlag: "--no-install",
    ...(isFullstackView(config) ? { cwd: "frontend" } : {}),
  }];
}

function dependencyCommands(config: PraxisConfig): ProjectCommand[] {
  const node = nodeSide(config);
  if (config.projectType !== "pro-backend" || !node) return [installCommand(config)];
  const backend = backendInstall(config);
  return [
    { purpose: "to install dependencies", skipFlag: "--no-install", ...packageManagerInstall(node.packageManager) },
    { ...backend, purpose: `to install the backend's dependencies (${backend.command})`, cwd: "backend" },
  ];
}

function backendInstall(config: ProPraxisConfig): ProjectCommand {
  const base = { purpose: "to install dependencies", skipFlag: "--no-install" as const };
  return config.pro.stack === "python-django"
    ? { ...base, command: "pdm", args: ["install"] }
    : { ...base, command: "go", args: ["mod", "tidy"] };
}

/** The first install step: the Node workspace's, or a Django or Gin backend's on its own. */
export function installCommand(config: PraxisConfig): ProjectCommand {
  const base = { purpose: "to install dependencies", skipFlag: "--no-install" as const };
  const node = nodeSide(config);
  if (config.projectType === "pro-backend" && node) return { ...base, ...packageManagerInstall(node.packageManager) };
  if (config.projectType === "pro-backend") {
    return config.pro.stack === "python-django"
      ? { ...base, command: "pdm", args: ["install"] }
      : { ...base, command: "go", args: ["mod", "tidy"] };
  }
  return { ...base, ...packageManagerInstall(config.packageManager) };
}

function packageManagerInstall(packageManager: PackageManager): {
  command: string;
  args: string[];
} {
  return packageManager === "yarn"
    ? { command: "yarn", args: [] }
    : { command: packageManager, args: ["install"] };
}

function quoteIfNeeded(value: string): string {
  return /^[\w./-]+$/.test(value) ? value : JSON.stringify(value);
}

/** How many lines of a captured command's output a PostGenerateError keeps. */
export const OUTPUT_TAIL_LINES = 40;

/** Removes colour and cursor codes a tool may print even into a pipe. */
export function stripControlCodes(text: string): string {
  // eslint-disable-next-line no-control-regex
  return text.replace(/\u001b\[[0-9;?]*[ -/]*[@-~]/g, "").replace(/\u001b\][^\u0007]*\u0007/g, "");
}

/**
 * Runs a command with its output piped instead of shown, handing each
 * non-empty line (carriage-return progress included) to onLine. Stdin is
 * closed, so a tool that would ask a question fails instead of waiting for an
 * answer nobody sees; Corepack downloads without asking, as for the version
 * check.
 */
export function runCapturedCommand(
  command: string,
  args: string[],
  cwd: string,
  onLine: (line: string) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env, COREPACK_ENABLE_DOWNLOAD_PROMPT: "0" },
    });
    const read = (stream: NodeJS.ReadableStream) => {
      let partial = "";
      const emit = (line: string) => {
        const clean = stripControlCodes(line).trimEnd();
        if (clean.trim()) onLine(clean);
      };
      stream.setEncoding("utf8");
      stream.on("data", (chunk: string) => {
        const lines = (partial + chunk).split(/\r\n|\n|\r/);
        partial = lines.pop() ?? "";
        lines.forEach(emit);
      });
      stream.on("end", () => {
        emit(partial);
        partial = "";
      });
    };
    read(child.stdout!);
    read(child.stderr!);
    child.once("error", reject);
    child.once("close", (code, signal) => {
      if (code === 0) resolve();
      else reject(new Error(signal ? `${command} was stopped by ${signal}` : `${command} exited with code ${code}`));
    });
  });
}

function runCommand(command: string, args: string[], cwd: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, stdio: "inherit" });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${command} exited with code ${code}`));
    });
  });
}
