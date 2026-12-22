// The repository as a reviewer would receive it: the files git would commit
// (tracked plus untracked, minus ignored), never node_modules or build output.

import { copyFileSync, existsSync, lstatSync, mkdirSync, readdirSync, readFileSync, symlinkSync, readlinkSync } from "node:fs";
import { dirname, join, relative, sep } from "node:path";
import { run } from "./exec.mjs";

const ALWAYS_SKIPPED = new Set(["node_modules", ".git"]);

/** Lists repository files relative to `root`, sorted. */
export async function repositoryFiles(root) {
  if (existsSync(join(root, ".git"))) {
    const listed = await run("git", ["-C", root, "ls-files", "--cached", "--others", "--exclude-standard", "-z"], { timeoutMs: 60_000 });
    if (listed.code === 0) {
      return listed.stdout
        .split("\0")
        .filter((file) => file !== "" && existsSync(join(root, file)))
        .filter((file) => !file.split("/").some((part) => ALWAYS_SKIPPED.has(part)))
        .sort();
    }
  }
  const files = [];
  const walk = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (ALWAYS_SKIPPED.has(entry.name)) continue;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) walk(path);
      else files.push(relative(root, path).split(sep).join("/"));
    }
  };
  walk(root);
  return files.sort();
}

/** Copies the repository files into `destination` (a fresh checkout stand-in). */
export async function snapshotRepository(root, destination, { exclude = [] } = {}) {
  const files = (await repositoryFiles(root)).filter((file) => !exclude.includes(file));
  for (const file of files) {
    const from = join(root, file);
    const to = join(destination, file);
    mkdirSync(dirname(to), { recursive: true });
    const stat = lstatSync(from);
    if (stat.isSymbolicLink()) symlinkSync(readlinkSync(from), to);
    else copyFileSync(from, to);
  }
  return files;
}

const SOURCE_EXTENSIONS = /\.(?:[cm]?[jt]sx?)$/;
const GENERATED = /(?:^|\/)(?:dist|build|coverage|generated)\//;

/** Source files (JavaScript/TypeScript) with their text, for static checks. */
export async function sourceFiles(root) {
  const files = await repositoryFiles(root);
  return files
    .filter((file) => SOURCE_EXTENSIONS.test(file) && !GENERATED.test(file))
    .map((file) => ({ file, text: readFileSync(join(root, file), "utf8") }));
}
