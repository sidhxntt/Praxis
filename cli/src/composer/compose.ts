import { isUtf8 } from "node:buffer";
import {
  access,
  chmod,
  mkdir,
  mkdtemp,
  readFile,
  readdir,
  rename,
  rm,
  stat,
  writeFile,
} from "node:fs/promises";
import path from "node:path";
import { PraxisConfig } from "../config/schema";
import {
  EnvironmentContribution,
  ManifestSelector,
  OutputScope,
  PackageContribution,
  PatchDefinition,
  TemplateManifest,
} from "./manifest";
import { applyDeploymentVariables } from "./deploymentVariables";
import {
  dependabotEcosystem,
  dependencyNotes,
  InstallPolicy,
  mergeInstallPolicy,
  validateInstallPolicy,
  writeInstallPolicy,
} from "./packageManagers";

export interface ComposeOptions {
  templatesRoot: string;
  destination: string;
  /**
   * Runs on the fully composed staging folder just before it is renamed into
   * place, so whatever it writes is part of the atomic step.
   */
  beforePublish?: (staging: string) => Promise<void>;
}

export async function composeProject(
  config: PraxisConfig,
  moduleIds: string[],
  options: ComposeOptions,
): Promise<void> {
  await assertDestinationAvailable(options.destination);
  await mkdir(path.dirname(options.destination), { recursive: true });
  const staging = await mkdtemp(
    path.join(path.dirname(options.destination), `.${path.basename(options.destination)}.praxis-`),
  );

  try {
    const manifests = await Promise.all(
      moduleIds.map((id) => loadManifest(options.templatesRoot, id)),
    );
    for (const manifest of manifests) {
      for (const overlay of manifest.overlays ?? []) {
        if (!selectorMatches(overlay, config)) continue;
        const output = outputDirectory(staging, overlay.scope, config);
        if (output === undefined) continue;
        const moduleRoot = path.resolve(options.templatesRoot, manifest.id);
        const source = confinedPath(moduleRoot, overlay.source, "overlay source");
        await copyOverlay(source, output, config, staging, overlay.replace === true);
      }
      for (const patch of manifest.patches ?? []) {
        if (!selectorMatches(patch, config)) continue;
        const output = outputDirectory(staging, patch.scope, config);
        if (output === undefined) continue;
        await applyPatch(staging, output, patch, config, manifest.id);
      }
    }

    const packages = manifests.flatMap((manifest) =>
      (manifest.packages ?? []).map((contribution) => ({ module: manifest.id, contribution })),
    );
    await applyPackages(staging, config, packages);
    await applyEnvironment(staging, config, manifests.flatMap((item) => item.env ?? []));
    await applyDeploymentVariables(staging, outputDirectory(staging, "backend", config));
    await ensureProjectReadmes(staging, config);
    await applyInstallPolicy(staging, config, packages);
    await ensureFrontendDesign(staging, config);
    await ensureGitAttributes(staging);
    await writeFile(
      path.join(staging, "praxis.config.json"),
      `${JSON.stringify(config, null, 2)}\n`,
    );
    await options.beforePublish?.(staging);
    // mkdtemp creates the staging directory as 0700; the published project
    // folder gets ordinary directory permissions.
    await chmod(staging, 0o755);
    await rename(staging, options.destination);
  } catch (error) {
    await rm(staging, { recursive: true, force: true });
    throw error;
  }
}

async function applyPatch(
  staging: string,
  output: string,
  patch: PatchDefinition,
  config: PraxisConfig,
  moduleId: string,
): Promise<void> {
  const filePath = confinedPath(output, patch.file, "patch target");
  const relative = path.relative(staging, filePath);
  const original = await readFile(filePath, "utf8");
  // A Windows checkout with autocrlf turns template files into CRLF while the
  // manifest anchors are written with "\n". Match on LF and restore CRLF after.
  const crlf = original.includes("\r\n");
  const contents = crlf ? toLf(original) : original;
  const find = toLf(patch.find);
  // An empty find string fills a placeholder file (empty or whitespace only).
  // Against a file with content it would match everywhere, so it is ambiguous.
  const occurrences = find.length === 0
    ? contents.trim().length === 0 ? 1 : Number.POSITIVE_INFINITY
    : countOccurrences(contents, find);
  if (occurrences === 0) {
    throw new Error(`patch target not found in "${relative}" (module ${moduleId})`);
  }
  if (occurrences > 1) {
    throw new Error(
      find.length === 0
        ? `patch target is ambiguous in "${relative}" (module ${moduleId}): an empty find string only fills an empty file`
        : `patch target is ambiguous in "${relative}" (module ${moduleId}): ${occurrences} matches`,
    );
  }
  const replacement = toLf(replaceTokens(patch.replace, config));
  // A function replacer keeps "$&", "$$", "$1" and "$<name>" literal.
  const patched = contents.replace(find, () => replacement);
  await writeFile(filePath, crlf ? patched.replace(/\n/g, "\r\n") : patched);
}

