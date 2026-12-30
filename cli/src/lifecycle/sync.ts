import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { praxisVersion } from "../config/record";
import {
  ARCHITECTURE_RECORD_FILE,
  ArchitectureInputError,
  ArchitectureRecord,
  enforcementFiles,
  mergeTomlSection,
  readTomlSection,
  parseArchitectureRecord,
  renderAgentsMd,
  renderArchitectureMd,
  renderClaudeMd,
  renderFolderNotes,
  serializeArchitectureRecord,
} from "../foundation";
import { hasDesignKit } from "../agentDocs/designKit";
import { adoptedSupabase } from "../foundation/adopted";
import { projectPath } from "../foundation/model";
import { discoverFeatures } from "../generator/foundation";
import { readProjectFile, swapIntoProject } from "./add";
import {
  FingerprintState,
  FINGERPRINTS_FILE,
  fingerprintsDigest,
  readFingerprints,
  serializeFingerprints,
  sha256,
} from "./fingerprints";
import { CONFIG_FILE, findProjectRoot, loadProject, LoadedProject, ProjectNotFoundError } from "./project";
import { TreeFile } from "./tree";

/**
 * `praxiflow sync` (spec 10.5): regenerates the agent files from the
 * architecture record and the code. The record (praxis.architecture.json) is
 * the source: sync reads it, refreshes its `features` from the feature folders
 * on disk, and writes AGENTS.md, ARCHITECTURE.md, CLAUDE.md, the folder notes
 * and the enforcement config from it.
 *
 * The fingerprints Praxis records tell a file Praxis wrote from one a person
 * edited: sync rewrites the first and leaves the second alone unless --force.
 * Files it writes get new fingerprints, so doctor and diff stay exact.
 */

export const SYNC_OUTPUT_VERSION = 1;

/** What a file sync manages is. */
export type AgentFileKind = "record" | "agents" | "architecture" | "claude" | "folder-note" | "enforcement";

/**
 * unchanged: already what sync writes. create / update: sync writes it (with
 * dryRun, would). skip: it differs, but it was edited (or deleted) since
 * Praxis wrote it, so sync leaves it unless force.
 */
export type SyncAction = "unchanged" | "create" | "update" | "skip";

export interface SyncFile {
  /** Project-relative path. */
  path: string;
  kind: AgentFileKind;
  action: SyncAction;
  /** True when force made sync write a file edited since Praxis wrote it. */
  forced: boolean;
  /** Why the file is skipped, created or updated, in one sentence. */
  reason: string;
}

export interface SyncReport {
  ok: true;
  schemaVersion: typeof SYNC_OUTPUT_VERSION;
  /** The project root. */
  project: string;
  dryRun: boolean;
  force: boolean;
  /** True when sync wrote to the project. */
  written: boolean;
  features: {
    /** The record's features before sync. */
    before: string[];
    /** The feature folders found in the code: the record's features after sync. */
    after: string[];
    added: string[];
    removed: string[];
    /** Folders in the modules folder whose names cannot be features (left out, with a note). */
    ignored: string[];
  };
  files: SyncFile[];
  notes: string[];
}

export interface SyncOptions {
  cwd?: string;
  dryRun?: boolean;
  force?: boolean;
  praxisVersion?: string;
}

/** The project has no praxis.architecture.json, so there is nothing to sync from. */
export class NoArchitectureRecordError extends Error {
  readonly exitCode = 2;
  constructor(readonly root: string) {
    super(
      `${root} has no ${ARCHITECTURE_RECORD_FILE}. Praxis 2.0 writes it for every backend (Express, Django, Gin, Convex and Supabase); ` +
        "frontend-only projects and projects from Praxis 1.x keep their agent files as generated, " +
        "and praxiflow doctor checks them.",
    );
    this.name = "NoArchitectureRecordError";
  }
}

