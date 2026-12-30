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
import { praxisVersion, toConfigRecord } from "../config/record";
import { PackageManager, PraxisConfig } from "../config/schema";
import { isFullstackView, nodeSide } from "../config/legacy";
import {
  EnvironmentContribution,
  ManifestSelector,
  OutputScope,
  OverlayDefinition,
  PackageContribution,
  PatchDefinition,
  REWRITE_RULES,
  RewriteRule,
  selectionContext,
  selectorMatches as matchesSelector,
  TemplateManifest,
  validateSelector,
} from "./manifest";
import { applyBuildArguments, applyDeploymentVariables } from "./deploymentVariables";
import { infrastructureTokens } from "./infrastructure";
import {
  backendScriptRunner,
  dependabotEcosystem,
  dependencyNotes,
  dockerInstallCache,
  dockerPackageManagerSetup,
  InstallPolicy,
  installFrozen,
  lockfileName,
  mergeInstallPolicy,
  packageManagerSpec,
  packageManagerVersion,
  validateInstallPolicy,
  workspaceInstallFiles,
  writeInstallPolicy,
  writePackageManagerPin,
  yarnWorkspaceLockCheck,
} from "./packageManagers";

export interface ComposeOptions {
  templatesRoot: string;
  destination: string;
  /**
   * The intent record written to praxis.config.json inside the staging folder,
   * so it is part of the atomic rename. Defaults to toConfigRecord(config).
   */
  record?: Record<string, unknown>;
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
  // {{praxisVersion}} in templates is the version the record names: the running
  // CLI for a new project, the version that wrote it for doctor, diff and add.
  const recorded = options.record?.praxisVersion;
  if (typeof recorded === "string") config = { ...config, praxisVersion: recorded };
  await mkdir(path.dirname(options.destination), { recursive: true });
  const staging = await mkdtemp(
    path.join(path.dirname(options.destination), `.${path.basename(options.destination)}.praxis-`),
  );

