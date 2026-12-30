import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { lstat, readFile } from "node:fs/promises";
import path from "node:path";
import { CONFIG_FILE } from "../lifecycle/project";
import { readTree, Tree } from "../lifecycle/tree";
import type { Finding } from "../verify/types";
import { lineAt } from "./routes";
import { Blocker, finding } from "./stack";

/*
 * Reading a repository, for every stack: Git, the files it knows, and what is
 * the same in any language. Nothing here writes a file, runs the project's
 * code or reads a .env file's contents.
 */

export interface GitState {
  branch: string | null;
  commit: string;
}

/** Read-only Git: no optional lock, so even `status` leaves .git as it was. */
export function git(root: string, ...args: string[]): { ok: boolean; output: string } {
  const result = spawnSync("git", args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 256 * 1024 * 1024,
    env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", LC_ALL: "C" },
  });
  return { ok: result.status === 0, output: result.stdout ?? "" };
}

export interface Place {
  /** The repository's root. */
  top: string;
  /** The project's folder there, "" at the root. */
  folder: string;
}

/** Undefined without Git. */
export function placeOf(root: string): Place | undefined {
  const top = git(root, "rev-parse", "--show-toplevel");
  if (!top.ok) return undefined;
  return { top: top.output.trim(), folder: git(root, "rev-parse", "--show-prefix").output.trim().replace(/\/$/, "") };
}

/**
 * The Git state adopt needs before it starts and before every stage:
 * committed, on a branch of its own. Only the project's folder counts: what
 * others leave uncommitted elsewhere in the repository is a note.
 */
export function checkGit(root: string): { blockers: Blocker[]; notes: string[]; state?: GitState } {
  const blockers: Blocker[] = [];
  const notes: string[] = [];
  const place = placeOf(root);
  if (!place) {
    return { notes, blockers: [{ code: "not-git", message: "The project is not in a Git repository.", fix: "Run git init, commit everything, then create a branch: git switch -c adopt-praxis." }] };
  }
  const commit = git(root, "rev-parse", "HEAD");
  if (!commit.ok) blockers.push({ code: "no-commits", message: "The repository has no commit yet.", fix: "Commit everything, then create a branch: git switch -c adopt-praxis." });
  // Git names every path from the repository's root here.
  const changed = git(root, "status", "--porcelain").output.split("\n").filter(Boolean).map((line) => line.slice(3));
  const own = `${place.folder}/`;
  // "old -> new" for a file that moved, possibly in or out of the folder; quoted when it has a space.
  const names = (file: string) => file.split(" -> ").map((name) => name.replace(/^"|"$/g, ""));
  // A folder nothing in which is committed is listed on its own, and may be one the project is in.
  const inside = (file: string) => !place.folder || names(file).some((name) => name.startsWith(own) || (name.endsWith("/") && own.startsWith(name)));
  const dirty = changed.filter(inside).map((file) => (place.folder ? names(file).map((name) => (name.startsWith(own) ? name.slice(own.length) || own : `../${name}`)).join(" -> ") : file));
  const elsewhere = changed.length - dirty.length;
  if (elsewhere > 0) notes.push(`${elsewhere === 1 ? "A file has" : `${elsewhere} files have`} uncommitted changes outside ${own}. They are not part of the adoption: commit only ${own} (git add ${own} at the repository's root).`);
  if (dirty.length > 0) {
    const shown = dirty.slice(0, 5).join(", ");
    blockers.push({ code: "dirty-tree", message: `The Git tree has uncommitted changes: ${shown}${dirty.length > 5 ? ` and ${dirty.length - 5} more` : ""}.`, fix: "Commit or stash them." });
  }
  const branch = git(root, "symbolic-ref", "--short", "-q", "HEAD");
  const name = branch.ok ? branch.output.trim() : null;
  if (commit.ok && (name === null || name === defaultBranch(root))) {
    blockers.push({ code: "default-branch", message: name === null ? "No branch is checked out." : `The current branch, ${name}, is the default branch.`, fix: "Work on a branch of its own: git switch -c adopt-praxis." });
  }
  return { blockers, notes, ...(commit.ok ? { state: { branch: name, commit: commit.output.trim() } } : {}) };
}

