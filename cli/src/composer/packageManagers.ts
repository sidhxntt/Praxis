import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { PackageManager, PraxisConfig } from "../config/schema";
import { PackageContribution } from "./manifest";

/**
 * Install policy: the parts of a package contribution that only the install
 * root can express. npm, pnpm, Yarn and Bun each read overrides and build-script
 * approvals from a different place, so manifests state them once
 * (`overrides`, `allowBuilds`) and this module writes them where the project's
 * package manager looks.
 */

export interface OwnedInstallPolicy {
  module: string;
  contribution: PackageContribution;
}

export interface InstallPolicy {
  overrides: Record<string, string>;
  allowBuilds: Record<string, boolean>;
}

const PACKAGE_NAME = /^(@[a-z0-9][a-z0-9._~-]*\/)?[a-z0-9][a-z0-9._~-]*$/;
const EXACT_VERSION = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;

/** Rejects install-policy fields that are not plain package names with exact versions or booleans. */
export function validateInstallPolicy(moduleId: string, contribution: PackageContribution): void {
  const { overrides, allowBuilds } = contribution;
  if (overrides !== undefined) {
    if (!isRecord(overrides)) throw new Error(`${moduleId}: "overrides" must be an object`);
    for (const [name, version] of Object.entries(overrides)) {
      if (!PACKAGE_NAME.test(name)) {
        throw new Error(`${moduleId}: override "${name}" is not a plain package name`);
      }
      if (typeof version !== "string" || !EXACT_VERSION.test(version)) {
        throw new Error(`${moduleId}: override "${name}" must be an exact version, not ${JSON.stringify(version)}`);
      }
    }
  }
  if (allowBuilds !== undefined) {
    if (!isRecord(allowBuilds)) throw new Error(`${moduleId}: "allowBuilds" must be an object`);
    for (const [name, allowed] of Object.entries(allowBuilds)) {
      if (!PACKAGE_NAME.test(name)) {
        throw new Error(`${moduleId}: allowBuilds entry "${name}" is not a plain package name`);
      }
      if (typeof allowed !== "boolean") {
        throw new Error(`${moduleId}: allowBuilds entry "${name}" must be true or false`);
      }
    }
  }
}

/**
 * Merges the policy of every selected contribution. Two modules that disagree
 * on one package are a conflict; a module may restate its own entry.
 */
export function mergeInstallPolicy(items: OwnedInstallPolicy[]): InstallPolicy {
  const overrides = mergeField(items, "overrides");
  const allowBuilds = mergeField(items, "allowBuilds");
  return { overrides, allowBuilds };
}

function mergeField<K extends "overrides" | "allowBuilds">(
  items: OwnedInstallPolicy[],
  field: K,
): NonNullable<PackageContribution[K]> {
  const result: Record<string, string | boolean> = {};
  const owners = new Map<string, string>();
  for (const { module, contribution } of items) {
    for (const [name, value] of Object.entries<string | boolean>(contribution[field] ?? {})) {
      const owner = owners.get(name);
      if (owner !== undefined && owner !== module && result[name] !== value) {
        throw new Error(
          `install policy conflict: ${field}.${name} is ${JSON.stringify(result[name])} from ${owner} and ${JSON.stringify(value)} from ${module}`,
        );
      }
      result[name] = value;
      if (owner === undefined) owners.set(name, module);
    }
  }
  return sortRecord(result) as NonNullable<PackageContribution[K]>;
}

/** Writes the merged policy into the install root of a Flow project. */
export async function writeInstallPolicy(
  root: string,
  config: PraxisConfig,
  policy: InstallPolicy,
): Promise<void> {
  if (config.projectType === "pro-backend") return;
  if (isEmpty(policy)) return;
  if (config.packageManager === "pnpm") {
    await writePnpmWorkspace(root, policy);
    return;
  }

  const packagePath = path.join(root, "package.json");
  const packageJson = JSON.parse(await readFile(packagePath, "utf8")) as Record<string, unknown>;
  const fields = packageFields(config.packageManager, policy);
  for (const [field, value] of Object.entries(fields)) {
    if (packageJson[field] !== undefined) {
      throw new Error(`package.json already has a "${field}" field; state it as an install policy in a manifest instead`);
    }
    packageJson[field] = value;
  }
  await writeFile(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);
}