  try {
    const manifests = await loadManifests(options.templatesRoot, moduleIds);
    for (const manifest of manifests) {
      for (const overlay of manifest.overlays ?? []) {
        if (!selectorMatches(overlay, config)) continue;
        const scopeOutput = outputDirectory(staging, overlay.scope, config);
        if (scopeOutput === undefined) continue;
        const source = overlaySource(options.templatesRoot, manifest.id, overlay);
        const output = confinedPath(scopeOutput, overlay.target ?? ".", "overlay output");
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
    await applyBuildArguments(staging, outputDirectory(staging, "frontend", config));
    await ensureProjectReadmes(staging, config);
    await applyInstallPolicy(staging, config, packages);
    await ensureFrontendDesign(staging, config);
    await ensureGitAttributes(staging);
    await writeFile(
      path.join(staging, "praxis.config.json"),
      `${JSON.stringify(options.record ?? toConfigRecord(config), null, 2)}\n`,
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

/** The text a patch looks for is not in the file, or is there more than once. */
class PatchTargetError extends Error {}

async function applyPatch(
  staging: string,
  output: string,
  patch: PatchDefinition,
  config: PraxisConfig,
  moduleId: string,
  options: { existingProject?: boolean; fit?: (text: string) => string } = {},
): Promise<void> {
  const filePath = confinedPath(output, patch.file, "patch target");
  const relative = path.relative(staging, filePath);
  const original = await readFile(filePath, "utf8");
  // A Windows checkout with autocrlf turns template files into CRLF while the
  // manifest anchors are written with "\n". Match on LF and restore CRLF after.
  const crlf = original.includes("\r\n");
  const contents = crlf ? toLf(original) : original;
  // Tokens resolve in the find text too: a language-neutral template's patch can
  // find a line whose text is a stack parameter (LOG_LEVEL: INFO or info).
  const fit = options.fit ?? ((text: string) => text);
  const find = fit(toLf(replaceTokens(patch.find, config)));
  // An empty find string fills a placeholder file (empty or whitespace only).
  // Against a file with content it would match everywhere, so it is ambiguous.
  let occurrences = find.length === 0
    ? contents.trim().length === 0 ? 1 : Number.POSITIVE_INFINITY
    : countOccurrences(contents, find);
  let target = find;
  // In a project that already exists, formatters may have re-indented an
  // anchor line (go mod tidy writes "// @praxis:dependencies" at column 0).
  // A single-line anchor then matches its line whatever the indentation, and
  // the whole line is replaced.
  if (occurrences === 0 && options.existingProject && find.includes("@praxis:") && !find.includes("\n")) {
    const lines = contents.split("\n").filter((line) => line.trim() === find.trim());
    occurrences = lines.length;
    if (lines.length === 1) target = lines[0];
  }
  if (occurrences === 0) {
    throw new PatchTargetError(`patch target not found in "${relative}" (module ${moduleId})`);
  }
  if (occurrences > 1) {
    throw new PatchTargetError(
      find.length === 0
        ? `patch target is ambiguous in "${relative}" (module ${moduleId}): an empty find string only fills an empty file`
        : `patch target is ambiguous in "${relative}" (module ${moduleId}): ${occurrences} matches`,
    );
  }
  const replacement = fit(toLf(replaceTokens(patch.replace, config)));
  // A function replacer keeps "$&", "$$", "$1" and "$<name>" literal.
  const patched = target === find
    ? contents.replace(find, () => replacement)
    : contents.replace(new RegExp(`^${escapeForRegExp(target)}$`, "m"), () => replacement);
  await writeFile(filePath, crlf ? patched.replace(/\n/g, "\r\n") : patched);
}

function escapeForRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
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
  const node = nodeSide(config);
  if (!node?.frontend) return;
  const directory = outputDirectory(staging, "frontend", config);
  if (directory === undefined) return;
  const destination = path.join(directory, "DESIGN.md");
  if (await exists(destination)) return;

  await writeFile(destination, `# ${config.name} — Frontend Design\n\n## Foundation\n\n- Framework: \`${node.frontend.framework}\`\n- Language: \`${node.language}\`\n- Styling: Tailwind CSS with shadcn/ui-compatible primitives\n- UI direction: clean starter foundation\n\n## Design principles\n\n1. Keep layout, typography, color, spacing, and interaction decisions explicit.\n2. Prefer accessible semantic components and visible keyboard focus states.\n3. Use reusable design tokens instead of isolated visual values.\n4. Preserve the selected framework's native project conventions.\n5. Update this document whenever the visual system or component rules change.\n\n## Starting system\n\nThe starter intentionally provides an adaptable foundation rather than a prescribed brand. Define the product palette, type scale, spacing rhythm, radii, elevation, responsive breakpoints, and component states here before expanding the interface.\n`);
}

async function ensureProjectReadmes(
  staging: string,
  config: PraxisConfig,
): Promise<void> {
  const node = nodeSide(config);
  if (config.projectType === "pro-backend" && node) {
    // A Django or Gin backend beside a frontend: base.workspace writes the root README.
    await writeReadmeIfMissing(staging, workspaceReadme(config));
    await writeReadmeIfMissing(path.join(staging, "frontend"), frontendReadme(node));
    await writeReadmeIfMissing(path.join(staging, "backend"), backendReadme(config));
    return;
  }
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
  // A serverless platform folder (convex/, supabase/) sits at the root and
  // its template writes the root README; there is no backend/ folder.
  if (config.serverless) return;
  await writeReadmeIfMissing(path.join(staging, "backend"), backendReadme(config));
}

async function writeReadmeIfMissing(directory: string, contents: string): Promise<void> {
  const destination = path.join(directory, "README.md");
  if (await exists(destination)) return;
  await mkdir(directory, { recursive: true });
  await writeFile(destination, contents);
}

function workspaceReadme(config: PraxisConfig): string {
  return `# ${config.name}\n\nGenerated by Praxis as a full-stack workspace.\n\n## Before you run it\n\nThe backend requires environment configuration. Copy \`backend/.env.example\` to \`backend/.env\` and provide every required value before starting the application. The backend is not ready to run until this file is configured.\n\nIf the frontend has a \`frontend/.env.example\`, copy it to \`frontend/.env\` and configure those public values too.\n\nSee \`frontend/README.md\` and \`backend/README.md\` for component-specific setup.\n`;
}

function frontendReadme(config: Exclude<PraxisConfig, { projectType: "pro-backend" }>): string {
  const frontend = config.frontend;
  const style = frontend?.ui?.mode === "template"
    ? `the \`${frontend.ui.style}\` UI template`
    : "the Tailwind CSS and shadcn/ui starter";
  const design = frontend?.ui?.mode === "template"
    ? "The selected UI template's design specification, its tokens and its props are in `DESIGN.md`."
    : "No UI template was selected. `DESIGN.md` specifies the starter's palette, type scale, spacing, radii and motion, which the theme file carries as CSS variables and a Tailwind theme.";
  return `# ${config.name}${config.projectType === "fullstack" ? " frontend" : ""}\n\nGenerated by Praxis using \`${frontend?.framework}\`, \`${config.language}\`, and ${style}.\n\n## Setup\n\n1. Install dependencies with \`${config.packageManager} install\`.\n2. If \`.env.example\` exists, copy it to \`.env\` and fill in the required public values.\n3. Start development with \`${config.packageManager} run dev\`.\n\n${design}\n\n${searchNotes(frontend?.framework, config.packageManager)}`;
}

/** The frontend README's section about the SEO and AI-search files every generated site ships. */
function searchNotes(framework: string | undefined, packageManager: string): string {
  const [key, port] = framework === "next"
    ? ["NEXT_PUBLIC_APP_URL", "3000"]
    : framework === "astro"
      ? ["PUBLIC_APP_URL", "4321"]
      : framework === "angular" ? ["PUBLIC_APP_URL", "4200"] : ["VITE_APP_URL", "5173"];
  const served = framework === "angular"
    ? ` \`${packageManager} run build\` adds them to the build output; \`ng serve\` does not show them.`
    : "";
  return `## Search and AI search\n\nThe pages carry a title, description, canonical URL, Open Graph and Twitter card tags and schema.org JSON-LD, and the site has \`robots.txt\`, \`sitemap.xml\` and \`llms.txt\`.${served}\n\n- \`site.json\` holds the name, the description and the public pages. Add each new public page to it; leave private and utility pages out.\n- \`${key}\` in \`.env\` is the public address (\`http://localhost:${port}\` when unset). Set it to the real address where the site is built.\n\nThese are the technical basics. No ranking or citation is promised; the content is yours.\n`;
}

function backendReadme(config: PraxisConfig): string {
  if (config.projectType === "pro-backend") {
    return `# ${config.name}\n\nGenerated by Praxis.\n\n## Required environment setup\n\nThe backend will not work correctly until its environment is configured. Copy \`.env.example\` to \`.env\`, replace every required placeholder, and never commit \`.env\`.\n\nConsult \`docs/operations.md\` for stack-specific startup, migrations, health checks, and deployment guidance.\n`;
  }
  return `# ${config.name}${config.projectType === "fullstack" ? " backend" : ""}\n\nGenerated by Praxis using Express and \`typescript\`.\n\n## Required environment setup\n\nThe backend will not work correctly until its environment is configured.\n\n1. Copy \`.env.example\` to \`.env\`.\n2. Fill in every required value for the selected database, authentication, cache, and deployment modules.\n3. Never commit \`.env\`; commit only \`.env.example\`.\n4. Install dependencies with \`${config.packageManager} install\`.\n5. Start development with \`${config.packageManager} run dev\`.\n\nIf a database module is enabled, apply its generated Prisma migrations before serving requests.\n`;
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
    ["rewrite", manifest.rewrites],
  ];
  for (const [label, items] of groups) {
    for (const item of items ?? []) {
      if (typeof item.scope !== "string" || !OUTPUT_SCOPES.includes(item.scope)) {
        throw new Error(`${manifest.id}: ${label} has invalid scope ${JSON.stringify(item.scope)}`);
      }
      validateSelector(manifest.id, item as ManifestSelector);
    }
  }
  for (const contribution of manifest.packages ?? []) {
    validateInstallPolicy(manifest.id, contribution);
  }
  for (const overlay of manifest.overlays ?? []) {
    if (typeof overlay.source !== "string" || (overlay.target !== undefined && typeof overlay.target !== "string")) {
      throw new Error(`${manifest.id}: an overlay needs a string "source" and an optional string "target"`);
    }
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
  for (const rewrite of manifest.rewrites ?? []) {
    if (
      typeof rewrite.path !== "string"
      || !rewrite.path
      || typeof rewrite.writtenBy !== "string"
      || !REWRITE_RULES.includes(rewrite.rule)
    ) {
      throw new Error(
        `${manifest.id}: a rewrite needs a string "path", a string "writtenBy" and a "rule" of ${REWRITE_RULES.join(", ")}`,
      );
    }
    if (rewrite.rule !== "owned" && /[*?[\]]|\/$/.test(rewrite.path)) {
      throw new Error(`${manifest.id}: only an "owned" rewrite may name a pattern or folder (${rewrite.path})`);
    }
  }
}

/**
 * An overlay's source folder (or single file). It is read relative to its own module, and may
 * reach a sibling folder in the templates tree (`../ui.catalog/fonts/inter-tight`)
 * so that files several modules ship, such as a font family, are stored once.
 * It never leaves the templates root.
 */
function overlaySource(templatesRoot: string, moduleId: string, overlay: OverlayDefinition): string {
  return confinedPath(templatesRoot, path.join(moduleId, overlay.source), "overlay source");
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
  if (isFullstackView(config)) return path.join(staging, scope);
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
  if ((await stat(source)).isFile()) {
    await mkdir(destination, { recursive: true });
    return copyFile(source, confinedPath(destination, path.basename(source), "overlay output"), config, staging, replace);
  }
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
  // The infrastructure parameters first: their values may hold {{projectName}}.
  // Each is computed only when the text uses it (composer/infrastructure.ts).
  if (contents.includes("{{")) {
    for (const [name, value] of Object.entries(infrastructureTokens(config))) {
      if (contents.includes(`{{${name}}}`)) contents = contents.split(`{{${name}}}`).join(value());
    }
  }
  const node = nodeSide(config);
  const requestedCapabilities = config.projectType === "pro-backend"
    ? config.pro.requestedCapabilities
    : [];
  const resolvedCapabilities = config.projectType === "pro-backend"
    ? config.pro.resolvedCapabilities
    : [];
  const tokens: Record<string, string> = {
    projectName: config.name,
    // The exact praxiflow release generated CI and the record's commands run
    // (npx praxiflow@<version> doctor | verify): the version that wrote the
    // project when the configuration records one, otherwise the running CLI.
    praxisVersion: config.praxisVersion ?? praxisVersion(),
    // Where `praxiflow client` writes a full-stack frontend's typed API client.
    apiClientDirectory: apiClientDirectory(config),
    // The Node package manager wherever the project has Node parts (a Django or
    // Gin backend beside a frontend too); pdm or go for a Django or Gin backend alone.
    packageManager: node
      ? node.packageManager
      : config.projectType === "pro-backend" && config.pro.stack === "python-django" ? "pdm" : "go",
    dependabotEcosystem: node ? dependabotEcosystem(node.packageManager) : "",
    // The server stack's display name, in text the stacks share (the frontend's API helper).
    serverStackName: serverStackName(config),
    // The backend's folder from the repository root, for files at the root that name
    // it (Dependabot, CI): "/" and "" in a backend-only project, "/backend" beside a frontend.
    backendDirectory: isFullstackView(config) ? "/backend" : "/",
    backendPath: isFullstackView(config) ? "/backend" : "",
    // render.yaml's rootDir line for a Django or Gin backend beside a frontend.
    renderRootDir: isFullstackView(config) ? "    rootDir: backend\n" : "",
    // The health operations of the backend's OpenAPI contract, as the typed client names them.
    healthLiveOperation: config.projectType === "pro-backend" ? "healthLive" : "getLiveness",
    healthReadyOperation: config.projectType === "pro-backend" ? "healthReady" : "getReadiness",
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
    ...packageManagerTokens(config),
  };
  return Object.entries(tokens).reduce(
    (result, [name, value]) => result.split(`{{${name}}}`).join(value),
    contents,
  );
}

/** Where `praxiflow client` writes a full-stack frontend's typed API client (relative to frontend/). */
export function apiClientDirectory(config: PraxisConfig): string {
  return nodeSide(config)?.frontend?.framework === "next" ? "lib/api-client" : "src/api";
}

function serverStackName(config: PraxisConfig): string {
  if (config.projectType === "pro-backend") return config.pro.stack === "python-django" ? "Django" : "Gin";
  return config.backend ? "Express" : "";
}

/**
 * The lockfile, the pinned release and the frozen install commands that CI,
 * the Docker images and the deploy files run. A full-stack image builds from
 * the workspace root and installs only the package it ships; a single-package
 * project installs at its root.
 */
function packageManagerTokens(view: PraxisConfig): Record<string, string> {
  const config = nodeSide(view);
  if (!config) return {};
  const packageManager = config.packageManager;
  // A Django or Gin backend is no workspace: only the frontend is (and its install selects it).
  const workspace = (name: "backend" | "frontend") =>
    config.projectType === "fullstack" && (name === "frontend" || view.projectType !== "pro-backend") ? name : undefined;
  const rootFiles = workspaceInstallFiles(packageManager);
  return {
    packageManagerVersion: packageManagerVersion(config),
    packageManagerSpec: packageManagerSpec(config),
    packageManagerSetup: dockerPackageManagerSetup(config),
    backendRun: backendScriptRunner(config),
    workspaceManifestsBackend: workspaceManifests(packageManager, "backend", view),
    workspaceManifestsFrontend: workspaceManifests(packageManager, "frontend", view),
    // Railway watch patterns start at the repository root (/); Render build
    // filter paths are relative to it.
    railwayWatchPatterns: ["/backend/**", ...rootFiles.map((file) => `/${file}`)]
      .map((pattern) => JSON.stringify(pattern)).join(", "),
    renderBuildFilterPaths: ["backend/**", ...rootFiles]
      .map((file) => `        - ${file}`).join("\n"),
    lockfile: lockfileName(packageManager),
    installCache: dockerInstallCache(packageManager),
    installFrozen: installFrozen(packageManager),
    installFrozenProduction: installFrozen(packageManager, { production: true }),
    installBackend: installFrozen(packageManager, { workspace: workspace("backend") }),
    installBackendProduction: installFrozen(packageManager, { production: true, workspace: workspace("backend") }),
    installFrontend: installFrozen(packageManager, { workspace: workspace("frontend") }),
    installFrontendProduction: installFrozen(packageManager, { production: true, workspace: workspace("frontend") }),
  };
}

/**
 * The COPY lines that bring workspace manifests into a full-stack image before
 * its install. npm, pnpm and Bun check every workspace the lockfile describes
 * and then install only the target, so they get both manifests. Yarn 1 has no
 * filtered install and installs every workspace whose package.json is present,
 * so it gets only the target's: the image then holds that workspace's
 * dependencies (and the root's) instead of the whole workspace's. Yarn's
 * frozen install does not compare a workspace's package.json with yarn.lock,
 * so the Yarn lines also check that every dependency of the target has a
 * lockfile entry.
 */
function workspaceManifests(packageManager: PackageManager, target: "backend" | "frontend", config: PraxisConfig): string {
  // Beside a Django or Gin backend the frontend is the workspace's only package.
  if (config.projectType === "pro-backend") {
    return [
      "# The frontend is the workspace's only package: the backend is not a Node package.",
      `COPY ${target}/package.json ./${target}/`,
      ...(packageManager === "yarn" ? [yarnWorkspaceLockCheck(target)] : []),
    ].join("\n");
  }
  if (packageManager === "yarn") {
    return [
      "# Yarn 1 has no filtered install: it installs every workspace whose",
      `# package.json is present. Only the ${target}'s is copied, so the image holds`,
      `# the ${target}'s dependencies alone; the install still reads the committed lockfile.`,
      `COPY ${target}/package.json ./${target}/`,
      yarnWorkspaceLockCheck(target),
    ].join("\n");
  }
  return [
    "# Every workspace's package.json: the lockfile describes all of them, and",
    `# the install below picks the ${target}'s dependencies.`,
    "COPY backend/package.json ./backend/",
    "COPY frontend/package.json ./frontend/",
  ].join("\n");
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
  /** In a project that exists: told of a package it has already, in the same major version, which stays as it is. */
  kept?: (text: string) => void,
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
    const workspaceMember = isFullstackView(config) && scope !== "root";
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
        for (const [key, raw] of Object.entries(contribution[field] ?? {})) {
          // Scripts may name the package manager or the Praxis version
          // ({{packageManager}} run lint), as the template files do.
          const value = field === "scripts" ? replaceTokens(raw, config) : raw;
          const id = `${field}.${key}`;
          const owner = owners.get(id);
          if (owner !== undefined && owner !== module && records[field][key] !== value) {
            if (kept && field !== "scripts" && sameMajor(records[field][key], value)) {
              kept(`${relative} has ${key} ${records[field][key]} already, so it was kept (${module} is written for ${value}).`);
              continue;
            }
            throw new Error(
              `package conflict in "${relative}": ${id} is "${records[field][key]}" from ${owner} and "${value}" from ${module}`,
            );
          }
          records[field][key] = value;
          if (owner === undefined) owners.set(id, module);
        }
      }
    }

    for (const { contribution } of items) {
      for (const [name, prefix] of Object.entries(contribution.scriptPrefixes ?? {})) {
        const script = records.scripts[name];
        if (script !== undefined && !script.includes(prefix)) records.scripts[name] = `${prefix} && ${script}`;
      }
    }

    for (const field of PACKAGE_FIELDS) packageJson[field] = records[field];
    removeEmptyRecords(packageJson);
    await writeFile(packagePath, `${JSON.stringify(packageJson, null, 2)}\n`);
  }
}

const sameMajor = (left: string, right: string): boolean => {
  const major = (range: string) => /^[\^~=v\s]*(\d+)(?:\.|$)/.exec(range)?.[1];
  return major(left) !== undefined && major(left) !== "0" && major(left) === major(right);
};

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
  const node = nodeSide(config);
  if (!node) return;
  const selected = owned.filter(({ contribution }) =>
    contributionMatches(contribution, config)
    && outputDirectory(staging, contribution.scope, config) !== undefined);
  const policy: InstallPolicy = mergeInstallPolicy(selected);
  await writeInstallPolicy(staging, node, policy);
  await writePackageManagerPin(staging, node);
  const readme = path.join(staging, "README.md");
  if (await exists(readme)) {
    const contents = await readFile(readme, "utf8");
    await writeFile(
      readme,
      `${contents.replace(/\n*$/, "")}\n\n${dependencyNotes(node, policy)}`,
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
  // Grouped by the folder each scope writes to: in a project without a
  // frontend the root and backend scopes are the same folder, one .env.example.
  const directories = new Map<string, EnvironmentContribution[]>();
  for (const item of contributions) {
    const directory = outputDirectory(staging, item.scope, config);
    if (directory === undefined) continue;
    directories.set(directory, [...(directories.get(directory) ?? []), item]);
  }
  for (const [directory, items] of directories) {
    // Keyed by variable name: repeats of the same line collapse, while two
    // different defaults for one variable are a conflict.
    const entries = new Map<string, string>();
    for (const item of items) {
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

/** The composer's selector rule; composer/manifest.ts holds it, shared with the agent files. */
function selectorMatches(
  selector: ManifestSelector & { scope?: OutputScope },
  config: PraxisConfig,
): boolean {
  return matchesSelector(selector, selectionContext(config));
}

function removeEmptyRecords(packageJson: Record<string, unknown>): void {
  for (const key of PACKAGE_FIELDS) {
    const value = packageJson[key];
    if (value && typeof value === "object" && Object.keys(value).length === 0) {
      delete packageJson[key];
    }
  }
}

async function loadManifests(root: string, moduleIds: string[]): Promise<TemplateManifest[]> {
  return Promise.all(moduleIds.map((id) => loadManifest(root, id)));
}

/** A framework rewrite from a module manifest, resolved against a project's layout. */
export interface ResolvedRewrite {
  module: string;
  /** Project-relative path, or gitignore-style pattern for "owned" rewrites. */
  path: string;
  rule: RewriteRule;
  writtenBy: string;
}

/**
 * The files the frameworks of the selected modules rewrite by themselves, as
 * their manifests declare them (`rewrites`), with the same selector and scope
 * rules the composer applies to overlays.
 */
export async function resolveRewrites(
  config: PraxisConfig,
  moduleIds: string[],
  templatesRoot: string,
): Promise<ResolvedRewrite[]> {
  const rewrites: ResolvedRewrite[] = [];
  for (const manifest of await loadManifests(templatesRoot, moduleIds)) {
    for (const rewrite of manifest.rewrites ?? []) {
      if (!selectorMatches(rewrite, config)) continue;
      const prefix = scopePrefix(rewrite.scope, config);
      if (prefix === undefined) continue;
      let file = rewrite.path;
      if (prefix) {
        // An unanchored pattern (`*.tsbuildinfo`, `.astro/`) stays unanchored below the scope folder.
        const pattern = /[*?[]/.test(file) || file.endsWith("/");
        const anchored = !pattern || file.replace(/\/$/, "").includes("/");
        file = `${prefix}/${anchored ? file.replace(/^\//, "") : `**/${file}`}`;
      }
      rewrites.push({ module: manifest.id, path: file, rule: rewrite.rule, writtenBy: rewrite.writtenBy });
    }
  }
  return rewrites;
}

/*
 * Applying modules to an existing project.
 *
 * `praxiflow add` and `praxiflow doctor` need to know, without composing, what
 * each selected module contributes: which files its overlays write, which
 * patches it applies at which anchors, and which package and environment
 * entries it adds. planProject answers that with the same selector, scope,
 * token and confinement rules composeProject uses. applyContributions then
 * applies part of a plan to a folder that already holds a project, with the
 * composer's own conflict and anchor checks.
 */

interface PlannedBase {
  /** Stable identity: module, contribution kind and index in its manifest. */
  key: string;
  module: string;
  /** Project-relative path with forward slashes. */
  path: string;
}

export interface PlannedFile extends PlannedBase {
  kind: "file";
  contents: Buffer;
  executable: boolean;
  replace: boolean;
}

export interface PlannedPatch extends PlannedBase {
  kind: "patch";
  definition: PatchDefinition;
  /** The patch's text to find, and its replacement, with tokens resolved. */
  find: string;
  replacement: string;
}

export interface PlannedPackage extends PlannedBase {
  kind: "package";
  contribution: PackageContribution;
}

export interface PlannedEnvironment extends PlannedBase {
  kind: "env";
  contribution: EnvironmentContribution;
  /** KEY=value lines with tokens resolved. */
  lines: string[];
}

export type PlannedContribution =
  | PlannedFile
  | PlannedPatch
  | PlannedPackage
  | PlannedEnvironment;

/** A patch whose usual place the project has written in its own words. */
export interface OpenPatch {
  module: string;
  /** The capability it is for, when one module holds the patches of several. */
  capability?: string;
  path: string;
  /** What Praxis writes there, and what the module makes of it. */
  find: string;
  replacement: string;
}

/** How contributions meet the files of a project that exists. */
export interface ExistingFiles {
  /** Text for a file, with the project's own names in it. */
  fit?: (file: string, text: string) => string;
  /** The file with a patch put where it can only belong, or undefined. */
  place?: (file: string, contents: string, find: string, replacement: string) => string | undefined;
  /** Told what the project had already and keeps. Without it, two values are a conflict. */
  note?: (text: string) => void;
}

export interface ProjectPlan {
  modules: string[];
  /** Composition order: per module, overlay files then patches; then packages and env. */
  contributions: PlannedContribution[];
}

export async function planProject(
  config: PraxisConfig,
  moduleIds: string[],
  options: { templatesRoot: string },
): Promise<ProjectPlan> {
  const manifests = await loadManifests(options.templatesRoot, moduleIds);
  const ordered: PlannedContribution[] = [];
  const trailing: PlannedContribution[] = [];
  for (const manifest of manifests) {
    for (const [index, overlay] of (manifest.overlays ?? []).entries()) {
      if (!selectorMatches(overlay, config)) continue;
      const scope = scopePrefix(overlay.scope, config);
      if (scope === undefined) continue;
      const prefix = overlay.target === undefined
        ? scope
        : projectPath(scope, overlay.target, "overlay output");
      const source = overlaySource(options.templatesRoot, manifest.id, overlay);
      for (const file of await listOverlayFiles(source, prefix, config)) {
        ordered.push({
          kind: "file",
          key: `${manifest.id}#overlay${index}:${file.path}`,
          module: manifest.id,
          path: file.path,
          contents: file.contents,
          executable: file.executable,
          replace: overlay.replace === true,
        });
      }
    }
    for (const [index, patch] of (manifest.patches ?? []).entries()) {
      if (!selectorMatches(patch, config)) continue;
      const prefix = scopePrefix(patch.scope, config);
      if (prefix === undefined) continue;
      ordered.push({
        kind: "patch",
        key: `${manifest.id}#patch${index}`,
        module: manifest.id,
        path: projectPath(prefix, patch.file, "patch target"),
        definition: patch,
        find: toLf(replaceTokens(patch.find, config)),
        replacement: toLf(replaceTokens(patch.replace, config)),
      });
    }
    for (const [index, contribution] of (manifest.packages ?? []).entries()) {
      if (!contributionMatches(contribution, config)) continue;
      const prefix = scopePrefix(contribution.scope, config);
      if (prefix === undefined) continue;
      trailing.push({
        kind: "package",
        key: `${manifest.id}#package${index}`,
        module: manifest.id,
        path: projectPath(prefix, "package.json", "package.json"),
        contribution,
      });
    }
    for (const [index, contribution] of (manifest.env ?? []).entries()) {
      if (!contributionMatches(contribution, config)) continue;
      const prefix = scopePrefix(contribution.scope, config);
      if (prefix === undefined) continue;
      trailing.push({
        kind: "env",
        key: `${manifest.id}#env${index}`,
        module: manifest.id,
        path: projectPath(prefix, ".env.example", ".env.example"),
        contribution,
        lines: contribution.keys.map((key) =>
          replaceTokens(key.includes("=") ? key : `${key}=`, config)),
      });
    }
  }
  return { modules: [...moduleIds], contributions: [...ordered, ...trailing] };
}

/**
 * Applies planned contributions to a folder that already holds a project, in
 * the order given. The composer's rules hold: an overlay file that would
 * overwrite different content is a conflict (an existing file is never
 * overwritten, even by an overlay marked replace), a patch anchor must occur
 * exactly once, two values for one dependency or script are a conflict, and
 * two values for one environment variable are a conflict. Environment entries
 * are merged into the existing .env.example instead of rewriting it.
 *
 * One exception: a patch to a Markdown file whose target text is gone (a
 * README the team rewrote) is documentation, not wiring, so it is skipped and
 * returned instead of failing the whole change.
 *
 * A patch to a line Praxis wrote (not an anchor) that the project now says in
 * its own words goes to `place`, and what that cannot put anywhere is returned
 * as open, for a person: the file is left as it is there. A missing or doubled
 * @praxis: anchor still stops the change, because putting the line back is all
 * it takes.
 */
export async function applyContributions(
  root: string,
  config: PraxisConfig,
  contributions: PlannedContribution[],
  existing: ExistingFiles = {},
): Promise<{ skippedDocumentation: PlannedPatch[]; open: OpenPatch[] }> {
  const skippedDocumentation: PlannedPatch[] = [];
  const open: OpenPatch[] = [];
  for (const item of contributions) {
    if (item.kind === "file") {
      const destination = confinedPath(root, item.path, "overlay output");
      let present: Buffer | undefined;
      try {
        present = await readFile(destination);
      } catch (error) {
        if (!isNodeError(error) || error.code !== "ENOENT") throw error;
      }
      if (present && !present.equals(item.contents)) {
        throw new Error(
          `file conflict at "${item.path}" (module ${item.module}): the project already has a different file there`,
        );
      }
      await mkdir(path.dirname(destination), { recursive: true });
      if (!present) await writeFile(destination, item.contents);
      await chmod(destination, item.executable ? 0o755 : 0o644);
    } else if (item.kind === "patch") {
      const output = outputDirectory(root, item.definition.scope, config);
      if (output === undefined) continue;
      try {
        await applyPatch(root, output, item.definition, config, item.module, { existingProject: true, fit: (text) => existing.fit?.(item.path, text) ?? text });
      } catch (error) {
        if (!(error instanceof PatchTargetError)) throw error;
        if (/\.md$/i.test(item.path) && error.message.startsWith("patch target not found")) {
          skippedDocumentation.push(item);
          continue;
        }
        const text = (raw: string) => existing.fit?.(item.path, toLf(replaceTokens(raw, config))) ?? toLf(replaceTokens(raw, config));
        const [find, replacement] = [text(item.definition.find), text(item.definition.replace)];
        // A later module may build on text an earlier one could not place: one step holds both.
        const earlier = open.find((other) => other.path === item.path && other.replacement.includes(find));
        if (earlier) {
          earlier.replacement = earlier.replacement.replace(find, () => replacement);
          continue;
        }
        if (find.includes("@praxis:")) {
          throw new Error(`${error.message}. The project needs the line "${/^.*@praxis:.*$/m.exec(find)![0].trim()}" there exactly once`);
        }
        if (find.trim() === "") throw error;
        const file = confinedPath(root, item.path, "patch target");
        const contents = toLf(await readFile(file, "utf8"));
        const placed = existing.place?.(item.path, contents, find, replacement);
        if (placed !== undefined) await writeFile(file, placed);
        else open.push({ module: item.module, capability: item.definition.capability, path: item.path, find, replacement });
      }
    }
  }
  await applyPackages(
    root,
    config,
    contributions.flatMap((item) =>
      item.kind === "package" ? [{ module: item.module, contribution: item.contribution }] : []),
    existing.note ?? (() => undefined),
  );
  await mergeEnvironment(
    root,
    contributions.filter((item): item is PlannedEnvironment => item.kind === "env"),
    existing.note,
  );
  return { skippedDocumentation, open };
}

async function mergeEnvironment(root: string, items: PlannedEnvironment[], note?: (text: string) => void): Promise<void> {
  const byFile = new Map<string, PlannedEnvironment[]>();
  for (const item of items) byFile.set(item.path, [...(byFile.get(item.path) ?? []), item]);
  for (const [relative, group] of byFile) {
    const file = confinedPath(root, relative, ".env.example");
    let existing = "";
    try {
      existing = await readFile(file, "utf8");
    } catch (error) {
      if (!isNodeError(error) || error.code !== "ENOENT") throw error;
    }
    const lines = toLf(existing).replace(/\n+$/, "").split("\n").filter((line) => line.length > 0);
    const entries = new Map<string, string>();
    for (const line of lines) {
      const match = /^\s*(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(line);
      if (match) entries.set(match[1], line.trim());
    }
    const additions: string[] = [];
    for (const item of group) {
      for (const line of item.lines) {
        const name = line.slice(0, line.indexOf("="));
        const current = entries.get(name);
        if (current !== undefined) {
          // A comment after the value (KEY="" # required: ...) is documentation, not a different value.
          if (environmentValue(current) !== environmentValue(line)) {
            if (note) {
              note(`${relative} has ${name} already, so its value was kept.`);
              continue;
            }
            throw new Error(
              `environment conflict in "${relative}": "${current}" and "${line}" (module ${item.module})`,
            );
          }
          continue;
        }
        entries.set(name, line);
        additions.push(line);
      }
    }
    if (additions.length === 0) continue;
    // The composer writes .env.example sorted. Keep it sorted while it still
    // is; otherwise leave the existing order alone and append.
    const sortedSoFar = lines.every((line, index) =>
      /^[A-Za-z_][A-Za-z0-9_]*=/.test(line) && (index === 0 || lines[index - 1] <= line));
    const merged = sortedSoFar ? [...lines, ...additions].sort() : [...lines, ...additions];
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, `${merged.join("\n")}\n`);
  }
}

/** The value of a KEY=value line: unquoted, without a trailing ` # comment`. */
function environmentValue(line: string): string {
  const raw = line.slice(line.indexOf("=") + 1).trim();
  const quoted = /^(["'])(.*?)\1(?:\s+#.*)?$/.exec(raw);
  if (quoted) return quoted[2];
  return raw.startsWith("#") ? "" : raw.replace(/\s+#.*$/, "");
}

/** Project-relative prefix ("", "frontend" or "backend") for a scope; undefined when the layout lacks it. */
/** A stand-in project root for computing project-relative paths. */
const VIRTUAL_ROOT = path.resolve("/praxis-project");

export function scopePrefix(scope: OutputScope, config: PraxisConfig): string | undefined {
  const root = VIRTUAL_ROOT;
  const directory = outputDirectory(root, scope, config);
  return directory === undefined ? undefined : toPosix(path.relative(root, directory));
}

function projectPath(prefix: string, file: string, label: string): string {
  const root = VIRTUAL_ROOT;
  return toPosix(path.relative(root, confinedPath(path.join(root, prefix), file, label)));
}

function toPosix(value: string): string {
  return value.split(path.sep).join("/");
}

async function listOverlayFiles(
  source: string,
  prefix: string,
  config: PraxisConfig,
): Promise<Array<{ path: string; contents: Buffer; executable: boolean }>> {
  const files: Array<{ path: string; contents: Buffer; executable: boolean }> = [];
  const add = async (sourcePath: string, target: string): Promise<void> => {
    const raw = await readFile(sourcePath);
    files.push({
      path: target,
      contents: isBinaryContent(raw)
        ? raw
        : Buffer.from(replaceTokens(raw.toString("utf8"), config), "utf8"),
      executable: ((await stat(sourcePath)).mode & 0o111) !== 0,
    });
  };
  if ((await stat(source)).isFile()) {
    const name = path.basename(source);
    await add(source, prefix ? `${prefix}/${name}` : name);
    return files;
  }
  const walk = async (directory: string, relative: string): Promise<void> => {
    const entries = await readdir(directory, { withFileTypes: true });
    for (const entry of entries) {
      const name = DOTFILE_RENAMES[entry.name] ?? replaceTokens(entry.name, config);
      if (name.length === 0 || name === "." || name === ".." || /[\\/]/.test(name)) {
        throw new Error(`overlay entry "${entry.name}" resolves to an invalid name "${name}"`);
      }
      const sourcePath = path.join(directory, entry.name);
      const target = relative ? `${relative}/${name}` : name;
      if (entry.isDirectory()) {
        await walk(sourcePath, target);
        continue;
      }
      if (entry.isFile()) await add(sourcePath, target);
    }
  };
  await walk(source, prefix);
  return files;
}
