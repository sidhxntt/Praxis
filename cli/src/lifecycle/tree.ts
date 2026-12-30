import { existsSync, readdirSync, readFileSync } from "node:fs";
import { lstat, readdir, readFile } from "node:fs/promises";
import path from "node:path";

/** Folders that are never part of a project's source, whatever .gitignore says. */
const ALWAYS_SKIPPED = new Set([".git", "node_modules", ".venv"]);

export interface TreeFile {
  contents: Buffer;
  executable: boolean;
}

/** Project-relative path (forward slashes) to file contents and executable bit. */
export type Tree = Map<string, TreeFile>;

interface IgnoreRule {
  /** Directory of the .gitignore, relative to the walk root ("" for the root). */
  base: string;
  negate: boolean;
  directoryOnly: boolean;
  regex: RegExp;
}

/**
 * The subset of gitignore that generated projects use: comments, negation,
 * trailing "/" for directories, leading or inner "/" to anchor, "*", "?",
 * "**" and character classes. The last matching rule wins, and a file inside
 * an ignored directory stays ignored, as in Git.
 */
export function parseGitignore(contents: string, base = ""): IgnoreRule[] {
  const rules: IgnoreRule[] = [];
  for (const rawLine of contents.split(/\r?\n/)) {
    let line = rawLine.trimEnd();
    if (!line || line.startsWith("#")) continue;
    let negate = false;
    if (line.startsWith("!")) {
      negate = true;
      line = line.slice(1);
    } else if (line.startsWith("\\!") || line.startsWith("\\#")) {
      line = line.slice(1);
    }
    const directoryOnly = line.endsWith("/");
    if (directoryOnly) line = line.slice(0, -1);
    if (!line) continue;
    const anchored = line.includes("/");
    if (line.startsWith("/")) line = line.slice(1);
    const body = globToRegex(line);
    rules.push({
      base,
      negate,
      directoryOnly,
      regex: new RegExp(anchored ? `^${body}$` : `^(?:.*/)?${body}$`),
    });
  }
  return rules;
}

function globToRegex(glob: string): string {
  let result = "";
  for (let index = 0; index < glob.length; index += 1) {
    const character = glob[index];
    if (character === "*") {
      if (glob[index + 1] === "*") {
        const slash = glob[index + 2] === "/";
        result += slash ? "(?:.*/)?" : ".*";
        index += slash ? 2 : 1;
      } else {
        result += "[^/]*";
      }
    } else if (character === "?") {
      result += "[^/]";
    } else if (character === "[") {
      const end = glob.indexOf("]", index + 1);
      if (end === -1) {
        result += "\\[";
      } else {
        const inner = glob.slice(index + 1, end).replace(/^!/, "^").replace(/\\/g, "\\\\");
        result += `[${inner}]`;
        index = end;
      }
    } else if (character === "\\" && index + 1 < glob.length) {
      result += escapeRegex(glob[index + 1]);
      index += 1;
    } else {
      result += escapeRegex(character);
    }
  }
  return result;
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\/]/g, "\\$&");
}

function isIgnored(rules: IgnoreRule[], relative: string, directory: boolean): boolean {
  let ignored = false;
  for (const rule of rules) {
    if (rule.directoryOnly && !directory) continue;
    let candidate = relative;
    if (rule.base) {
      if (!relative.startsWith(`${rule.base}/`)) continue;
      candidate = relative.slice(rule.base.length + 1);
    }
    if (rule.regex.test(candidate)) ignored = !rule.negate;
  }
  return ignored;
}

/** A matcher for gitignore-style patterns, applied to a path and each folder above it. */
export function createPathMatcher(patterns: readonly string[]): (relative: string) => boolean {
  const rules = parseGitignore(patterns.join("\n"));
  if (rules.length === 0) return () => false;
  return (relative) => {
    const parts = relative.split("/");
    for (let index = 1; index < parts.length; index += 1) {
      if (isIgnored(rules, parts.slice(0, index).join("/"), true)) return true;
    }
    return isIgnored(rules, relative, false);
  };
}