function toLf(value: string): string {
  return value.replace(/\r\n/g, "\n");
}

function countOccurrences(contents: string, find: string): number {
  let count = 0;
  for (
    let index = contents.indexOf(find);
    index !== -1;
    index = contents.indexOf(find, index + 1)
  ) {
    count += 1;
  }
  return count;
}

const GIT_ATTRIBUTES = "# Keep line endings stable across operating systems.\n* text=auto eol=lf\n";

async function ensureGitAttributes(staging: string): Promise<void> {
  const destination = path.join(staging, ".gitattributes");
  if (await exists(destination)) return;
  await writeFile(destination, GIT_ATTRIBUTES);
}

async function exists(file: string): Promise<boolean> {
  try {
    await access(file);
    return true;
  } catch (error) {
    if (!isNodeError(error) || error.code !== "ENOENT") throw error;
    return false;
  }
}

async function ensureFrontendDesign(
  staging: string,
  config: PraxisConfig,
): Promise<void> {
  if (config.projectType === "pro-backend" || !config.frontend) return;
  const directory = outputDirectory(staging, "frontend", config);
  if (directory === undefined) return;
  const destination = path.join(directory, "DESIGN.md");
  if (await exists(destination)) return;

  await writeFile(destination, `# ${config.name} — Frontend Design\n\n## Foundation\n\n- Framework: \`${config.frontend.framework}\`\n- Language: \`${config.language}\`\n- Styling: Tailwind CSS with shadcn/ui-compatible primitives\n- UI direction: clean starter foundation\n\n## Design principles\n\n1. Keep layout, typography, color, spacing, and interaction decisions explicit.\n2. Prefer accessible semantic components and visible keyboard focus states.\n3. Use reusable design tokens instead of isolated visual values.\n4. Preserve the selected framework's native project conventions.\n5. Update this document whenever the visual system or component rules change.\n\n## Starting system\n\nThe starter intentionally provides an adaptable foundation rather than a prescribed brand. Define the product palette, type scale, spacing rhythm, radii, elevation, responsive breakpoints, and component states here before expanding the interface.\n`);
}

async function ensureProjectReadmes(
  staging: string,
  config: PraxisConfig,
): Promise<void> {
  if (config.projectType === "pro-backend") {
    await writeReadmeIfMissing(staging, backendReadme(config));
    return;
  }

  if (config.projectType === "frontend") {
    await writeReadmeIfMissing(staging, frontendReadme(config));
    return;
  }

  if (config.projectType === "backend") {
    await writeReadmeIfMissing(staging, backendReadme(config));
    return;
  }

  await writeReadmeIfMissing(staging, workspaceReadme(config));
  await writeReadmeIfMissing(path.join(staging, "frontend"), frontendReadme(config));
  await writeReadmeIfMissing(path.join(staging, "backend"), backendReadme(config));
}

async function writeReadmeIfMissing(directory: string, contents: string): Promise<void> {
  const destination = path.join(directory, "README.md");
  if (await exists(destination)) return;
  await mkdir(directory, { recursive: true });
  await writeFile(destination, contents);
}

function workspaceReadme(config: PraxisConfig): string {
  return `# ${config.name}\n\nGenerated by Praxis Flow as a full-stack workspace.\n\n## Before you run it\n\nThe backend requires environment configuration. Copy \`backend/.env.example\` to \`backend/.env\` and provide every required value before starting the application. The backend is not ready to run until this file is configured.\n\nIf the frontend has a \`frontend/.env.example\`, copy it to \`frontend/.env\` and configure those public values too.\n\nSee \`frontend/README.md\` and \`backend/README.md\` for component-specific setup.\n`;
}

