import { isUtf8 } from "node:buffer";
import path from "node:path";
import { praxisVersion } from "../config/record";
import { loadFrameworkRewrites } from "./framework";
import { compareVersions, composeFoundation, defaultTemplatesRoot, loadProject } from "./project";
import { unifiedDiff } from "./textDiff";
import { isLockfile, isSecretFile, readTree, TreeFile } from "./tree";

export type DiffStatus = "added" | "modified" | "deleted";

export interface DiffEntry {
  path: string;
  status: DiffStatus;
  binary: boolean;
  /** Only the executable bit changed. */
  modeOnly?: boolean;
  /** Contents are never printed for files that hold secrets, such as .env. */
  secret?: boolean;
  /** Unified diff, foundation first. Absent for binary and secret files and with --stat. */
  patch?: string;
  additions: number;
  deletions: number;
}

export interface DiffReport {
  root: string;
  writtenBy?: string;
  runningVersion: string;
  /** Set when the foundation comes from a different Praxis version than the project. */
  versionNote?: string;
  entries: DiffEntry[];
  /** Lockfiles written by installs; listed by name only. */
  lockfiles: string[];
}

export interface DiffOptions {
  cwd?: string;
  templatesRoot?: string;
  praxisVersion?: string;
  /** Leave out the patches; names and line counts only. */
  stat?: boolean;
}

/**
 * `praxiflow diff`: regenerates praxis.config.json into a temporary folder
 * and compares it with the project. Generation is deterministic, so with the
 * version that wrote the project every difference is a change made after day
 * one. Files the project's .gitignore excludes (dependencies, builds) are
 * skipped, lockfiles are listed by name, and files that hold secrets are never
 * printed.
 */
export async function runDiff(options: DiffOptions = {}): Promise<DiffReport> {
  const running = options.praxisVersion ?? praxisVersion();
  const project = await loadProject(path.resolve(options.cwd ?? process.cwd()), running);
  const templatesRoot = options.templatesRoot ?? defaultTemplatesRoot();
  const foundation = await composeFoundation(project.config, {
    templatesRoot,
    recordVersion: project.writtenBy ?? running,
  });
  try {
    const rewrites = await loadFrameworkRewrites(project.config, templatesRoot, foundation.modules);
    const keep = new Set(foundation.tree.keys());
    const current = await readTree(project.root, {
      gitignore: true,
      keep,
      readContents: (file) => !isSecretFile(file),
    });
    const entries: DiffEntry[] = [];
    const lockfiles: string[] = [];
    const paths = [...new Set([...foundation.tree.keys(), ...current.keys()])].sort();
    for (const file of paths) {
      const before = foundation.tree.get(file);
      const after = current.get(file);
      if (!before && after && isLockfile(file)) {
        lockfiles.push(file);
        continue;
      }
      // Files a framework rewrites (declared by the frontend module: Next.js's
      // next-env.d.ts, tsconfig.json and AGENTS.md blocks, Astro's .astro/,
      // Angular's .angular/ and so on) count as unchanged when only the
      // framework's part differs.
      if (rewrites.same(file, before, after)) continue;
      const status: DiffStatus = !before ? "added" : !after ? "deleted" : "modified";
      entries.push(describe(file, status, before, after, options.stat === true));
    }
    let versionNote: string | undefined;
    if (project.writtenBy && compareVersions(project.writtenBy, running) !== 0) {
      versionNote =
        `The project was written by Praxis ${project.writtenBy} and this foundation comes from ${running}, ` +
        `so some differences are Praxis's, not the project's. For an exact baseline run npx praxiflow@${project.writtenBy} diff.`;
    } else if (!project.writtenBy) {
      versionNote =
        `praxis.config.json does not say which Praxis version wrote it, so this foundation comes from ${running} and some differences may be Praxis's, not the project's.`;
    }
    return { root: project.root, writtenBy: project.writtenBy, runningVersion: running, versionNote, entries, lockfiles };
  } finally {
    await foundation.dispose();
  }
}

function describe(
  file: string,
  status: DiffStatus,
  before: TreeFile | undefined,
  after: TreeFile | undefined,
  stat: boolean,
): DiffEntry {
  if (isSecretFile(file)) {
    return { path: file, status, binary: false, secret: true, additions: 0, deletions: 0 };
  }
  const binary = [before, after].some((item) => item && !isText(item.contents));
  const entry: DiffEntry = { path: file, status, binary, additions: 0, deletions: 0 };
  if (before && after && before.contents.equals(after.contents)) {
    entry.modeOnly = true;
    return entry;
  }
  if (binary) return entry;
  const patch = unifiedDiff(
    before?.contents.toString("utf8") ?? "",
    after?.contents.toString("utf8") ?? "",
    {
      before: before ? `foundation/${file}` : "/dev/null",
      after: after ? `project/${file}` : "/dev/null",
    },
  );
  for (const line of patch.split("\n").slice(2)) {
    if (line.startsWith("+")) entry.additions += 1;
    else if (line.startsWith("-")) entry.deletions += 1;
  }
  if (!stat) entry.patch = patch;
  return entry;
}

function isText(contents: Buffer): boolean {
  return !contents.subarray(0, 8000).includes(0) && isUtf8(contents);
}

export function formatDiffReport(report: DiffReport, options: { stat?: boolean } = {}): string {
  const lines: string[] = [];
  lines.push(
    `praxiflow diff: ${report.root} against a fresh foundation from its praxis.config.json (Praxis ${report.runningVersion}).`,
  );
  if (report.versionNote) lines.push(`Note: ${report.versionNote}`);
  const count = (status: DiffStatus) => report.entries.filter((entry) => entry.status === status).length;
  lines.push(
    report.entries.length === 0
      ? "No changes: the project matches its foundation."
      : `${count("modified")} modified, ${count("added")} added, ${count("deleted")} deleted.`,
    "",
  );
  const letter: Record<DiffStatus, string> = { added: "A", modified: "M", deleted: "D" };
  for (const entry of report.entries) {
    const detail = entry.secret
      ? " (holds secrets; contents not shown)"
      : entry.binary ? " (binary)" : entry.modeOnly ? " (mode changed)" : ` (+${entry.additions} -${entry.deletions})`;
    lines.push(`${letter[entry.status]} ${entry.path}${detail}`);
  }
  if (report.lockfiles.length > 0) {
    lines.push(`Lockfiles written by installs, not compared: ${report.lockfiles.join(", ")}`);
  }
  if (!options.stat) {
    for (const entry of report.entries) {
      if (entry.patch) lines.push("", entry.patch.trimEnd());
    }
  }
  return lines.join("\n");
}
