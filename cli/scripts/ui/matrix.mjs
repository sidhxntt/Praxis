#!/usr/bin/env node

// Generates the starter and every UI template for one target and, with
// --install --build, builds each of them. --hero <id> narrows the run to one
// template (no starter); --target all runs every target it ships for.
//
//   node scripts/ui/matrix.mjs --target vite-ts --install --build
//   node scripts/ui/matrix.mjs --hero omni --target all --install --build
//
// A template is generated only for the frameworks its manifest declares (see
// uiStyleFrameworks in src/ui/catalog.ts). Builds take its media from
// web/public/templates-media/ (PRAXIS_MEDIA_BASE), never from the network.
//
// Dependencies are installed once, in the workspace root that holds every
// generated project, and each project finds them by normal upward module
// resolution. Projects never get a node_modules link: Turbopack refuses a
// symlinked node_modules whose target is outside the project's workspace root,
// which broke every Next build after the first whenever TMPDIR was outside
// this repository.

import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import { lstat, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { mediaRoot } from "./media.mjs";

/**
 * Every frontend target. `entry` is the page a template replaces; `dist` is the
 * static build output (Next.js is served by `next start` instead).
 */
export const TARGETS = [
  { id: "next-js", framework: "next", language: "javascript", entry: "app/page.jsx" },
  { id: "next-ts", framework: "next", language: "typescript", entry: "app/page.tsx" },
  { id: "vite-js", framework: "vite", language: "javascript", entry: "src/App.jsx", dist: "dist" },
  { id: "vite-ts", framework: "vite", language: "typescript", entry: "src/App.tsx", dist: "dist" },
  { id: "vue-js", framework: "vue", language: "javascript", entry: "src/App.vue", dist: "dist" },
  { id: "vue-ts", framework: "vue", language: "typescript", entry: "src/App.vue", dist: "dist" },
  { id: "astro-js", framework: "astro", language: "javascript", entry: "src/pages/index.astro", dist: "dist" },
  { id: "astro-ts", framework: "astro", language: "typescript", entry: "src/pages/index.astro", dist: "dist" },
  { id: "angular-ts", framework: "angular", language: "typescript", entry: "src/app/app.ts", dist: "dist/app/browser" },
];

const DEPENDENCY_FIELDS = ["dependencies", "devDependencies"];
const cliRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

/**
 * Merges the dependencies of every generated project into one package.json for
 * the workspace root. Two projects asking for different versions of the same
 * package cannot share one install, so that is an error rather than a guess.
 */
export function hoistedManifest(manifests, name = "praxis-ui-matrix") {
  const merged = { dependencies: {}, devDependencies: {} };
  const owners = new Map();
  for (const { project, manifest } of manifests) {
    for (const field of DEPENDENCY_FIELDS) {
      for (const [dependency, version] of Object.entries(manifest[field] ?? {})) {
        const seen = owners.get(dependency);
        if (seen && seen.version !== version) {
          throw new Error(
            `${dependency} is ${seen.version} in ${seen.project} but ${version} in ${project}; `
            + "projects that share one install must agree on versions",
          );
        }
        owners.set(dependency, { project, version });
        if (field === "devDependencies" && dependency in merged.dependencies) continue;
        // A package that is a runtime dependency of any project stays one.
        if (field === "dependencies") delete merged.devDependencies[dependency];
        merged[field][dependency] = version;
      }
    }
  }
  return { name, private: true, ...merged };
}

/** Fails when a project has its own node_modules entry of any kind. */
export async function assertHoisted(project) {
  let entry;
  try {
    entry = await lstat(path.join(project, "node_modules"));
  } catch (error) {
    if (error?.code === "ENOENT") return;
    throw error;
  }
  throw new Error(
    `${project} has its own node_modules (${entry.isSymbolicLink() ? "symlink" : "directory"}); `
    + "dependencies must come from the workspace root",
  );
}

/**
 * Writes the hoisted package.json into the workspace root and installs it
 * there. The lockfile npm writes also marks the root as Turbopack's workspace
 * root, so every project below it may resolve packages from root/node_modules.
 */
export async function installWorkspace(root, outputs, name, run = command) {
  const manifests = await Promise.all(outputs.map(async ({ name: project, output }) => ({
    project,
    manifest: JSON.parse(await readFile(path.join(output, "package.json"), "utf8")),
  })));
  await writeFile(
    path.join(root, "package.json"),
    `${JSON.stringify(hoistedManifest(manifests, name), null, 2)}\n`,
  );
  await run("npm", ["install", "--no-audit", "--no-fund"], root);
}

let loaded;
/** The CLI's generator, validator and template catalog, loaded from source through ts-node. */
export function cliSource() {
  if (loaded) return loaded;
  const require = createRequire(import.meta.url);
  require("ts-node/register/transpile-only");
  loaded = {
    ...require(path.join(cliRoot, "src/generator/generate.ts")),
    ...require(path.join(cliRoot, "src/config/schema.ts")),
    ...require(path.join(cliRoot, "src/ui/catalog.ts")),
  };
  return loaded;
}

/** The targets one template ships for, from its manifest. */
export function heroTargets(style) {
  const frameworks = cliSource().uiStyleFrameworks(style);
  return TARGETS.filter((target) => frameworks.includes(target.framework));
}

/** Generates one project (a template, or the starter when style is undefined) for a target into root. */
export async function generateOutput(target, style, root, templatesRoot = path.join(cliRoot, "templates")) {
  const { generateProject, validateConfig } = cliSource();
  const name = style ? `${target.id}-${style}` : `${target.id}-starter`;
  const config = validateConfig({
    schemaVersion: 1,
    name,
    projectType: "frontend",
    language: target.language,
    frontend: {
      framework: target.framework,
      styling: "tailwind-shadcn",
      ui: style ? { mode: "template", style } : { mode: "starter" },
    },
    deployment: [],
    packageManager: "npm",
    installDependencies: false,
    initializeGit: false,
  });
  const output = await generateProject(config, { cwd: root, templatesRoot });
  await readFile(path.join(output, target.entry));
  return { name, output };
}

/**
 * What a target's build depends on: every file the project is generated with
 * and its media, as one hash. A kept workspace is reused only while it is the
 * same, so a changed core, wrapper, kit or film is never judged by an old build.
 */
export async function buildKey(target, style, templatesRoot = path.join(cliRoot, "templates")) {
  const root = await mkdtemp(path.join(os.tmpdir(), "praxis-ui-key-"));
  try {
    const { output } = await generateOutput(target, style, root, templatesRoot);
    const hash = createHash("sha256"); // media.lock.json, one of the files, has the media's own hashes
    const files = (await readdir(output, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile())
      .map((entry) => path.relative(output, path.join(entry.parentPath, entry.name))).sort();
    for (const file of files) hash.update(`\0${file}\0`).update(await readFile(path.join(output, file)));
    return hash.digest("hex");
  } finally {
    await rm(root, { recursive: true, force: true });
  }
}

/**
 * Generates, installs (once, hoisted) and optionally builds the given styles
 * for one target in root/<target>/. Returns the generated projects.
 */
export async function buildTarget(target, styles, root, { install = true, build = true, log = () => {} } = {}) {
  const dir = path.join(root, target.id);
  await mkdir(dir, { recursive: true });
  const outputs = [];
  for (const style of styles) outputs.push(await generateOutput(target, style, dir));
  if (install) await installWorkspace(dir, outputs, `praxis-ui-${target.id}`);
  for (const [index, { name, output }] of outputs.entries()) {
    if (build) {
      await assertHoisted(output);
      await command("npm", ["run", "build"], output);
    }
    log(`[${index + 1}/${styles.length}] ${name}${build ? " built" : " generated"}`);
  }
  return outputs;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const { UI_STYLE_IDS, supportsUiTemplate } = cliSource();
  if (options.hero && !UI_STYLE_IDS.includes(options.hero)) usage(`unknown template "${options.hero}"`);
  const targets = resolveTargets(options);
  const root = await mkdtemp(path.join(os.tmpdir(), `praxis-ui-${options.hero ?? targets[0].id}-`));
  let complete = false;
  try {
    let verified = 0;
    for (const target of targets) {
      const heroes = (options.hero ? [options.hero] : UI_STYLE_IDS)
        .filter((style) => supportsUiTemplate(style, target.framework));
      if (options.hero && heroes.length === 0) {
        if (options.target !== "all") usage(`${options.hero} does not ship for ${target.framework}`);
        continue;
      }
      const styles = options.hero ? heroes : [undefined, ...heroes];
      const outputs = await buildTarget(target, styles, root, {
        install: options.install,
        build: options.build,
        log: (line) => process.stdout.write(`${target.id} ${line}\n`),
      });
      if (!options.keep) for (const { output } of outputs) await rm(output, { recursive: true, force: true });
      verified += outputs.length;
    }
    complete = true;
    process.stdout.write(`Verified ${verified} outputs on ${targets.map(({ id }) => id).join(", ")}.\n`);
  } finally {
    if (complete && !options.keep) await rm(root, { recursive: true, force: true });
    else if (!complete || options.keep) process.stderr.write(`Matrix workspace: ${root}\n`);
  }
}

function parseArgs(args) {
  const options = { install: false, build: false, keep: false };
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (["--install", "--build", "--keep"].includes(argument)) {
      options[argument.slice(2)] = true;
      continue;
    }
    if (["--shard", "--target", "--hero"].includes(argument)) {
      const value = args[++index];
      if (!value) usage(`${argument} requires a value`);
      options[argument.slice(2)] = value;
      continue;
    }
    usage(`unknown argument "${argument}"`);
  }
  if (options.build && !options.install) usage("--build requires --install");
  if (options.target === "all" && !options.hero) usage("--target all requires --hero");
  return options;
}

function resolveTargets(options) {
  if (options.shard && options.target) usage("choose either --shard or --target");
  if (options.target === "all") return heroTargets(options.hero);
  if (options.target) {
    const target = TARGETS.find(({ id }) => id === options.target);
    if (!target) usage(`unknown target "${options.target}"`);
    return [target];
  }
  const match = options.shard?.match(/^(\d+)\/(\d+)$/);
  if (!match || Number(match[2]) !== TARGETS.length) {
    usage(`--shard must use N/${TARGETS.length} syntax`);
  }
  const index = Number(match[1]);
  if (index < 1 || index > TARGETS.length) usage(`shard index must be between 1 and ${TARGETS.length}`);
  return [TARGETS[index - 1]];
}

function usage(message) {
  process.stderr.write(`${message}\nUsage: node scripts/ui/matrix.mjs (--shard N/${TARGETS.length} | --target ID | --hero ID --target all) [--hero ID] [--install --build] [--keep]\n`);
  process.exit(2);
}

export function command(executable, args, cwd) {
  // Under vitest NODE_ENV is "test", and Vite would then bundle React's development
  // build, whose StrictMode mounts twice and cancels the first film request.
  const { NODE_ENV: _ours, ...env } = process.env;
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd,
      stdio: "inherit",
      shell: process.platform === "win32",
      env: { PRAXIS_MEDIA_BASE: mediaRoot, ...env },
    });
    child.once("error", reject);
    child.once("close", (code) => code === 0
      ? resolve()
      : reject(new Error(`${executable} ${args.join(" ")} exited with ${code} in ${cwd}`)));
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