/** Reads and validates the project's architecture record. */
export async function readArchitectureRecord(root: string): Promise<{ record: ArchitectureRecord; text: string }> {
  let text: string;
  try {
    text = await readFile(path.join(root, ARCHITECTURE_RECORD_FILE), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") throw new NoArchitectureRecordError(root);
    throw error;
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new ArchitectureInputError(`${ARCHITECTURE_RECORD_FILE} is not valid JSON: ${(error as Error).message}`);
  }
  return { record: parseArchitectureRecord(value), text };
}

/** Whether a project has an architecture record (and so agent files sync manages). */
export function hasArchitectureRecord(root: string): Promise<boolean> {
  return readFile(path.join(root, ARCHITECTURE_RECORD_FILE)).then(() => true, () => false);
}

interface Rendered {
  path: string;
  kind: AgentFileKind;
  contents: string;
}

/** Every file sync writes from a record, keyed in a stable order. */
export function renderAgentFiles(record: ArchitectureRecord, projectName: string, designKit = true): Rendered[] {
  const options = { projectName, designKit };
  const files: Rendered[] = [
    { path: "AGENTS.md", kind: "agents", contents: renderAgentsMd(record, options) },
    { path: "ARCHITECTURE.md", kind: "architecture", contents: renderArchitectureMd(record, { projectName }) },
    { path: "CLAUDE.md", kind: "claude", contents: renderClaudeMd(record, options) },
  ];
  const notes = renderFolderNotes(record);
  for (const file of Object.keys(notes).sort()) files.push({ path: file, kind: "folder-note", contents: notes[file] });
  for (const file of enforcementFiles(record)) {
    // Django's import-linter contracts live in a section of pyproject.toml;
    // planSync merges that section into the file the project has.
    if (file.kind === "file") files.push({ path: file.path, kind: "enforcement", contents: file.contents });
  }
  return files;
}

interface SyncPlan {
  report: SyncReport;
  /** Files to write, keyed by project path (contents and executable bit). */
  writes: Map<string, TreeFile>;
  prints: FingerprintState;
  /**
   * Written files that stay the person's: a record they edited keeps its old
   * fingerprint when sync updates its features, so doctor still lists it as edited.
   */
  ownedByPerson: Set<string>;
}

/** The record with its features replaced by the ones the code has. */
function withFeatures(record: ArchitectureRecord, features: string[]): ArchitectureRecord {
  return { ...record, features };
}

/**
 * Plans a sync: what each agent file would become and whether sync may write
 * it. Reads only; `runSync` writes. doctor and status use this to find the
 * stale agent files.
 */
export async function planSync(project: LoadedProject, options: { force?: boolean; dryRun?: boolean } = {}): Promise<SyncPlan> {
  const force = options.force === true;
  const { record, text: recordText } = await readArchitectureRecord(project.root);
  const backend = insideProject(project.root, record.root, "The record's root");
  insideProject(project.root, projectPath(record, record.moduleRules.root), "The record's moduleRules.root");
  const discovered = await discoverFeatures(backend, record.moduleRules, adoptedSupabase(record));
  const next = withFeatures(record, discovered.features);
  const prints = await readFingerprints(project.root, project.record);
  const recorded = prints.status === "valid" ? prints.fingerprints.files : undefined;

  const files: SyncFile[] = [];
  const writes = new Map<string, TreeFile>();
  const notes: string[] = [];

  // The record: only its features change, so a person's other edits to it stay.
  const recordFile: SyncFile = { path: ARCHITECTURE_RECORD_FILE, kind: "record", action: "unchanged", forced: false, reason: "" };
  const added = discovered.features.filter((feature) => !record.features.includes(feature));
  const removed = record.features.filter((feature) => !discovered.features.includes(feature));
  if (added.length || removed.length) {
    recordFile.action = "update";
    recordFile.reason = [
      added.length ? `features gain ${added.join(", ")}` : "",
      removed.length ? `features lose ${removed.join(", ")}` : "",
    ].filter(Boolean).join("; ") + "; the rest of the record is kept.";
    writes.set(ARCHITECTURE_RECORD_FILE, { contents: Buffer.from(serializeArchitectureRecord(next)), executable: false });
  } else {
    recordFile.reason = "Its features match the feature folders.";
  }
  files.push(recordFile);

  const designKit = hasDesignKit(project.record.exclude);
  // What the files would be from the record as it was: a file still equal to
  // that is as Praxis wrote it, even without fingerprints.
  const previous = new Map(renderAgentFiles(record, project.config.name, designKit).map((file) => [file.path, file.contents]));
  for (const file of renderAgentFiles(next, project.config.name, designKit)) {
    insideProject(project.root, file.path, `${file.path} (from ${ARCHITECTURE_RECORD_FILE})`);
    const ours = await readProjectFile(project.root, file.path);
    const wanted = Buffer.from(file.contents);
    const entry: SyncFile = { path: file.path, kind: file.kind, action: "unchanged", forced: false, reason: "" };
    files.push(entry);
    if (ours && ours.contents.equals(wanted)) {
      entry.reason = `Already what ${ARCHITECTURE_RECORD_FILE} gives.`;
      continue;
    }
    if (project.excluded(file.path)) {
      entry.reason = `The exclude list in ${CONFIG_FILE} covers it, so sync leaves it as it is.`;
      continue;
    }
    const state = editState(file.path, ours, previous.get(file.path), recorded);
    if (state === "edited" || state === "deleted") {
      const what = state === "deleted" ? "was deleted" : "was edited";
      if (!force) {
        entry.action = "skip";
        entry.reason = `It ${what} since Praxis wrote it, so sync leaves it; --force writes it from ${ARCHITECTURE_RECORD_FILE}.`;
        continue;
      }
      entry.forced = true;
      entry.reason = `It ${what} since Praxis wrote it; --force writes it from ${ARCHITECTURE_RECORD_FILE}.`;
    } else {
      entry.reason = ours
        ? `It is as Praxis wrote it and ${ARCHITECTURE_RECORD_FILE} now gives something else.`
        : `It is missing and ${ARCHITECTURE_RECORD_FILE} lists it.`;
    }
    entry.action = ours ? "update" : "create";
    writes.set(file.path, { contents: wanted, executable: ours?.executable ?? false });
  }

  // Django: the [tool.importlinter] section of pyproject.toml. Only the section is compared,
  // since dependencies and tool settings in the rest of the file are the project's own.
  const previousSections = new Map(enforcementFiles(record).filter((item) => item.kind === "toml-section").map((item) => [item.path, item.contents]));
  for (const file of enforcementFiles(next)) {
    if (file.kind !== "toml-section") continue;
    insideProject(project.root, file.path, `${file.path} (from ${ARCHITECTURE_RECORD_FILE})`);
    const ours = await readProjectFile(project.root, file.path);
    if (!ours) continue;
    if (project.excluded(file.path)) continue;
    const text = ours.contents.toString("utf8");
    const current = readTomlSection(text, file.section!);
    const entry: SyncFile = { path: file.path, kind: "enforcement", action: "unchanged", forced: false, reason: "" };
    files.push(entry);
    if (current === file.contents) {
      entry.reason = `Its [${file.section}] section is already what ${ARCHITECTURE_RECORD_FILE} gives.`;
      continue;
    }
    if (current !== undefined && current !== previousSections.get(file.path)) {
      if (!force) {
        entry.action = "skip";
        entry.reason = `Its [${file.section}] section was edited since Praxis wrote it, so sync leaves it; --force writes it from ${ARCHITECTURE_RECORD_FILE}.`;
        continue;
      }
      entry.forced = true;
    }
    entry.action = "update";
    entry.reason = entry.forced
      ? `Its [${file.section}] section was edited since Praxis wrote it; --force writes it from ${ARCHITECTURE_RECORD_FILE}.`
      : `Its [${file.section}] section is as Praxis wrote it and ${ARCHITECTURE_RECORD_FILE} now gives something else.`;
    writes.set(file.path, { contents: Buffer.from(mergeTomlSection(text, file.section!, file.contents)), executable: ours.executable });
  }

  if (discovered.ignored.length) {
    notes.push(
      `${discovered.ignored.map((name) => `${record.moduleRules.root}/${name}`).join(", ")} ${discovered.ignored.length === 1 ? "is" : "are"} not ${discovered.ignored.length === 1 ? "a feature" : "features"}: ` +
        "a feature folder name starts with a lowercase letter and has only lowercase letters, digits and underscores.",
    );
  }
  if (prints.status !== "valid") {
    notes.push(
      prints.status === "missing"
        ? `The project has no ${FINGERPRINTS_FILE}, so a file counts as Praxis's only while it equals what the record gives; praxiflow doctor --fix records fingerprints.`
        : `${FINGERPRINTS_FILE} cannot be used (${prints.reason}), so a file counts as Praxis's only while it equals what the record gives; praxiflow doctor --fix records them again.`,
    );
  }
  return {
    report: {
      ok: true,
      schemaVersion: SYNC_OUTPUT_VERSION,
      project: project.root,
      dryRun: options.dryRun === true,
      force,
      written: false,
      features: { before: [...record.features], after: discovered.features, added, removed, ignored: discovered.ignored },
      files,
      notes,
    },
    writes,
    prints,
    ownedByPerson: recordEditedByPerson(recordText, prints) ? new Set([ARCHITECTURE_RECORD_FILE]) : new Set(),
  };
}

/**
 * The absolute path of a project path, refusing one that leaves the project.
 * The record schema already rejects such paths; this is the second check
 * before sync reads or writes anything a record names.
 */
export function insideProject(root: string, relative: string, what: string): string {
  const target = path.resolve(root, ...relative.split("/").filter(Boolean));
  const inside = path.relative(path.resolve(root), target);
  if (path.isAbsolute(relative) || inside === ".." || inside.startsWith(`..${path.sep}`) || path.isAbsolute(inside)) {
    throw new ArchitectureInputError(`${what} points outside the project (${relative}); sync writes only inside the project.`);
  }
  return target;
}

type EditState = "unedited" | "edited" | "deleted" | "new";

/** The record differs from what Praxis wrote (by its fingerprint). Unknown without fingerprints: false. */
function recordEditedByPerson(text: string, prints: FingerprintState): boolean {
  if (prints.status !== "valid") return false;
  const recorded = prints.fingerprints.files[ARCHITECTURE_RECORD_FILE];
  return typeof recorded === "string" && sha256(text) !== recorded;
}

/**
 * Whether Praxis wrote the file as it is: its fingerprint matches, or (when
 * there is none) it equals what the record gave before this sync.
 */
function editState(
  file: string,
  ours: TreeFile | undefined,
  previous: string | undefined,
  recorded: Record<string, string | null> | undefined,
): EditState {
  const known = recorded !== undefined && Object.prototype.hasOwnProperty.call(recorded, file);
  if (!ours) return known ? "deleted" : "new";
  if (known && recorded[file] !== null && sha256(ours.contents) === recorded[file]) return "unedited";
  if (previous !== undefined && ours.contents.equals(Buffer.from(previous))) return "unedited";
  return "edited";
}

/** `praxiflow sync`: plans, then (unless dryRun) writes the files and their fingerprints. */
export async function runSync(options: SyncOptions = {}): Promise<SyncReport> {
  const start = path.resolve(options.cwd ?? process.cwd());
  if (!findProjectRoot(start)) throw new ProjectNotFoundError(start);
  const project = await loadProject(start, options.praxisVersion ?? praxisVersion());
  const plan = await planSync(project, { force: options.force, dryRun: options.dryRun });
  if (options.dryRun || plan.writes.size === 0) return plan.report;

  const writes = new Map<string, TreeFile | undefined>(plan.writes);
  if (plan.prints.status === "valid") {
    // The written files are Praxis's again: record what it wrote.
    const files = { ...plan.prints.fingerprints.files };
    for (const [file, contents] of plan.writes) {
      if (!plan.ownedByPerson.has(file)) files[file] = sha256(contents.contents);
    }
    const text = serializeFingerprints({ praxisVersion: plan.prints.fingerprints.praxisVersion, files });
    writes.set(FINGERPRINTS_FILE, { contents: Buffer.from(text), executable: false });
    const configText = await readFile(path.join(project.root, CONFIG_FILE), "utf8");
    const config = JSON.parse(configText) as Record<string, unknown>;
    config.fingerprints = fingerprintsDigest(text);
    writes.set(CONFIG_FILE, { contents: Buffer.from(`${JSON.stringify(config, null, 2)}\n`), executable: false });
  }
  await swapIntoProject(project.root, writes, "sync");
  return { ...plan.report, written: true };
}

/** The agent files that are out of date, and the ones edited by hand, for doctor and status. */
export interface AgentFileState {
  /** False when the project has no architecture record (sync does not apply). */
  available: boolean;
  /** Files sync would write without --force. */
  stale: string[];
  /** Files that differ from what sync writes but were edited, so sync leaves them. */
  edited: string[];
}

export async function agentFileState(project: LoadedProject): Promise<AgentFileState> {
  return (await agentFileCheck(project)).state;
}

/**
 * The agent-file state and every file sync manages. The managed files are
 * written from the record, not from templates, so doctor reports their
 * differences here and never as template upgrades.
 */
export async function agentFileCheck(project: LoadedProject): Promise<{ state: AgentFileState; managed: string[] }> {
  if (!(await hasArchitectureRecord(project.root))) return { state: { available: false, stale: [], edited: [] }, managed: [] };
  const plan = await planSync(project, { dryRun: true });
  return {
    state: {
      available: true,
      stale: plan.report.files.filter((file) => file.action === "create" || file.action === "update").map((file) => file.path),
      edited: plan.report.files.filter((file) => file.action === "skip").map((file) => file.path),
    },
    managed: plan.report.files.map((file) => file.path),
  };
}

const ACTION_MARK: Readonly<Record<SyncAction, string>> = { unchanged: " ", create: "+", update: "~", skip: "!" };

export function formatSyncReport(report: SyncReport): string {
  const lines: string[] = [];
  const changed = report.files.filter((file) => file.action === "create" || file.action === "update");
  const skipped = report.files.filter((file) => file.action === "skip");
  const { added, removed } = report.features;
  if (added.length || removed.length) {
    lines.push(`Features: ${report.features.after.length ? report.features.after.join(", ") : "none"}` +
      ` (${[added.length ? `+${added.join(", +")}` : "", removed.length ? `-${removed.join(", -")}` : ""].filter(Boolean).join(" ")})`);
  } else {
    lines.push(`Features: ${report.features.after.length ? report.features.after.join(", ") : "none"} (unchanged)`);
  }
  if (changed.length === 0 && skipped.length === 0) {
    lines.push("Every agent file is up to date with praxis.architecture.json. Nothing to write.");
  } else {
    const verb = report.dryRun ? "Would write" : "Wrote";
    if (changed.length) {
      lines.push(`${verb} ${changed.length} file${changed.length === 1 ? "" : "s"}:`);
      for (const file of changed) lines.push(`  ${ACTION_MARK[file.action]} ${file.path}${file.forced ? " (edited; --force)" : ""}`);
    }
    if (skipped.length) {
      lines.push(`Left alone (edited since Praxis wrote ${skipped.length === 1 ? "it" : "them"}):`);
      for (const file of skipped) lines.push(`  ${ACTION_MARK.skip} ${file.path}`);
      lines.push(`  praxiflow diff shows your changes; praxiflow sync --force writes ${skipped.length === 1 ? "it" : "them"} from praxis.architecture.json.`);
    }
  }
  for (const note of report.notes) lines.push(`Note: ${note}`);
  if (report.dryRun && changed.length) lines.push("Nothing was written (--dry-run).");
  return lines.join("\n");
}
