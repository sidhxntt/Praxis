// Overlays: how a baseline or a solution is written into a run's repository.
//
// An overlay is a folder with:
//   files/**      copied into the repository, keeping its paths
//   apply.mjs     optional; `export default async function apply(context)` for
//                 the edits a file copy cannot make (mounting a router at an
//                 anchor, adding a script, seeding a bug)
//
// The same mechanism carries the baseline state a day-two task starts from, the
// reference solution and the broken solution. A broken solution is applied on
// top of its reference, so it only has to hold what it gets wrong.

import { existsSync, mkdirSync, readFileSync, readdirSync, copyFileSync, writeFileSync, statSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { pathToFileURL } from "node:url";
import { BASELINES_ROOT, SHARED_ROOT } from "./paths.mjs";

/** Copies files/** of an overlay into the repository; returns the written paths. */
function copyFiles(from, repo) {
  const root = join(from, "files");
  if (!existsSync(root)) return [];
  const written = [];
  const walk = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const source = join(directory, entry.name);
      if (entry.isDirectory()) {
        walk(source);
        continue;
      }
      const target = join(repo, relative(root, source));
      mkdirSync(dirname(target), { recursive: true });
      copyFileSync(source, target);
      written.push(relative(root, source).split(sep).join("/"));
    }
  };
  walk(root);
  return written;
}

/** The helpers an apply.mjs receives. Each one fails loudly rather than guessing. */
export function helpers(repo) {
  const read = (file) => readFileSync(join(repo, file), "utf8");
  const write = (file, text) => {
    mkdirSync(dirname(join(repo, file)), { recursive: true });
    writeFileSync(join(repo, file), text);
  };
  return {
    repo,
    read,
    write,
    exists: (file) => existsSync(join(repo, file)),
    /** Inserts text on the line before an anchor comment, keeping the anchor. */
    insertBefore(file, anchor, text) {
      const current = read(file);
      if (!current.includes(anchor)) throw new Error(`${file} has no anchor ${anchor}`);
      if (current.includes(text.trim())) return false;
      write(file, current.replace(anchor, `${text.trim()}\n  ${anchor}`));
      return true;
    },
    /** Replaces the first occurrence of `from`; throws when it is not there. */
    replace(file, from, to) {
      const current = read(file);
      if (!current.includes(from)) throw new Error(`${file} does not contain ${JSON.stringify(from.slice(0, 60))}`);
      write(file, current.replace(from, to));
      return true;
    },
    /** Appends to a file, creating it when it does not exist. */
    append(file, text) {
      const current = existsSync(join(repo, file)) ? read(file) : "";
      write(file, `${current}${current.endsWith("\n") || current === "" ? "" : "\n"}${text}`);
    },
    /** Adds or replaces a script in package.json. */
    script(name, command) {
      const manifest = JSON.parse(read("package.json"));
      manifest.scripts = { ...manifest.scripts, [name]: command };
      write("package.json", `${JSON.stringify(manifest, null, 2)}\n`);
    },
    /** Copies a shared kit (eval/tasks/_shared/<name>) into the repository. */
    kit(name, into = ".") {
      const root = join(SHARED_ROOT, name);
      if (!existsSync(root)) throw new Error(`no shared kit ${name}`);
      const walk = (directory) => {
        for (const entry of readdirSync(directory, { withFileTypes: true })) {
          const source = join(directory, entry.name);
          if (entry.isDirectory()) {
            walk(source);
            continue;
          }
          const target = join(repo, into, relative(root, source));
          mkdirSync(dirname(target), { recursive: true });
          copyFileSync(source, target);
        }
      };
      walk(root);
    },
    /**
     * Mounts a feature module in a Praxis Express project at its anchors,
     * exactly as `praxiflow add resource` does: the module's public entry
     * exports `create<Name>Router(deps)` and its routes carry the full base
     * path, so the router mounts it without a path of its own.
     */
    mountPraxisModule(name, factory) {
      const file = "src/http/router.ts";
      const current = read(file);
      const importLine = `import { ${factory} } from "../modules/${name}/index.js";`;
      const mountLine = `router.use(${factory}(deps));`;
      // The file's own doc comment shows this import and mount as an example,
      // so both checks look for a real line, not a mention.
      const lines = current.split("\n");
      if (lines.some((line) => line.trim() === mountLine)) return false;
      const withImport = lines.some((line) => line.trim() === importLine)
        ? current
        : current.replace("// @praxis:imports", `${importLine}\n// @praxis:imports`);
      write(file, withImport.replace("// @praxis:routes", `${mountLine}\n  // @praxis:routes`));
      return true;
    },
  };
}

/**
 * Applies one overlay folder to a repository.
 * @param {string} from the overlay folder
 * @param {{ repo: string, shape: string, task?: object, arm?: object, log?: (message: string) => void }} context
 */
export async function applyOverlay(from, context) {
  if (!existsSync(from)) throw new Error(`overlay ${from} does not exist`);
  const files = copyFiles(from, context.repo);
  const script = join(from, "apply.mjs");
  let applied = null;
  if (existsSync(script)) {
    const module = await import(pathToFileURL(script).href);
    if (typeof module.default !== "function") throw new Error(`${script} must export a default function`);
    applied = await module.default({ ...context, helpers: helpers(context.repo) });
  }
  return { overlay: from, files, applied: applied ?? null };
}

/** The baseline state a task starts from, for one arm shape. */
export function baselineOverlay(task, shape) {
  if (task.baseline === "none") return null;
  const path = join(BASELINES_ROOT, shape, task.baseline);
  if (!existsSync(path) || !statSync(path).isDirectory()) throw new Error(`no ${shape} baseline ${task.baseline}`);
  return path;
}

/** The reference or broken solution of a task, for one arm shape. */
export function solutionOverlay(task, shape, kind) {
  return join(task.dir, task.solutions[kind][shape]);
}
