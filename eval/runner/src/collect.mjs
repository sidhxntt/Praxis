// What a run leaves behind: the repository as a patch against its starting
// state, the file list, and the agent transcript. Everything a later grading or
// a reader needs, without copying node_modules.

import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { run } from "../../arms/common.mjs";

/** Commits the current state on a branch, so the diff is a commit range. */
export async function commitState(repo, message) {
  await run("git", ["add", "--all"], { cwd: repo });
  const committed = await run("git", ["commit", "--quiet", "--allow-empty", "--message", message], { cwd: repo });
  const head = await run("git", ["rev-parse", "HEAD"], { cwd: repo });
  return { ok: committed.code === 0, commit: head.stdout.trim() };
}

/**
 * The change the agent (or the replayed solution) made: a patch, the names of
 * the files it touched, and how large it is. Reviewability (spec 12.3) is read
 * from these numbers.
 */
export async function collectDiff(repo, from, runDir) {
  const patch = await run("git", ["diff", "--no-color", `${from}..HEAD`], { cwd: repo });
  const names = await run("git", ["diff", "--name-status", `${from}..HEAD`], { cwd: repo });
  const stat = await run("git", ["diff", "--numstat", `${from}..HEAD`], { cwd: repo });

  writeFileSync(join(runDir, "changes.patch"), patch.stdout);
  // The grader reads this one for the reviewability metric.
  writeFileSync(join(runDir, "changes.numstat"), stat.stdout);
  const files = names.stdout.split("\n").filter((line) => line.trim() !== "").map((line) => {
    const [status, ...rest] = line.split("\t");
    return { status, path: rest.join("\t") };
  });
  let added = 0;
  let removed = 0;
  for (const line of stat.stdout.split("\n")) {
    const [plus, minus] = line.split("\t");
    if (/^\d+$/.test(plus ?? "")) added += Number(plus);
    if (/^\d+$/.test(minus ?? "")) removed += Number(minus);
  }
  return { files, filesChanged: files.length, linesAdded: added, linesRemoved: removed, patchBytes: Buffer.byteLength(patch.stdout) };
}

/** Every file the repository holds now (what git would commit), for the consistency metric. */
export async function repositoryFiles(repo) {
  const listed = await run("git", ["ls-files", "--cached", "--others", "--exclude-standard"], { cwd: repo });
  return listed.stdout.split("\n").filter((line) => line.trim() !== "").sort();
}

/**
 * The dependency sets the result declares. The consistency metric compares the
 * dependency names two runs chose, so the manifest is recorded next to the file
 * list rather than read back from a repository that is deleted later.
 */
export function repositoryManifest(repo) {
  const path = join(repo, "package.json");
  if (!existsSync(path)) return null;
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8"));
    return { dependencies: parsed.dependencies ?? {}, devDependencies: parsed.devDependencies ?? {} };
  } catch {
    // A manifest the agent left unparseable is a finding of its own, not a
    // reason to lose the rest of the run.
    return null;
  }
}

/** Writes the transcript exactly as the agent streamed it. */
export function writeTranscript(runDir, lines) {
  const path = join(runDir, "transcript.jsonl");
  writeFileSync(path, lines.length === 0 ? "" : `${lines.join("\n")}\n`);
  return path;
}