/** What origin says, else main or master, else the only branch there is. */
export function defaultBranch(root: string): string | undefined {
  const remote = git(root, "symbolic-ref", "--short", "-q", "refs/remotes/origin/HEAD");
  if (remote.ok) return remote.output.trim().replace(/^origin\//, "");
  const branches = git(root, "for-each-ref", "--format=%(refname:short)", "refs/heads").output.split("\n").filter(Boolean);
  return ["main", "master"].find((name) => branches.includes(name)) ?? (branches.length === 1 ? branches[0] : undefined);
}

/**
 * An applied migration must never change: every file under these Git pathspecs
 * is byte for byte what it was. Added ones are fine. With `mayMove`, for a
 * stack whose migrations move with the code, a file with the same name and
 * bytes elsewhere in the project is the same file.
 */
export function changedFiles(root: string, startCommit: string, paths: readonly string[], mayMove = false): Finding[] {
  if (paths.length === 0) return [];
  const blobs = (commit: string, ...only: string[]) => git(root, "ls-tree", "-r", "-z", commit, ...only).output.split("\0").filter(Boolean).map((line) => /^\d+ \w+ (\w+)\t([^]*)$/.exec(line)!.slice(1) as [string, string]);
  const now = mayMove ? new Set(blobs("HEAD").map(([hash, file]) => `${hash} ${path.posix.basename(file)}`)) : new Set<string>();
  const old = mayMove ? new Map(blobs(startCommit).map(([hash, file]) => [file, hash])) : new Map<string, string>();
  return git(root, "diff", "--name-status", "--no-renames", "--relative", startCommit, "HEAD", "--", ...paths).output.split("\n").filter(Boolean)
    .map((line) => line.split("\t"))
    .filter(([status, file]) => status !== "A" && !(status === "D" && now.has(`${old.get(file)} ${path.posix.basename(file)}`)))
    .map(([status, file]) => finding("migration-changed", `This migration was ${status === "D" ? "deleted" : "changed"} since the adoption started. It may be applied on a live database.`, `Restore it: git checkout ${startCommit.slice(0, 12)} -- ${file}`, file));
}

/* --------------------------------------------------------- the files of it */

export type Manifest = Record<string, any>;

/** A project as adopt reads it. Paths start at the project's folder. */
export interface Project {
  root: string;
  place: Place;
  /** Every file Git tracks or would add. A file that is not read has no contents here. */
  tree: Tree;
  /** The same as text. */
  files: Map<string, string>;
  /** package.json; {} without one. */
  manifest: Manifest;
}

/** Text files worth reading. A .env file is listed but never read. */
const READ = /\.(?:[cm]?[jt]sx?|json|ya?ml|toml|prisma|sql|txt|py|rb|mod|csproj|sln|xml|gradle|kts|exs)$|(?:^|\/)(?:Dockerfile|Gemfile|Pipfile|Procfile|\.env\.(?:example|sample|template))$/;

/** Files that hold environment values: .env, .env.local, prod.env, .envrc. Their contents are never read or copied. */
export function isEnvironmentFile(file: string): boolean {
  const name = path.posix.basename(file);
  return /^\.envrc$|(^|\.)env(\.[^/]+)?$/.test(name) && !/\.(example|sample|template|[cm]?[jt]s|d\.ts)$/.test(name);
}

const isRead = (file: string) => READ.test(file) && !isEnvironmentFile(file);

/** Throws a SyntaxError when package.json is not valid JSON. */
export async function readProject(root: string): Promise<Project> {
  const tree = await projectTree(root);
  const files = new Map<string, string>();
  for (const [file, { contents }] of tree) files.set(file, contents.toString("utf8"));
  return { root, place: placeOf(root) ?? { top: root, folder: "" }, tree, files, manifest: files.has("package.json") ? JSON.parse(files.get("package.json")!) as Manifest : {} };
}

/** Reads more kinds of files than READ has, such as /\.go$/, for a stack whose code is in them. */
export async function readAlso({ root, tree, files }: Project, pattern: RegExp): Promise<void> {
  for (const [file, entry] of tree) {
    if (isRead(file) || !pattern.test(file) || isEnvironmentFile(file)) continue;
    entry.contents = await readFile(path.join(root, file));
    files.set(file, entry.contents.toString("utf8"));
  }
}

/**
 * The files Git tracks or would add. Every ignore rule counts, also those in
 * .git/info/exclude, so worktrees and build output are not taken for the project.
 */
async function projectTree(root: string): Promise<Tree> {
  const listed = git(root, "ls-files", "-z", "--cached", "--others", "--exclude-standard");
  if (!listed.ok) return readTree(root, { gitignore: true, readContents: isRead });
  const tree: Tree = new Map();
  for (const file of [...new Set(listed.output.split("\0"))].filter(Boolean).sort()) {
    if (/(^|\/)node_modules\//.test(file)) continue;
    const absolute = path.join(root, file);
    const stats = await lstat(absolute).catch(() => undefined);
    if (!stats?.isFile()) continue;
    tree.set(file, { contents: isRead(file) ? await readFile(absolute) : Buffer.alloc(0), executable: (stats.mode & 0o111) !== 0 });
  }
  return tree;
}

/** What is below a folder ("server/"), with paths from there: of a project's files, or of the tree of a full-stack template. */
export const below = <T>(files: ReadonlyMap<string, T>, folder: string): Map<string, T> =>
  new Map([...files].filter(([file]) => file.startsWith(folder)).map(([file, contents]) => [file.slice(folder.length), contents]));

export const readText = (file: string): string | undefined => {
  try {
    return readFileSync(file, "utf8");
  } catch {
    return undefined;
  }
};

/* ------------------------------------------ the same in every language */

/** The name a new configuration gets: the package's, else the folder's. */
export function projectName(name: unknown, root: string): string {
  const base = (typeof name === "string" && name ? name : path.basename(root)).replace(/^@[^/]+\//, "");
  return base.toLowerCase().replace(/[^a-z0-9-]+/g, "-").replace(/^[^a-z]+|-+$/g, "").slice(0, 40) || "api";
}

/** Other Praxis projects of the repository that have this name. */
export function sameName(root: string, name: string): string[] {
  const place = placeOf(root);
  if (!place?.folder) return [];
  return git(place.top, "ls-files", "-z").output.split("\0").filter((file) => path.posix.basename(file) === CONFIG_FILE).filter((file) => {
    try {
      return (JSON.parse(readText(path.join(place.top, file)) ?? "{}") as Manifest).name === name;
    } catch {
      return false;
    }
  }).map((file) => path.posix.dirname(file));
}

/** A note about .env files that are in Git. */
export function committedSecrets(tree: Tree): string[] {
  const secrets = [...tree.keys()].filter(isEnvironmentFile);
  return secrets.length ? [`Committed to Git: ${secrets.join(", ")}. adopt does not read such a file, but anyone with the repository can: remove it and change the values that matter.`] : [];
}

/**
 * A PostgreSQL address with a real host, written in a file the application may
 * read: adopt could not keep the application away from it. The value is not
 * repeated, because it may hold a password.
 */
export function writtenAddresses(files: ReadonlyMap<string, string>): Blocker[] {
  const blockers: Blocker[] = [];
  for (const [file, contents] of files) {
    if (/\.(txt|sql)$|(^|\/)\.env\./.test(file)) continue;
    for (const match of contents.matchAll(/\b(?:postgres(?:ql)?|prisma(?:\+postgres)?):\/\/(?:[^\s"'`@/]*@)?([A-Za-z0-9.-]+)/g)) {
      // A name without a dot is a Compose service or localhost.
      if (!match[1].includes(".") || /^127\.|(^|\.)example\.(com|org|net)$|\.(local|internal|test)$/.test(match[1])) continue;
      blockers.push({ code: "database-address", file, line: lineAt(contents, match.index ?? 0), message: "A database address with a real host is written in this file, so adopt cannot be sure the application stays away from it.", fix: "Read it from an environment variable instead, and change its password: it is in the Git history." });
      break;
    }
  }
  return blockers;
}
