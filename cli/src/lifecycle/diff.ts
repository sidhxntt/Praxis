import { isUtf8 } from "node:buffer";
import path from "node:path";
import { praxisVersion } from "../config/record";
import { classifyFile, FINGERPRINTS_FILE, readFingerprints } from "./fingerprints";
import { loadFrameworkRewrites } from "./framework";
import { compareVersions, composeFoundation, CONFIG_FILE, defaultTemplatesRoot, loadProject } from "./project";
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
  /**
   * The templates also changed this file since Praxis wrote it (or its origin
   * predates the fingerprints), so the foundation side of the patch is
   * today's template, not exactly what the project started from.
   */
  templateChanged?: boolean;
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
  /** valid: the recorded fingerprints separate the project's changes from template changes. */
  fingerprints: "valid" | "missing" | "invalid";
  /**
   * Files the project has not changed that today's templates write
   * differently: upgrades, not changes. Each patch goes from the project's
   * file to today's template. Only with valid fingerprints.
   */
  upgrades: DiffEntry[];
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
    projectRoot: project.root,
  });
  try {
    const rewrites = await loadFrameworkRewrites(project.config, templatesRoot, foundation.modules);
    const prints = await readFingerprints(project.root, project.record);
    const fingerprints = prints.status === "valid" ? prints.fingerprints : undefined;
    const upgrades: DiffEntry[] = [];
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
      if (project.excluded(file)) continue;
      const before = foundation.tree.get(file);
      const after = current.get(file);
      // Provenance, compared without the digests that follow the templates.
      if (file === FINGERPRINTS_FILE || (file === CONFIG_FILE && sameRecord(before, after))) continue;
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
      if (fingerprints && file !== CONFIG_FILE && !isSecretFile(file)) {
        const state = classifyFile(file, after, before, fingerprints, rewrites);
        if (!state.edited && !state.unknown) {
          // As Praxis wrote it: the difference is today's templates. Shown as
          // the upgrade the project could take.
          if (state.drift) {
            const upgrade: DiffStatus = !after ? "added" : !before ? "deleted" : "modified";
            upgrades.push(describe(file, upgrade, after, before, options.stat === true, ["project", "template"]));
          }
          continue;
        }
        const entry = describe(file, status, before, after, options.stat === true);
        if (state.drift || state.unknown) entry.templateChanged = true;
        entries.push(entry);
        continue;
      }
      entries.push(describe(file, status, before, after, options.stat === true));
    }
    let versionNote: string | undefined;
    if (fingerprints && project.writtenBy !== running) {
      const writer = project.writtenBy ? `Praxis ${project.writtenBy}` : "an unrecorded Praxis version";
      const mixed = entries.filter((entry) => entry.templateChanged).length;
      versionNote =
        `The project was written by ${writer} and this foundation comes from ${running}. Its recorded fingerprints separate the project's changes from template changes: ` +
        `${upgrades.length} file${upgrades.length === 1 ? "" : "s"} differ only because the templates changed (listed as upgrades, not changes)` +
        (mixed ? `, and ${mixed} changed file${mixed === 1 ? " was" : "s were"} also changed by the templates, so ${mixed === 1 ? "its" : "their"} patch is against today's template` : "") +
        ".";
    } else if (project.writtenBy && compareVersions(project.writtenBy, running) !== 0) {
      versionNote =
        `The project was written by Praxis ${project.writtenBy} and this foundation comes from ${running}, ` +
        `so some differences are Praxis's, not the project's. For an exact baseline run npx praxiflow@${project.writtenBy} diff, ` +
        "or record fingerprints with praxiflow doctor --fix so later runs of any version tell them apart.";
    } else if (!project.writtenBy) {
      versionNote =
        `praxis.config.json does not say which Praxis version wrote it, so this foundation comes from ${running} and some differences may be Praxis's, not the project's. ` +
        "praxiflow doctor --fix records fingerprints, after which diff tells them apart.";
    }
    return {
      root: project.root,
      writtenBy: project.writtenBy,
      runningVersion: running,
      versionNote,
      entries,
      lockfiles,
      fingerprints: prints.status,
      upgrades,
    };
  } finally {
    await foundation.dispose();
  }
}

/** The two records say the same thing, apart from the fingerprint digest. */
function sameRecord(left: TreeFile | undefined, right: TreeFile | undefined): boolean {
  if (!left || !right) return false;
  try {
    const parse = (file: TreeFile) => {
      const value = JSON.parse(file.contents.toString("utf8")) as Record<string, unknown>;
      delete value.fingerprints;
      return JSON.stringify(value);
    };
    return parse(left) === parse(right);
  } catch {
    return false;
  }
}

function describe(
  file: string,
  status: DiffStatus,
  before: TreeFile | undefined,
  after: TreeFile | undefined,
  stat: boolean,
  labels: [string, string] = ["foundation", "project"],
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
      before: before ? `${labels[0]}/${file}` : "/dev/null",
      after: after ? `${labels[1]}/${file}` : "/dev/null",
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
      ? report.upgrades.length > 0
        ? "No changes: the project matches what Praxis wrote."
        : "No changes: the project matches its foundation."
      : `${count("modified")} modified, ${count("added")} added, ${count("deleted")} deleted.`,
    "",
  );
  const letter: Record<DiffStatus, string> = { added: "A", modified: "M", deleted: "D" };
  const detail = (entry: DiffEntry) => entry.secret
    ? " (holds secrets; contents not shown)"
    : entry.binary ? " (binary)" : entry.modeOnly ? " (mode changed)" : ` (+${entry.additions} -${entry.deletions})`;
  for (const entry of report.entries) {
    lines.push(`${letter[entry.status]} ${entry.path}${detail(entry)}${entry.templateChanged ? " (templates changed it too)" : ""}`);
  }
  if (report.upgrades.length > 0) {
    lines.push("", `Upgrades: ${report.upgrades.length} unchanged file${report.upgrades.length === 1 ? "" : "s"} that Praxis ${report.runningVersion} writes differently (patches go from the project to today's template):`);
    for (const entry of report.upgrades) lines.push(`${letter[entry.status]} ${entry.path}${detail(entry)}`);
  }
  if (report.lockfiles.length > 0) {
    lines.push(`Lockfiles written by installs, not compared: ${report.lockfiles.join(", ")}`);
  }
  if (!options.stat) {
    for (const entry of [...report.entries, ...report.upgrades]) {
      if (entry.patch) lines.push("", entry.patch.trimEnd());
    }
  }
  return lines.join("\n");
}