function frontendReadme(config: Exclude<PraxisConfig, { projectType: "pro-backend" }>): string {
  const frontend = config.frontend;
  const style = frontend?.ui?.mode === "template"
    ? `the \`${frontend.ui.style}\` UI template`
    : "the Tailwind CSS and shadcn/ui starter";
  const design = frontend?.ui?.mode === "template"
    ? "The selected UI template's design specification, its tokens and its props are in `DESIGN.md`."
    : "No UI template was selected. `DESIGN.md` specifies the starter's palette, type scale, spacing, radii and motion, which the theme file carries as CSS variables and a Tailwind theme.";
  return `# ${config.name}${config.projectType === "fullstack" ? " frontend" : ""}\n\nGenerated by Praxis Flow using \`${frontend?.framework}\`, \`${config.language}\`, and ${style}.\n\n## Setup\n\n1. Install dependencies with \`${config.packageManager} install\`.\n2. If \`.env.example\` exists, copy it to \`.env\` and fill in the required public values.\n3. Start development with \`${config.packageManager} run dev\`.\n\n${design}\n`;
}

function backendReadme(config: PraxisConfig): string {
  if (config.projectType === "pro-backend") {
    return `# ${config.name}\n\nGenerated by Praxis Pro.\n\n## Required environment setup\n\nThe backend will not work correctly until its environment is configured. Copy \`.env.example\` to \`.env\`, replace every required placeholder, and never commit \`.env\`.\n\nConsult \`docs/operations.md\` for stack-specific startup, migrations, health checks, and deployment guidance.\n`;
  }
  return `# ${config.name}${config.projectType === "fullstack" ? " backend" : ""}\n\nGenerated by Praxis Flow using Express and \`${config.language}\`.\n\n## Required environment setup\n\nThe backend will not work correctly until its environment is configured.\n\n1. Copy \`.env.example\` to \`.env\`.\n2. Fill in every required value for the selected database, authentication, cache, and deployment modules.\n3. Never commit \`.env\`; commit only \`.env.example\`.\n4. Install dependencies with \`${config.packageManager} install\`.\n5. Start development with \`${config.packageManager} run dev\`.\n\nIf a database module is enabled, apply its generated Prisma migrations before serving requests.\n`;
}

async function assertDestinationAvailable(destination: string): Promise<void> {
  if (await exists(destination)) {
    throw new Error(`destination already exists: ${destination}`);
  }
}

async function loadManifest(root: string, id: string): Promise<TemplateManifest> {
  if (!/^[a-z0-9][a-z0-9.-]*$/.test(id)) {
    throw new Error(`invalid module id "${id}"`);
  }
  const moduleRoot = confinedPath(path.resolve(root), id, "module path");
  const contents = await readFile(path.join(moduleRoot, "manifest.json"), "utf8");
  let manifest: TemplateManifest;
  try {
    manifest = JSON.parse(contents) as TemplateManifest;
  } catch (error) {
    throw new Error(`manifest for ${id} is not valid JSON: ${(error as Error).message}`);
  }
  if (manifest.id !== id) {
    throw new Error(`manifest id mismatch for ${id}`);
  }
  validateManifest(manifest);
  return manifest;
}

const OUTPUT_SCOPES: readonly string[] = ["root", "frontend", "backend"];

function validateManifest(manifest: TemplateManifest): void {
  const groups: Array<[string, Array<{ scope: unknown }> | undefined]> = [
    ["overlay", manifest.overlays],
    ["package contribution", manifest.packages],
    ["environment contribution", manifest.env],
    ["patch", manifest.patches],
  ];
  for (const [label, items] of groups) {
    for (const item of items ?? []) {
      if (typeof item.scope !== "string" || !OUTPUT_SCOPES.includes(item.scope)) {
        throw new Error(`${manifest.id}: ${label} has invalid scope ${JSON.stringify(item.scope)}`);
      }
    }
  }
  for (const contribution of manifest.packages ?? []) {
    validateInstallPolicy(manifest.id, contribution);
  }
  for (const patch of manifest.patches ?? []) {
    if (
      typeof patch.file !== "string"
      || typeof patch.find !== "string"
      || typeof patch.replace !== "string"
    ) {
      throw new Error(`${manifest.id}: a patch needs string "file", "find" and "replace" fields`);
    }
  }
}

