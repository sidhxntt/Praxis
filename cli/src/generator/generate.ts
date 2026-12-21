import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { composeProject } from "../composer/compose";
import { resolveModules } from "../config/resolver";
import { praxisVersion, toConfigRecord } from "../config/record";
import { writeAgentDocs } from "../agentDocs";
import { writeCheckovConfig } from "./checkov";
import { writeFingerprints } from "../lifecycle/fingerprints";
import { LegacyPraxisConfig, PackageManager, PraxisConfig, validateConfig } from "../config/schema";
import { DEFAULT_PACKAGE_MANAGER_VERSIONS, usableToolVersion } from "../composer/packageManagers";
import { findExecutable, findGitRoot, readToolVersion, TOOL_HINTS, unsupportedYarn } from "./environment";
import { SignalTarget, withStagingCleanup } from "./staging";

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
}

export interface ProjectCommand {
  command: string;
  args: string[];
  /** Why the command runs, for error messages. */
  purpose: string;
  /** The CLI flag that skips it. */
  skipFlag: "--no-install" | "--no-git";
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
  ) {
    const display = (step: ProjectCommand) => [step.command, ...step.args].join(" ");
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
  if (config.installDependencies ?? true) steps.push(installCommand(config));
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
  const modules = resolveModules(config);
  const version = options.praxisVersion ?? praxisVersion();
  // The intent record, the agent files and the fingerprints of every file are
  // written inside the composer's staging folder, so they are part of the
  // same atomic rename as the project.
  await withStagingCleanup(
    destination,
    () => composeProject(config, modules, {
      templatesRoot,
      destination,
      record: toConfigRecord(config, version, modules),
      beforePublish: (staging) => finishStaging(staging, config, { templatesRoot, praxisVersion: version, modules }),
    }),
    options.signals,
  );

  const run = options.runCommand ?? runCommand;
  for (const [index, step] of steps.entries()) {
    try {
      await run(step.command, step.args, destination);
    } catch (error) {
      throw new PostGenerateError(destination, step, steps.slice(index + 1), error);
    }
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
  if (config.projectType === "pro-backend") return config;
  return { ...config, packageManagerVersion: pinnedVersion(config as LegacyPraxisConfig, lookup, readVersion) };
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
 * projects, the agent files (which describe the CI step that reads it), then
 * the fingerprint of every file (praxis.fingerprints.json, its digest in
 * praxis.config.json). Create, dry runs and the foundations add, doctor and
 * diff compose all finish the same way, so their trees match.
 */
export async function finishStaging(
  staging: string,
  config: PraxisConfig,
  options: { templatesRoot: string; praxisVersion: string; modules: string[] },
): Promise<void> {
  await writeCheckovConfig(staging, config);
  await writeAgentDocs(staging, config, options);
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
  throw new Error(
    `Nothing was generated because required tools are missing from PATH:\n${lines.join("\n")}`,
  );
}

export function installCommand(config: PraxisConfig): ProjectCommand {
  const base = { purpose: "to install dependencies", skipFlag: "--no-install" as const };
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