export interface ReadTreeOptions {
  /** Honour .gitignore files found in the tree. Defaults to false. */
  gitignore?: boolean;
  /** Paths that are kept even when .gitignore would skip them. */
  keep?: ReadonlySet<string>;
  /** Called for each file before it is read; return false to list it without contents. */
  readContents?: (relative: string) => boolean;
}

/**
 * Reads every regular file under `root`. Symbolic links are not followed.
 * `.git`, `node_modules` and `.venv` are always skipped.
 */
export async function readTree(root: string, options: ReadTreeOptions = {}): Promise<Tree> {
  const tree: Tree = new Map();
  const walk = async (directory: string, relative: string, inherited: IgnoreRule[]): Promise<void> => {
    let rules = inherited;
    const entries = await readdir(directory, { withFileTypes: true });
    if (options.gitignore && entries.some((entry) => entry.name === ".gitignore" && entry.isFile())) {
      rules = [
        ...inherited,
        ...parseGitignore(await readFile(path.join(directory, ".gitignore"), "utf8"), relative),
      ];
    }
    entries.sort((left, right) => (left.name < right.name ? -1 : left.name > right.name ? 1 : 0));
    for (const entry of entries) {
      const child = relative ? `${relative}/${entry.name}` : entry.name;
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (ALWAYS_SKIPPED.has(entry.name)) continue;
        if (options.gitignore && isIgnored(rules, child, true) && !hasKeptDescendant(options.keep, child)) continue;
        await walk(absolute, child, rules);
        continue;
      }
      if (!entry.isFile()) continue;
      if (options.gitignore && isIgnored(rules, child, false) && !options.keep?.has(child)) continue;
      const read = options.readContents?.(child) ?? true;
      const stats = await lstat(absolute);
      tree.set(child, {
        contents: read ? await readFile(absolute) : Buffer.alloc(0),
        executable: (stats.mode & 0o111) !== 0,
      });
    }
  };
  await walk(root, "", []);
  return tree;
}

function hasKeptDescendant(keep: ReadonlySet<string> | undefined, directory: string): boolean {
  if (!keep) return false;
  for (const item of keep) if (item.startsWith(`${directory}/`)) return true;
  return false;
}

export function sameFile(left: TreeFile | undefined, right: TreeFile | undefined): boolean {
  if (!left || !right) return left === right;
  return left.executable === right.executable && left.contents.equals(right.contents);
}

/** `.env`, `.env.local` and the like hold secrets; `.env.example` does not. */
export function isSecretFile(relative: string): boolean {
  const name = relative.slice(relative.lastIndexOf("/") + 1);
  return /^\.env(\..+)?$/.test(name) && !/^\.env\.(example|sample|template)$/.test(name);
}

/** Files a package manager or toolchain writes during install; not authored changes. */
export function isLockfile(relative: string): boolean {
  const name = relative.slice(relative.lastIndexOf("/") + 1);
  return [
    "package-lock.json",
    "npm-shrinkwrap.json",
    "pnpm-lock.yaml",
    "yarn.lock",
    "bun.lock",
    "bun.lockb",
    "go.sum",
    "pdm.lock",
    "uv.lock",
    "poetry.lock",
  ].includes(name);
}

/**
 * Where a project installs its dependencies: at its root, or in backend/ and
 * frontend/ when each has a lockfile of its own, as an adopted project may.
 */
export function installFolders(root: string): string[] {
  try {
    if ((JSON.parse(readFileSync(path.join(root, "package.json"), "utf8")) as { workspaces?: unknown }).workspaces !== undefined) return [""];
  } catch {
    // No package.json at the root, or none that a package manager reads.
  }
  const apart = ["backend", "frontend"].filter((folder) => existsSync(path.join(root, folder, "package.json")) && readdirSync(path.join(root, folder)).some(isLockfile));
  return apart.length === 2 ? apart : [""];
}