function packageFields(
  packageManager: Exclude<PackageManager, "pnpm">,
  policy: InstallPolicy,
): Record<string, unknown> {
  const fields: Record<string, unknown> = {};
  const hasOverrides = Object.keys(policy.overrides).length > 0;
  if (packageManager === "yarn") {
    if (hasOverrides) fields.resolutions = policy.overrides;
    // Yarn 1 runs every install script; it has no approval list to write.
    return fields;
  }
  if (hasOverrides) fields.overrides = policy.overrides;
  if (packageManager === "npm" && Object.keys(policy.allowBuilds).length > 0) {
    fields.allowScripts = policy.allowBuilds;
  }
  if (packageManager === "bun") {
    const trusted = allowed(policy);
    if (trusted.length > 0) fields.trustedDependencies = trusted;
  }
  return fields;
}

const PNPM_KEYS = ["allowBuilds", "onlyBuiltDependencies", "ignoredBuiltDependencies", "overrides"];

/**
 * pnpm 11 and later read `allowBuilds` and fail the install with
 * ERR_PNPM_IGNORED_BUILDS for any dependency script it does not cover. pnpm 10
 * reads the two lists instead. Overrides live in the same file.
 */
async function writePnpmWorkspace(root: string, policy: InstallPolicy): Promise<void> {
  const workspacePath = path.join(root, "pnpm-workspace.yaml");
  let existing = "";
  try {
    existing = await readFile(workspacePath, "utf8");
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
  }
  for (const key of PNPM_KEYS) {
    if (new RegExp(`^${key}:`, "m").test(existing)) {
      throw new Error(`pnpm-workspace.yaml already sets "${key}"; state it as an install policy in a manifest instead`);
    }
  }

  const lines: string[] = [];
  const builds = Object.entries(policy.allowBuilds);
  if (builds.length > 0) {
    lines.push(
      "# Dependencies allowed (true) or refused (false) to run install scripts.",
      "# pnpm 11 and later read allowBuilds; pnpm 10 reads the two lists below it.",
      "allowBuilds:",
      ...builds.map(([name, value]) => `  ${yamlString(name)}: ${value}`),
    );
    const only = allowed(policy);
    const ignored = builds.filter(([, value]) => !value).map(([name]) => name);
    if (only.length > 0) lines.push("onlyBuiltDependencies:", ...only.map((name) => `  - ${yamlString(name)}`));
    if (ignored.length > 0) lines.push("ignoredBuiltDependencies:", ...ignored.map((name) => `  - ${yamlString(name)}`));
  }
  const overrides = Object.entries(policy.overrides);
  if (overrides.length > 0) {
    lines.push(
      "# Patched versions forced onto transitive dependencies.",
      "overrides:",
      ...overrides.map(([name, version]) => `  ${yamlString(name)}: ${yamlString(version)}`),
    );
  }
  const prefix = existing.length === 0 ? "" : `${existing.replace(/\n*$/, "")}\n\n`;
  await writeFile(workspacePath, `${prefix}${lines.join("\n")}\n`);
}

/** The Dependabot ecosystem that reads this package manager's lockfile. */
export function dependabotEcosystem(packageManager: PackageManager): string {
  // Dependabot's npm ecosystem reads package-lock.json, pnpm-lock.yaml and
  // yarn.lock. Bun has its own ecosystem, which reads the text bun.lock.
  return packageManager === "bun" ? "bun" : "npm";
}

const LOCKFILES: Readonly<Record<PackageManager, string>> = {
  npm: "package-lock.json",
  pnpm: "pnpm-lock.yaml",
  yarn: "yarn.lock",
  bun: "bun.lock",
};

/**
 * The README section that explains how this project's dependencies are pinned
 * and why the install policy files exist. Appended to the root README.
 */