function confinedPath(root: string, candidate: string, label: string): string {
  const resolvedRoot = path.resolve(root);
  const resolved = path.resolve(resolvedRoot, candidate);
  if (resolved !== resolvedRoot && !resolved.startsWith(`${resolvedRoot}${path.sep}`)) {
    throw new Error(`${label} escapes its allowed directory`);
  }
  return resolved;
}

function isNodeError(error: unknown): error is NodeJS.ErrnoException {
  return error instanceof Error && "code" in error;
}

/**
 * Resolves where a scope writes in this project's layout. A scope the layout
 * does not have (`backend` in a frontend-only project, `frontend` in a backend
 * or Pro project) is unselected: the result is undefined and the contribution
 * is skipped rather than written into the project root.
 */
function outputDirectory(
  staging: string,
  scope: OutputScope,
  config: PraxisConfig,
): string | undefined {
  if (scope === "root") return staging;
  if (config.projectType === "fullstack") return path.join(staging, scope);
  const available: OutputScope = config.projectType === "frontend" ? "frontend" : "backend";
  return scope === available ? staging : undefined;
}

/**
 * npm never packs a file named `.gitignore`, so templates store these dotfiles
 * without the leading dot and the composer restores the name on copy.
 */
const DOTFILE_RENAMES: Readonly<Record<string, string>> = {
  gitignore: ".gitignore",
  gitattributes: ".gitattributes",
};

async function copyOverlay(
  source: string,
  destination: string,
  config: PraxisConfig,
  staging: string,
  replace: boolean,
): Promise<void> {
  const entries = await readdir(source, { withFileTypes: true });
  for (const entry of entries) {
    const sourcePath = path.join(source, entry.name);
    const name = DOTFILE_RENAMES[entry.name] ?? replaceTokens(entry.name, config);
    if (name.length === 0 || name === "." || name === ".." || /[\\/]/.test(name)) {
      throw new Error(`overlay entry "${entry.name}" resolves to an invalid name "${name}"`);
    }
    const destinationPath = confinedPath(destination, name, "overlay output");
    if (entry.isDirectory()) {
      await copyOverlay(sourcePath, destinationPath, config, staging, replace);
      continue;
    }
    if (!entry.isFile()) continue;
    await mkdir(path.dirname(destinationPath), { recursive: true });
    await copyFile(sourcePath, destinationPath, config, staging, replace);
  }
}

/**
 * Decides by content, not by extension: a file is text only when it is valid
 * UTF-8 and has no NUL byte in its first 8,000 bytes. Text has its tokens
 * replaced; everything else is copied byte for byte.
 */
export function isBinaryContent(contents: Buffer): boolean {
  if (contents.subarray(0, 8000).includes(0)) return true;
  return !isUtf8(contents);
}

async function copyFile(
  sourcePath: string,
  destinationPath: string,
  config: PraxisConfig,
  staging: string,
  replace: boolean,
): Promise<void> {
  const raw = await readFile(sourcePath);
  const contents = isBinaryContent(raw)
    ? raw
    : Buffer.from(replaceTokens(raw.toString("utf8"), config), "utf8");
  let existing: Buffer | undefined;
  try {
    existing = await readFile(destinationPath);
  } catch (error) {
    if (!isNodeError(error) || error.code !== "ENOENT") throw error;
  }
  if (existing && !existing.equals(contents) && !replace) {
    throw new Error(`file conflict at "${path.relative(staging, destinationPath)}"`);
  }
  if (!existing || !existing.equals(contents)) await writeFile(destinationPath, contents);
  const executable = ((await stat(sourcePath)).mode & 0o111) !== 0;
  await chmod(destinationPath, executable ? 0o755 : 0o644);
}

