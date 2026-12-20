#!/usr/bin/env node

// Generates the starter and every UI template for one React target and, with
// --install --build, builds each of them.
//
// Dependencies are installed once, in the workspace root that holds every
// generated project, and each project finds them by normal upward module
// resolution. Projects never get a node_modules link: Turbopack refuses a
// symlinked node_modules whose target is outside the project's workspace root,
// which broke every Next build after the first whenever TMPDIR was outside
// this repository.

import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { lstat, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const TARGETS = [
  { id: "next-js", framework: "next", language: "javascript", entry: "app/page.jsx" },
  { id: "next-ts", framework: "next", language: "typescript", entry: "app/page.tsx" },
  { id: "vite-js", framework: "vite", language: "javascript", entry: "src/App.jsx" },
  { id: "vite-ts", framework: "vite", language: "typescript", entry: "src/App.tsx" },
];

const DEPENDENCY_FIELDS = ["dependencies", "devDependencies"];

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

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const target = resolveTarget(options);
  const repository = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
  const require = createRequire(import.meta.url);
  require("ts-node/register");
  const { generateProject } = require(path.join(repository, "src/generator/generate.ts"));
  const { validateConfig } = require(path.join(repository, "src/config/schema.ts"));
  const catalog = JSON.parse(
    await readFile(path.join(repository, "templates/ui.catalog/catalog.json"), "utf8"),
  );
  const styles = [undefined, ...catalog.map(({ id }) => id)];
  const root = await mkdtemp(path.join(os.tmpdir(), `praxis-ui-${target.id}-`));
  let complete = false;
  try {
    const outputs = [];
    for (const style of styles) {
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
      const output = await generateProject(config, {
        cwd: root,
        templatesRoot: path.join(repository, "templates"),
      });
      await readFile(path.join(output, target.entry));
      outputs.push({ name, output });
    }

    if (options.install) await installWorkspace(root, outputs, `praxis-ui-${target.id}`);

    for (const [index, { name, output }] of outputs.entries()) {
      if (options.build) {
        await assertHoisted(output);
        await command("npm", ["run", "build"], output);
      }
      process.stdout.write(`[${index + 1}/${styles.length}] ${name}${options.build ? " built" : " generated"}\n`);
      if (!options.keep) await rm(output, { recursive: true, force: true });
    }
    complete = true;
    process.stdout.write(`Verified ${styles.length} ${target.id} outputs.\n`);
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
    if (["--shard", "--target"].includes(argument)) {
      const value = args[++index];
      if (!value) usage(`${argument} requires a value`);
      options[argument.slice(2)] = value;
      continue;
    }
    usage(`unknown argument "${argument}"`);
  }
  if (options.build && !options.install) usage("--build requires --install");
  return options;
}

function resolveTarget(options) {
  if (options.shard && options.target) usage("choose either --shard or --target");
  if (options.target) {
    const target = TARGETS.find(({ id }) => id === options.target);
    if (!target) usage(`unknown target "${options.target}"`);
    return target;
  }
  const match = options.shard?.match(/^(\d+)\/(\d+)$/);
  if (!match || Number(match[2]) !== TARGETS.length) {
    usage(`--shard must use N/${TARGETS.length} syntax`);
  }
  const index = Number(match[1]);
  if (index < 1 || index > TARGETS.length) usage(`shard index must be between 1 and ${TARGETS.length}`);
  return TARGETS[index - 1];
}

function usage(message) {
  process.stderr.write(`${message}\nUsage: node scripts/ui/matrix.mjs (--shard N/4 | --target ID) [--install --build] [--keep]\n`);
  process.exit(2);
}

function command(executable, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { cwd, stdio: "inherit", shell: process.platform === "win32" });
    child.once("error", reject);
    child.once("close", (code) => code === 0
      ? resolve()
      : reject(new Error(`${executable} ${args.join(" ")} exited with ${code}`)));
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : error);
    process.exitCode = 1;
  });
}