export function dependencyNotes(packageManager: PackageManager, policy: InstallPolicy): string {
  const lockfile = LOCKFILES[packageManager];
  const lines = [
    "## Dependencies",
    "",
    `Every direct dependency in \`package.json\` is pinned to an exact version, so the same Praxis version and the same \`praxis.config.json\` always write the same dependency list. Your first \`${packageManager} install\` writes \`${lockfile}\`, which pins every transitive dependency as well: commit it, and later installs reproduce the same tree (\`${installFrozen(packageManager)}\` fails instead of changing it). CI and the Docker images install with \`${installFrozen(packageManager)}\`, so they stop with a clear message until \`${lockfile}\` is committed. Dependabot (\`.github/dependabot.yml\`) proposes pin updates weekly.`,
  ];
  const overrides = Object.keys(policy.overrides);
  if (overrides.length > 0) {
    const where = packageManager === "pnpm"
      ? "`overrides` in `pnpm-workspace.yaml`"
      : packageManager === "yarn" ? "`resolutions` in `package.json`" : "`overrides` in `package.json`";
    lines.push(
      "",
      `${where} force patched releases of ${listOf(overrides.map((name) => `\`${name}\``))}: the versions that their dependents request have published security advisories. Remove an entry once the package that pulls it in requires a fixed release itself.`,
    );
  }
  const builds = Object.keys(policy.allowBuilds);
  if (builds.length > 0) {
    if (packageManager === "pnpm") {
      lines.push("", "pnpm runs a dependency's install script only when `allowBuilds` in `pnpm-workspace.yaml` allows it; pnpm 11 and later fail the install for any script it does not list. Add a dependency there when you install one that needs its script (`pnpm approve-builds` does it interactively).");
    } else if (packageManager === "npm") {
      lines.push("", "`allowScripts` in `package.json` records which dependencies may run install scripts. Current npm releases only warn about scripts it does not list; a future release will block them. `npm approve-scripts <package>` adds an entry.");
    } else if (packageManager === "bun") {
      lines.push("", "Bun runs install scripts only for packages in `trustedDependencies` (and its own default list). `bun pm trust <package>` adds one.");
    }
  }
  if (packageManager === "bun") {
    lines.push("", "Dependabot's `bun` ecosystem reads the text `bun.lock` that Bun 1.2 and later write. It cannot update the older binary `bun.lockb`; if your project has one, run `bun install --save-text-lockfile` once and commit `bun.lock` instead.");
  }
  return `${lines.join("\n")}\n`;
}

/** The lockfile this package manager writes at the install root. */
export function lockfileName(packageManager: PackageManager): string {
  return LOCKFILES[packageManager];
}

export interface FrozenInstallOptions {
  /** Install production dependencies only. */
  production?: boolean;
  /**
   * The workspace folder ("backend" or "frontend") to install for, from the
   * workspace root. Yarn 1 has no filtered install, so it installs every
   * workspace; the others install the named package and what it depends on.
   */
  workspace?: string;
}

/**
 * The BuildKit cache mount for this package manager's download cache, used on
 * every install in a generated Dockerfile. The cache speeds up rebuilds and,
 * because it is mounted rather than written to a layer, never ends up in the
 * image. Yarn 1's cache is not safe for concurrent writers, so its builds take
 * turns.
 */
export function dockerInstallCache(packageManager: PackageManager): string {
  switch (packageManager) {
    case "npm": return "--mount=type=cache,target=/root/.npm";
    // pnpm 10 keeps its store under ~/.local/share/pnpm; later releases also
    // write package data under ~/.cache/pnpm.
    case "pnpm": return "--mount=type=cache,target=/root/.local/share/pnpm --mount=type=cache,target=/root/.cache/pnpm";
    case "yarn": return "--mount=type=cache,target=/usr/local/share/.cache/yarn,sharing=locked";
    case "bun": return "--mount=type=cache,target=/root/.bun/install/cache";
  }
}

/**
 * The install command that reproduces the lockfile and fails instead of
 * changing it: what CI and the Docker images run.
 */
export function installFrozen(packageManager: PackageManager, options: FrozenInstallOptions = {}): string {
  const { production = false, workspace } = options;
  switch (packageManager) {
    case "npm":
      return ["npm ci", production ? "--omit=dev" : "", workspace ? `--workspace ${workspace}` : ""]
        .filter(Boolean).join(" ");
    case "pnpm":
      return ["pnpm install --frozen-lockfile", production ? "--prod" : "", workspace ? `--filter ./${workspace}` : ""]
        .filter(Boolean).join(" ");
    case "yarn":
      return ["yarn install --frozen-lockfile", production ? "--production" : ""].filter(Boolean).join(" ");
    case "bun":
      return ["bun install --frozen-lockfile", production ? "--production" : "", workspace ? `--filter ./${workspace}` : ""]
        .filter(Boolean).join(" ");
  }
}

function listOf(items: string[]): string {
  if (items.length <= 1) return items.join("");
  return `${items.slice(0, -1).join(", ")} and ${items[items.length - 1]}`;
}

function allowed(policy: InstallPolicy): string[] {
  return Object.entries(policy.allowBuilds).filter(([, value]) => value).map(([name]) => name);
}

function isEmpty(policy: InstallPolicy): boolean {
  return Object.keys(policy.overrides).length === 0 && Object.keys(policy.allowBuilds).length === 0;
}

function yamlString(value: string): string {
  // A JSON string is a valid double-quoted YAML scalar.
  return JSON.stringify(value);
}

function sortRecord<T>(record: Record<string, T>): Record<string, T> {
  return Object.fromEntries(Object.entries(record).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value);
}