function replaceTokens(contents: string, config: PraxisConfig): string {
  const requestedCapabilities = config.projectType === "pro-backend"
    ? config.pro.requestedCapabilities
    : [];
  const resolvedCapabilities = config.projectType === "pro-backend"
    ? config.pro.resolvedCapabilities
    : [];
  const tokens: Record<string, string> = {
    projectName: config.name,
    packageManager:
      config.projectType === "pro-backend"
        ? config.pro.stack === "python-django" ? "pdm" : "go"
        : config.packageManager,
    dependabotEcosystem:
      config.projectType === "pro-backend" ? "" : dependabotEcosystem(config.packageManager),
    proStack: config.projectType === "pro-backend" ? config.pro.stack : "",
    cloud: config.projectType === "pro-backend" ? config.pro.cloud ?? "" : "",
    backendPort:
      config.projectType === "pro-backend"
        ? config.pro.stack === "python-django" ? "8000" : "8080"
        : "",
    requestedCapabilities: requestedCapabilities.join(", ") || "none",
    impliedCapabilities:
      resolvedCapabilities.filter((capability) => !requestedCapabilities.includes(capability)).join(", ") || "none",
    resolvedCapabilities: resolvedCapabilities.join(", ") || "none",
  };
  return Object.entries(tokens).reduce(
    (result, [name, value]) => result.split(`{{${name}}}`).join(value),
    contents,
  );
}

interface OwnedPackageContribution {
  module: string;
  contribution: PackageContribution;
}

const PACKAGE_FIELDS = ["dependencies", "devDependencies", "scripts"] as const;

/**
 * Merges package contributions per output directory. Two different values for
 * the same dependency or script are a conflict, whether the earlier value came
 * from another module or from the template's own package.json. The one
 * exception is a module refining its own earlier contribution, which is how a
 * module states a language-specific variant (for example a TypeScript build
 * script) after its common defaults.
 */
async function applyPackages(
  staging: string,
  config: PraxisConfig,
  owned: OwnedPackageContribution[],
): Promise<void> {
  const targets = new Map<string, { scope: OutputScope; items: OwnedPackageContribution[] }>();
  for (const item of owned) {
    if (!contributionMatches(item.contribution, config)) continue;
    const directory = outputDirectory(staging, item.contribution.scope, config);
    if (directory === undefined) continue;
    const target = targets.get(directory) ?? { scope: item.contribution.scope, items: [] };
    target.items.push(item);
    targets.set(directory, target);
  }

  for (const [directory, { scope, items }] of targets) {
    const packagePath = path.join(directory, "package.json");
    const relative = path.relative(staging, packagePath);
    const existing = await readPackageJson(packagePath, relative);
    if (existing === undefined) await mkdir(directory, { recursive: true });
    const workspaceMember = config.projectType === "fullstack" && scope !== "root";
    // name (and, for a workspace member, version) lead the file. Yarn 1
    // ignores a workspace package without a version and installs nothing.
    const packageJson: Record<string, unknown> = {
      name: existing?.name ?? (workspaceMember ? `${config.name}-${scope}` : config.name),
      ...(workspaceMember ? { version: existing?.version ?? "0.1.0" } : {}),
      ...existing,
    };

    const owners = new Map<string, string>();
    const records = {} as Record<(typeof PACKAGE_FIELDS)[number], Record<string, string>>;
    for (const field of PACKAGE_FIELDS) {
      const current = packageJson[field];
      if (current !== undefined && !isStringRecord(current)) {
        throw new Error(`"${relative}" has a "${field}" field that is not an object of strings`);
      }
      records[field] = { ...(current ?? {}) };
      for (const key of Object.keys(records[field])) {
        owners.set(`${field}.${key}`, `the template's ${relative}`);
      }
    }

    for (const { module, contribution } of items) {
      for (const field of PACKAGE_FIELDS) {
        for (const [key, value] of Object.entries(contribution[field] ?? {})) {
          const id = `${field}.${key}`;
          const owner = owners.get(id);
          if (owner !== undefined && owner !== module && records[field][key] !== value) {
            throw new Error(
              `package conflict in "${relative}": ${id} is "${records[field][key]}" from ${owner} and "${value}" from ${module}`,
            );
          }
          records[field][key] = value;
          if (owner === undefined) owners.set(id, module);
        }
      }
    }

    for (const field of PACKAGE_FIELDS) packageJson[field] = records[field];
    removeEmptyRecords(packageJson);
    await writeFile(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);
  }
}

