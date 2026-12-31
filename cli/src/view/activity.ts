import { execFile } from "node:child_process";

/**
 * What Git says about the project's recent work. It only reads: no optional
 * lock (so .git stays as it was), no pager, no signature check, no external
 * diff and no file system monitor, which are the settings of a repository that
 * can start another program.
 */

export const ACTIVITY_DAYS = 90;
const MAX_COMMITS = 500;
const TIMEOUT_MS = 10_000;

export interface Commit {
  hash: string;
  /** ISO 8601, when it was committed. */
  at: string;
  author: string;
  subject: string;
  /** Project-relative paths. */
  files: string[];
}

export interface GitActivity {
  /** False without Git, without a repository or before the first commit; note says which. */
  available: boolean;
  note: string | null;
  branch: string | null;
  /** Files of the project that differ from the last commit. */
  uncommitted: string[];
  /** The newest first, at most ACTIVITY_DAYS old. */
  commits: Commit[];
  /** True when there were more than the page shows. */
  truncated: boolean;
}

const SAFE = ["--no-pager", "-c", "core.fsmonitor=false", "-c", "log.showSignature=false", "-c", "core.quotePath=false"];

function git(root: string, args: string[]): Promise<{ ok: boolean; output: string; missing: boolean }> {
  return new Promise((resolve) => {
    execFile("git", [...SAFE, ...args], {
      cwd: root,
      encoding: "utf8",
      timeout: TIMEOUT_MS,
      maxBuffer: 64 * 1024 * 1024,
      env: { ...process.env, GIT_OPTIONAL_LOCKS: "0", GIT_TERMINAL_PROMPT: "0", LC_ALL: "C" },
    }, (error, stdout) => {
      resolve({ ok: !error, output: stdout ?? "", missing: (error as NodeJS.ErrnoException | null)?.code === "ENOENT" });
    });
  });
}

const none = (note: string): GitActivity => ({ available: false, note, branch: null, uncommitted: [], commits: [], truncated: false });

export async function readActivity(root: string, now = new Date()): Promise<GitActivity> {
  const inside = await git(root, ["rev-parse", "--is-inside-work-tree"]);
  if (inside.missing) return none("Git is not installed, so there is no activity to show.");
  if (!inside.ok) return none("This project is not in a Git repository, so there is no activity to show.");
  if (!(await git(root, ["rev-parse", "--verify", "--quiet", "HEAD"])).ok) return none("The repository has no commit yet.");

  const since = new Date(now.getTime() - ACTIVITY_DAYS * 86_400_000).toISOString();
  const [log, branch, status, prefix] = await Promise.all([
    // A record starts with \x01; its fields end with \0, and so does each path after them (-z).
    git(root, ["log", `--max-count=${MAX_COMMITS + 1}`, `--since=${since}`, "--no-merges", "--no-ext-diff", "--no-textconv", "--no-renames",
      "--relative", "--name-only", "-z", "--format=%x01%H%x00%cI%x00%an%x00%s", "--", "."]),
    git(root, ["branch", "--show-current"]),
    git(root, ["status", "--porcelain=v1", "-z", "--no-renames", "--untracked-files=all", "--", "."]),
    git(root, ["rev-parse", "--show-prefix"]),
  ]);
  if (!log.ok) return none("Git could not read this repository's history.");
  const commits = parseLog(log.output);
  // status names paths from the repository's root, log --relative from the project's.
  const folder = prefix.output.trim();
  const uncommitted = status.ok
    ? status.output.split("\0").filter((entry) => entry.length > 3).map((entry) => entry.slice(3))
      .map((file) => (folder && file.startsWith(folder) ? file.slice(folder.length) : file))
    : [];
  return {
    available: true,
    note: commits.length === 0 ? `No commit changed this project in the last ${ACTIVITY_DAYS} days.` : null,
    branch: branch.output.trim() || null,
    uncommitted: uncommitted.sort(),
    commits: commits.slice(0, MAX_COMMITS),
    truncated: commits.length > MAX_COMMITS,
  };
}

export function parseLog(output: string): Commit[] {
  return output.split("\x01").slice(1).flatMap((record) => {
    const [hash, at, author, subject, ...files] = record.split("\0");
    if (!hash || !at || Number.isNaN(Date.parse(at))) return [];
    return [{
      hash: hash.slice(0, 10),
      at: new Date(at).toISOString(),
      author: author ?? "",
      subject: subject ?? "",
      // Git puts a newline before the first path.
      files: files.map((file) => file.replace(/^\n/, "")).filter(Boolean),
    }];
  });
}
