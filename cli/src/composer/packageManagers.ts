import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { LegacyPraxisConfig, PackageManager, PraxisConfig } from "../config/schema";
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

/**
 * An override key: a plain package name (every copy of it), or `parent>child`
 * (only the child as a dependency of parent). The scoped form is written in each
 * package manager's own spelling (writeInstallPolicy). npm needs it in a workspace:
 * a flat override of a package another package pins exactly installs the patched
 * version, but `npm ls` then reports it invalid (ELSPROBLEMS) when the pinning
 * package belongs to a workspace, while the nested form is reported as overridden.
 */
function overrideSelector(name: string): { parent?: string; child: string } | undefined {
  const parts = name.split(">");
  if (parts.length === 1 && PACKAGE_NAME.test(name)) return { child: name };
  if (parts.length === 2 && parts.every((part) => PACKAGE_NAME.test(part))) return { parent: parts[0], child: parts[1] };
  return undefined;
}

/** Rejects install-policy fields that are not package selectors with exact versions or booleans. */
export function validateInstallPolicy(moduleId: string, contribution: PackageContribution): void {
  const { overrides, allowBuilds } = contribution;
  if (overrides !== undefined) {
    if (!isRecord(overrides)) throw new Error(`${moduleId}: "overrides" must be an object`);
    for (const [name, version] of Object.entries(overrides)) {
      if (!overrideSelector(name)) {
        throw new Error(`${moduleId}: override "${name}" is not a plain package name or a parent>child selector`);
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
    if (hasOverrides) fields.resolutions = spelledOverrides(policy.overrides, "yarn");
    // Yarn 1 runs every install script; it has no approval list to write.
    return fields;
  }
  if (hasOverrides) fields.overrides = spelledOverrides(policy.overrides, packageManager);
  if (packageManager === "npm" && Object.keys(policy.allowBuilds).length > 0) {
    fields.allowScripts = policy.allowBuilds;
  }
  if (packageManager === "bun") {
    const trusted = allowed(policy);
    if (trusted.length > 0) fields.trustedDependencies = trusted;
  }
  return fields;
}

/**
 * The overrides in the spelling the package manager reads. A `parent>child` key is
 * npm's nested object (`{ parent: { child } }`), Yarn 1's `**\/parent/child`
 * resolution, and for Bun, which reads top-level overrides only, the flat child
 * (two parents asking for different versions of it are a conflict). pnpm reads
 * `parent>child` as it is (writePnpmWorkspace).
 */
function spelledOverrides(overrides: Record<string, string>, packageManager: "npm" | "yarn" | "bun"): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [name, version] of Object.entries(overrides)) {
    const { parent, child } = overrideSelector(name)!;
    if (parent === undefined) {
      if (result[child] !== undefined && result[child] !== version) throw new Error(`install policy conflict: overrides.${child} is set twice`);
      result[child] = version;
    } else if (packageManager === "npm") {
      const nested = (result[parent] ??= {}) as Record<string, string>;
      if (typeof nested !== "object") throw new Error(`install policy conflict: overrides.${parent} is both a version and a scope`);
      nested[child] = version;
    } else if (packageManager === "yarn") {
      result[`**/${parent}/${child}`] = version;
    } else {
      if (result[child] !== undefined && result[child] !== version) {
        throw new Error(`install policy conflict: Bun reads one overrides.${child}, but two selectors set different versions`);
      }
      result[child] = version;
    }
  }
  return sortRecord(result);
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

/**
 * The release each package manager is pinned to when Praxis cannot read the
 * installed one (it is not on PATH, or reports a version Praxis does not
 * support). This is the only place these defaults live.
 */
export const DEFAULT_PACKAGE_MANAGER_VERSIONS: Readonly<Record<PackageManager, string>> = {
  npm: "11.17.0",
  pnpm: "12.29.0",
  yarn: "1.22.22",
  bun: "1.3.14",
};

const RELEASE = /^\d+\.\d+\.\d+$/;

/**
 * The installed tool's version when it can be the project's pin: an exact
 * release (x.y.z) and, for Yarn, Yarn 1. Anything else (a prerelease, Yarn 2
 * or later, no output) returns undefined, and the default applies.
 */
export function usableToolVersion(packageManager: PackageManager, reported: string | undefined): string | undefined {
  const version = reported?.trim().replace(/^v/, "");
  if (!version || !RELEASE.test(version)) return undefined;
  if (packageManager === "yarn" && majorOf(version) !== 1) return undefined;
  return version;
}

/** The exact release this project pins: the recorded one, else the default. */
export function packageManagerVersion(config: LegacyPraxisConfig): string {
  return config.packageManagerVersion ?? DEFAULT_PACKAGE_MANAGER_VERSIONS[config.packageManager];
}

/** The `packageManager` field value, for example `pnpm@12.29.0`. */
export function packageManagerSpec(config: LegacyPraxisConfig): string {
  return `${config.packageManager}@${packageManagerVersion(config)}`;
}

/**
 * The engines range that refuses another major of the pinned package manager:
 * `11.x` for npm 11.17.0. npm enforces it with engine-strict (written to
 * .npmrc), pnpm and Yarn 1 always enforce the root package's engines, Bun
 * ignores it.
 */
export function packageManagerEngines(config: LegacyPraxisConfig): string {
  return `${majorOf(packageManagerVersion(config))}.x`;
}

function majorOf(version: string): number {
  return Number.parseInt(version, 10);
}

/**
 * The root `preinstall` script of a Bun project. Bun reads neither
 * `packageManager` nor `engines`, but it runs the root package's lifecycle
 * scripts on `bun install` and names itself in npm_config_user_agent
 * ("bun/1.3.14 ..."). The script fails the install when that Bun's major is not
 * the one `engines.bun` accepts. It reads both fields from package.json, so it
 * follows the pin when the pin is raised. Another package manager running it
 * passes: only Bun is checked. `node` is on PATH in every Bun lifecycle script
 * (Bun links itself as `node` when Node.js is missing). Bun runs the script
 * after it has resolved and linked the dependencies, so a plain `bun install`
 * with another Bun may already have rewritten bun.lock when it fails; with
 * --frozen-lockfile it cannot.
 */
export const BUN_VERSION_GUARD = [
  "node -e \"",
  "const p=require('./package.json');",
  "const want=String(p.engines&&p.engines.bun||'').split('.')[0];",
  "const agent=String(process.env.npm_config_user_agent||'').split(' ')[0];",
  "if(want&&agent.startsWith('bun/')&&agent.slice(4).split('.')[0]!==want){",
  "console.error('This project pins '+p.packageManager+' and installs only with Bun '+p.engines.bun+' (engines.bun in package.json), not Bun '+agent.slice(4)+'. Install the pinned release: https://bun.sh/docs/installation');",
  "process.exit(1)}",
  "\"",
].join("");

/**
 * Pins the package manager at the install root: `packageManager` (read by
 * Corepack, pnpm, Railpack and Vercel), `engines.<manager>` (refuses another
 * major), and for npm an `.npmrc` with engine-strict, without which npm only
 * warns about engines.
 */
export async function writePackageManagerPin(root: string, config: PraxisConfig): Promise<void> {
  if (config.projectType === "pro-backend") return;
  const packagePath = path.join(root, "package.json");
  let contents: string;
  try {
    contents = await readFile(packagePath, "utf8");
  } catch (error) {
    // A composition with no root package.json has nothing to pin.
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return;
    throw error;
  }
  const packageJson = JSON.parse(contents) as Record<string, unknown>;
  if (packageJson.packageManager !== undefined) {
    throw new Error('package.json already has a "packageManager" field; Praxis writes it from the chosen package manager');
  }
  const engines = isRecord(packageJson.engines) ? { ...packageJson.engines } : {};
  if (engines[config.packageManager] !== undefined) {
    throw new Error(`package.json already sets engines.${config.packageManager}; Praxis writes it from the chosen package manager`);
  }
  engines[config.packageManager] = packageManagerEngines(config);
  packageJson.packageManager = packageManagerSpec(config);
  packageJson.engines = engines;
  if (config.packageManager === "bun") {
    const scripts = isRecord(packageJson.scripts) ? packageJson.scripts : {};
    if (scripts.preinstall !== undefined) {
      throw new Error('package.json already has a "preinstall" script; Praxis writes it for Bun projects to refuse another Bun major');
    }
    packageJson.scripts = { preinstall: BUN_VERSION_GUARD, ...scripts };
  }
  await writeFile(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);

  if (config.packageManager === "npm") {
    const npmrcPath = path.join(root, ".npmrc");
    let existing = "";
    try {
      existing = await readFile(npmrcPath, "utf8");
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
    }
    if (/^\s*engine-strict\s*=/m.test(existing)) {
      throw new Error(".npmrc already sets engine-strict; Praxis writes it for npm projects");
    }
    const lines = [
      "# Written by Praxis. npm refuses to install when its major differs from",
      `# engines.npm in package.json (${packageManagerEngines(config)}); without engine-strict it only warns.`,
      "engine-strict=true",
    ];
    const prefix = existing.length === 0 ? "" : `${existing.replace(/\n*$/, "")}\n\n`;
    await writeFile(npmrcPath, `${prefix}${lines.join("\n")}\n`);
  }
}

/**
 * The shell command a Dockerfile runs to get the pinned package manager:
 * npm and Bun are installed from npm at the pinned release; Corepack (shipped
 * with Node 22 and 24) runs pnpm and Yarn at the release `packageManager`
 * names, so enabling it is enough.
 */
export function dockerPackageManagerSetup(config: LegacyPraxisConfig): string {
  const version = packageManagerVersion(config);
  switch (config.packageManager) {
    case "npm": return `npm install --global npm@${version}`;
    case "bun": return `npm install --global bun@${version}`;
    case "pnpm":
    case "yarn": return "corepack enable";
  }
}

/**
 * Dockerfile lines that stop a Yarn full-stack image build when a dependency
 * of the workspace it ships has no entry in yarn.lock. Yarn 1's
 * `--frozen-lockfile` compares only the root package.json with yarn.lock (a
 * Yarn 1 defect), so without this a dependency added to `<workspace>/package.json`
 * alone would install at whatever release the registry serves. Yarn 1 keys
 * every lockfile entry by the `name@range` a package.json asks for, so a
 * missing key is a dependency the lockfile does not pin. `yarn check
 * --integrity` (what CI runs) cannot be used here: the image installs one
 * workspace, and that check compares the whole workspace's tree.
 * Without yarn.lock the check passes, and the next step reports the missing
 * lockfile.
 */
export function yarnWorkspaceLockCheck(workspace: "backend" | "frontend"): string {
  const script = [
    "const fs = require(\"fs\");",
    "if (!fs.existsSync(\"yarn.lock\")) process.exit(0);",
    "const locked = new Set();",
    "for (const line of fs.readFileSync(\"yarn.lock\", \"utf8\").split(\"\\n\").map((text) => text.trimEnd())) {",
    "  if (!line.endsWith(\":\") || line.startsWith(\" \") || line.startsWith(\"#\")) continue;",
    "  for (const key of line.slice(0, -1).split(\", \")) locked.add(key.replace(/^\"|\"$/g, \"\"));",
    "}",
    `const manifest = JSON.parse(fs.readFileSync("${workspace}/package.json", "utf8"));`,
    "const missing = [];",
    "for (const field of [\"dependencies\", \"devDependencies\", \"optionalDependencies\"]) {",
    "  for (const [name, range] of Object.entries(manifest[field] || {})) {",
    "    if (!range.startsWith(\"link:\") && !locked.has(name + \"@\" + range)) missing.push(name + \"@\" + range);",
    "  }",
    "}",
    "if (missing.length > 0) {",
    `  console.error("yarn.lock has no entry for " + missing.join(", ") + " from ${workspace}/package.json. Run yarn install at the repository root and commit yarn.lock.");`,
    "  process.exit(1);",
    "}",
  ];
  return [
    "# Yarn 1's frozen install compares only the root package.json with yarn.lock",
    `# (a Yarn 1 defect). Stop when one of the ${workspace}'s dependencies has no`,
    "# yarn.lock entry, instead of installing it at whatever release is newest.",
    "RUN node -e ' \\",
    ...script.map((line) => `  ${line} \\`),
    "  '",
  ].join("\n");
}

/**
 * The prefix that runs a backend package script, so that `<prefix> build`
 * builds the backend. In a full-stack workspace it is filtered to the
 * backend workspace and runs from the repository root; in a backend-only
 * project it is the plain `run`.
 */
export function backendScriptRunner(config: LegacyPraxisConfig): string {
  const packageManager = config.packageManager;
  if (config.projectType !== "fullstack") return `${packageManager} run`;
  switch (packageManager) {
    case "npm": return "npm run --workspace backend";
    case "pnpm": return "pnpm --filter ./backend run";
    // Yarn 1 selects a workspace by package name.
    case "yarn": return `yarn workspace ${config.name}-backend run`;
    // `bun run --filter` does not pass SIGTERM on to the script, so a platform
    // stopping the service would leave the server running; --cwd does.
    case "bun": return "bun run --cwd backend";
  }
}

/**
 * The repository-root files that change what a full-stack backend installs:
 * the root manifest, the lockfile, npm's .npmrc and pnpm's workspace file.
 * Railway's watch patterns and Render's build filter list them with backend/.
 */
export function workspaceInstallFiles(packageManager: PackageManager): string[] {
  return [
    "package.json",
    LOCKFILES[packageManager],
    ".npmrc",
    ...(packageManager === "pnpm" ? ["pnpm-workspace.yaml"] : []),
  ];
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
export function dependencyNotes(config: LegacyPraxisConfig, policy: InstallPolicy): string {
  const packageManager = config.packageManager;
  const lockfile = LOCKFILES[packageManager];
  const lines = [
    "## Dependencies",
    "",
    `Every direct dependency in \`package.json\` is pinned to an exact version, so the same Praxis version and the same \`praxis.config.json\` always write the same dependency list. Your first \`${packageManager} install\` writes \`${lockfile}\`, which pins every transitive dependency as well: commit it, and later installs reproduce the same tree (\`${installFrozen(packageManager)}\` fails instead of changing it). CI, the Docker images and the deploy files install with \`${installFrozen(packageManager)}\`, so they stop with a clear message until \`${lockfile}\` is committed. Dependabot (\`.github/dependabot.yml\`) proposes pin updates weekly.`,
    "",
    pinNote(config),
  ];
  if (packageManager === "yarn" && config.projectType === "fullstack") {
    const images = config.deployment.includes("docker")
      ? ", and each Docker image checks that `yarn.lock` has an entry for every dependency of the workspace it ships"
      : "";
    lines.push(
      "",
      `Yarn 1's \`--frozen-lockfile\` compares only the root \`package.json\` with \`yarn.lock\`: a dependency added to \`frontend/package.json\` or \`backend/package.json\` without updating \`yarn.lock\` installs at whatever release is newest. CI therefore also runs \`yarn check --integrity\`, which fails when \`yarn.lock\` does not match every workspace${images}. Run \`yarn install\` at the repository root after changing a workspace's dependencies, and commit \`yarn.lock\`.`,
    );
  }
  if (config.deployment.includes("netlify")) lines.push("", netlifyNote(config));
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

/**
 * The README paragraph on how Netlify installs this project. Netlify runs its
 * own install before the build command and has no setting to skip it, so
 * netlify.toml makes that install frozen (pnpm, Yarn, Bun) or a no-op that
 * the build command follows with `npm ci` (npm).
 */
function netlifyNote(config: LegacyPraxisConfig): string {
  const where = config.projectType === "fullstack"
    ? "`netlify.toml` at the repository root sets the base directory to `frontend/`, where Netlify installs and builds; from there the install covers the whole workspace and reads the root lockfile, and only the frontend is built."
    : "`netlify.toml` at the repository root builds the site.";
  const version = packageManagerVersion(config);
  switch (config.packageManager) {
    case "npm":
      return `${where} Netlify runs its own \`npm install\` before the build command and has no setting to skip it, so \`NPM_FLAGS = "--dry-run"\` makes that install write nothing and the build command starts with \`npm ci\`. \`NPM_VERSION\` makes Netlify install npm ${version}.`;
    case "pnpm":
      return `${where} Netlify runs \`pnpm install\` itself before the build command; \`PNPM_FLAGS = "--frozen-lockfile"\` makes it install from \`pnpm-lock.yaml\` without changing it. Netlify enables Corepack, which runs the pnpm release \`packageManager\` names.`;
    case "yarn":
      return `${where} Netlify runs \`yarn install\` itself before the build command; \`YARN_FLAGS = "--frozen-lockfile --no-ignore-optional"\` makes it install from \`yarn.lock\` without changing it. Netlify documents \`--ignore-optional\` among its default Yarn flags, which leaves out the native binaries the build tools load, and Yarn 1 does not let a later \`--no-ignore-optional\` undo it, so the build command starts with \`yarn install --frozen-lockfile --check-files\`, which adds any file \`yarn.lock\` pins that is missing. Netlify enables Corepack, which runs the Yarn release \`packageManager\` names.`;
    case "bun":
      return `${where} Netlify runs \`bun install\` itself before the build command; \`BUN_FLAGS = "--frozen-lockfile"\` makes it install from \`bun.lock\` without changing it, and \`BUN_VERSION\` makes Netlify install Bun ${version}.`;
  }
}

/** The README paragraph on the `packageManager` pin and what enforces it. */
function pinNote(config: LegacyPraxisConfig): string {
  const spec = packageManagerSpec(config);
  const engines = packageManagerEngines(config);
  const lead = `\`package.json\` pins the package manager to \`${spec}\` (\`packageManager\`) and accepts only that major (\`engines.${config.packageManager}: "${engines}"\`). The Dockerfiles and CI use the same release.`;
  switch (config.packageManager) {
    case "npm":
      return `${lead} npm does not read \`packageManager\`; \`engine-strict=true\` in \`.npmrc\` makes it refuse to install with another major (it also makes npm refuse a dependency whose \`engines\` excludes your Node.js version). Install the pinned release with \`npm install --global npm@${packageManagerVersion(config)}\`.`;
    case "pnpm":
      return `${lead} pnpm runs the pinned release itself (it downloads and switches to it), and refuses to install with another major because of \`engines.pnpm\`. With Corepack (\`corepack enable\`), \`pnpm\` is the pinned release from the start.`;
    case "yarn":
      return `${lead} Run \`corepack enable\` to get exactly that release. Without Corepack, a global Yarn 1 of another 1.x release still installs, and Yarn 1 refuses only another major (\`engines.yarn\`). A Yarn 2 or later run without Corepack reads neither field, so it is not stopped: use Corepack.`;
    case "bun":
      return `${lead} Bun reads neither \`packageManager\` nor \`engines\`, so the root \`preinstall\` script does it: \`bun install\` fails with a message when the Bun running it is another major than \`engines.bun\` allows. Bun runs that script after it has resolved and linked the dependencies, so a plain \`bun install\` with another Bun may already have rewritten \`bun.lock\` (\`bun install --frozen-lockfile\` cannot), and another 1.x release is not stopped. Install the pinned one with \`curl -fsSL https://bun.sh/install | bash -s "bun-v${packageManagerVersion(config)}"\` (see https://bun.sh/docs/installation).`;
  }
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
   * workspace root. npm, pnpm and Bun install the named package and what it
   * depends on. Yarn 1 has no filtered install: it installs every workspace
   * whose package.json is present, so a Dockerfile copies only the target
   * workspace's manifest instead (see workspaceManifests).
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