/**
 * Overrides and build-script approvals only take effect at the install root
 * (the workspace root of a fullstack project), whatever scope the module
 * contributed them for. A contribution whose scope the layout lacks is skipped,
 * like every other contribution. The root README then explains the result.
 */
async function applyInstallPolicy(
  staging: string,
  config: PraxisConfig,
  owned: OwnedPackageContribution[],
): Promise<void> {
  if (config.projectType === "pro-backend") return;
  const selected = owned.filter(({ contribution }) =>
    contributionMatches(contribution, config)
    && outputDirectory(staging, contribution.scope, config) !== undefined);
  const policy: InstallPolicy = mergeInstallPolicy(selected);
  await writeInstallPolicy(staging, config, policy);
  const readme = path.join(staging, "README.md");
  if (await exists(readme)) {
    const contents = await readFile(readme, "utf8");
    await writeFile(
      readme,
      `${contents.replace(/\n*$/, "")}\n\n${dependencyNotes(config.packageManager, policy)}`,
    );
  }
}

async function readPackageJson(
  packagePath: string,
  relative: string,
): Promise<Record<string, unknown> | undefined> {
  let contents: string;
  try {
    contents = await readFile(packagePath, "utf8");
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") return undefined;
    throw error;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(contents);
  } catch (error) {
    throw new Error(`"${relative}" is not valid JSON: ${(error as Error).message}`);
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error(`"${relative}" must contain a JSON object`);
  }
  return parsed as Record<string, unknown>;
}

function isStringRecord(value: unknown): value is Record<string, string> {
  return !!value && typeof value === "object" && !Array.isArray(value)
    && Object.values(value).every((item) => typeof item === "string");
}

async function applyEnvironment(
  staging: string,
  config: PraxisConfig,
  contributions: EnvironmentContribution[],
): Promise<void> {
  contributions = contributions.filter((item) => contributionMatches(item, config));
  for (const scope of new Set(contributions.map((item) => item.scope))) {
    const directory = outputDirectory(staging, scope, config);
    if (directory === undefined) continue;
    // Keyed by variable name: repeats of the same line collapse, while two
    // different defaults for one variable are a conflict.
    const entries = new Map<string, string>();
    for (const item of contributions.filter((contribution) => contribution.scope === scope)) {
      for (const key of item.keys) {
        const line = replaceTokens(key.includes("=") ? key : `${key}=`, config);
        const name = line.slice(0, line.indexOf("="));
        const existing = entries.get(name);
        if (existing !== undefined && existing !== line) {
          throw new Error(
            `environment conflict in "${path.relative(staging, path.join(directory, ".env.example"))}": "${existing}" and "${line}"`,
          );
        }
        entries.set(name, line);
      }
    }
    if (entries.size === 0) continue;
    await mkdir(directory, { recursive: true });
    const contents = [...entries.values()].sort().join("\n");
    await writeFile(path.join(directory, ".env.example"), `${contents}\n`);
  }
}

function contributionMatches(
  contribution: PackageContribution | EnvironmentContribution,
  config: PraxisConfig,
): boolean {
  return selectorMatches(contribution, config);
}

function selectorMatches(
  selector: ManifestSelector,
  config: PraxisConfig,
): boolean {
  if (selector.projectType && selector.projectType !== config.projectType) {
    return false;
  }
  if (config.projectType === "pro-backend") {
    return !selector.language
      && !selector.framework
      && !selector.cache
      && !selector.database
      && (!selector.proStack || selector.proStack === config.pro.stack)
      && (!selector.capability
        || config.pro.resolvedCapabilities.includes(selector.capability))
      && (!selector.cloud || selector.cloud === config.pro.cloud);
  }
  return (!selector.language || selector.language === config.language)
    && (!selector.framework || selector.framework === config.frontend?.framework)
    && (!selector.cache || selector.cache === config.backend?.cache)
    && (!selector.database || selector.database === config.backend?.database)
    && !selector.proStack
    && !selector.capability
    && !selector.cloud;
}

function removeEmptyRecords(packageJson: Record<string, unknown>): void {
  for (const key of PACKAGE_FIELDS) {
    const value = packageJson[key];
    if (value && typeof value === "object" && Object.keys(value).length === 0) {
      delete packageJson[key];
    }
  }
}
