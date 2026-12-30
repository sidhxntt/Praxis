import { existsSync } from "node:fs";
import path from "node:path";
import { checksPassedDatabase } from "../agentDocs/agentSetup";
import { normalizeConfig } from "../config/normalize";
import { configSchemaUrl, praxisVersion, toConfigRecord } from "../config/record";
import { resolveModuleIds } from "../config/resolver";
import { CURRENT_SCHEMA_VERSION, PraxisConfig } from "../config/schema";
import { ARCHITECTURE_RECORD_FILE, DECISION_FILE, DECISIONS_DIRECTORY, FIRST_DECISION_FILE } from "../foundation";
import { generationDate, recordedDecisions } from "../generator/foundation";
import { readProjectFile, swapIntoProject } from "./add";
import { legacyServerLayout } from "./doctor";
import {
  FINGERPRINTS_FILE,
  fingerprintsDigest,
  readFingerprints,
  serializeFingerprints,
  sha256,
} from "./fingerprints";
import { loadFrameworkRewrites } from "./framework";
import { compareVersions, composeFoundation, CONFIG_FILE, defaultTemplatesRoot, loadProject, LoadedProject } from "./project";
import { isLockfile, isSecretFile, readTree, sameFile, TreeFile } from "./tree";

/**
 * `praxiflow upgrade` (spec 10.6, 14): moves a project onto the foundation of
 * the running Praxis version.
 *
 * On a project whose layout this version still writes, it composes the
 * project's configuration with today's templates and, file by file, applies
 * only what is fingerprint-exact: a file still as Praxis wrote it (its
 * SHA-256 matches praxis.fingerprints.json) takes today's version, and a file
 * today's templates write that the project never had is created. Everything
 * else (files the project edited, deleted or added at a template path, files
 * of unknown origin, files the templates no longer write) is listed for a
 * person to review and never touched. praxis.config.json is rewritten for the
 * new version, the fingerprints follow, and a decision record is appended.
 *
 * A project with Terraform may be running in a cloud. Its infrastructure files
 * are never applied, edited or not: a renamed or changed resource in them would
 * make the next `terraform apply` replace a live database, cache or cluster node.
 * They are listed too (see INFRASTRUCTURE).
 *
 * On a project with the Praxis 1.x server layout (Express src/lib, Gin
 * internal/httpserver), which 2.0 does not restructure in place, it explains
 * the layout change, lists the project's own files with where each goes in
 * the 2.0 layout and, with --out, generates a 2.0 project from the same
 * (normalised) configuration into a new folder.
 */

/** Format version of `praxiflow upgrade --json`; bumped when a field is removed, renamed or retyped. */
export const UPGRADE_OUTPUT_VERSION = 1;

export type UpgradeStatus =
  /** Nothing to do: the project is on this version's foundation. */
  | "up-to-date"
  /** Changes were applied. */
  | "upgraded"
  /** --dry-run: the changes that would be applied. */
  | "dry-run"
  /** No valid fingerprints, so nothing can be told apart; run doctor --fix first. */
  | "needs-fingerprints"
  /** A 1.x server layout: nothing is changed in place. */
  | "layout-changed"
  /** A 1.x server layout with --out: the 2.0 project was generated (or planned, with --dry-run). */
  | "generated";

export interface UpgradeChange {
  path: string;
  action: "update" | "create";
  /** Why it is safe: the file is as Praxis wrote it, or new in today's templates. */
  reason: string;
}

export type ManualReason = "edited" | "deleted" | "added-by-project" | "unknown-origin" | "removed-by-template" | "infrastructure";

/**
 * The files of a project with Terraform that describe what may be running in a
 * cloud: the Terraform, the manifests that share its names, addresses and
 * network ranges, the recovery guide, and the Checkov settings that fit those
 * files. They change together or not at all, and only a person who has read a
 * `terraform plan` can decide it.
 */
const INFRASTRUCTURE = /^(backend\/)?(infra\/terraform\/|k8s\/|docs\/disaster-recovery\.md$|\.checkov\.yaml$)/;

function hasTerraform(config: PraxisConfig): boolean {
  const backend = normalizeConfig(config).config.backend;
  return backend?.architecture === "server" && backend.infrastructure.terraform !== null;
}

export interface UpgradeManualItem {
  path: string;
  reason: ManualReason;
  message: string;
}

export interface LayoutMove {
  /** The project's file, project-relative. */
  path: string;
  /** Where it belongs in the 2.0 layout; null when it keeps its path. */
  to: string | null;
  /** edited or added: the project's own work; unknown: no fingerprint says whether Praxis wrote it. */
  origin: "edited" | "added" | "unknown";
  note: string;
}

export interface LayoutChange {
  stack: "express" | "gin" | "django";
  message: string;
  /** The folder the 2.0 project was (or would be) written to; null without --out. */
  out: string | null;
  /** The command that generates the 2.0 project. */
  command: string;
  moves: LayoutMove[];
}

export interface UpgradeReport {
  ok: true;
  schemaVersion: typeof UPGRADE_OUTPUT_VERSION;
  root: string;
  /** The Praxis version that wrote the project; null when the record does not say. */
  from: string | null;
  to: string;
  status: UpgradeStatus;
  layout: "current" | "1.x";
  fingerprints: "valid" | "missing" | "invalid";
  dryRun: boolean;
  /** Fingerprint-exact changes, applied (or, with --dry-run, that would be). Provenance files included. */
  applied: UpgradeChange[];
  /** What upgrade leaves for a person, with the reason. */
  manual: UpgradeManualItem[];
  /** The decision record appended (or that would be); null when none. */
  decisionRecord: string | null;
  layoutChange: LayoutChange | null;
  notes: string[];
  next: string[];
}

export interface UpgradeOptions {
  cwd?: string;
  dryRun?: boolean;
  /** 1.x layout only: generate the 2.0 project into this folder (relative to `base`). */
  out?: string;
  /** Where a relative --out resolves; the current folder by default. */
  base?: string;
  templatesRoot?: string;
  praxisVersion?: string;
}

/** upgrade was called in a way it cannot honour; exits with code 2. */
export class UpgradeUsageError extends Error {
  readonly exitCode = 2;
  constructor(message: string, readonly code: "usage" | "project_newer" = "usage") {
    super(message);
    this.name = "UpgradeUsageError";
  }
}

export async function runUpgrade(options: UpgradeOptions = {}): Promise<UpgradeReport> {
  const running = options.praxisVersion ?? praxisVersion();
  const project = await loadProject(path.resolve(options.cwd ?? process.cwd()), running);
  const from = project.writtenBy ?? null;
  if (from && compareVersions(from, running) > 0) {
    throw new UpgradeUsageError(
      `${project.root} was written by Praxis ${from}, newer than this Praxis (${running}). Upgrade with that version or a later one: npx praxiflow@${from} upgrade`,
      "project_newer",
    );
  }
  const templatesRoot = options.templatesRoot ?? defaultTemplatesRoot();
  const prints = await readFingerprints(project.root, project.record);
  const dryRun = options.dryRun === true;
  const layout = await legacyServerLayout(project);
  const base: Omit<UpgradeReport, "status" | "applied" | "manual" | "decisionRecord" | "layoutChange" | "notes" | "next"> = {
    ok: true,
    schemaVersion: UPGRADE_OUTPUT_VERSION,
    root: project.root,
    from,
    to: running,
    layout: layout ? "1.x" : "current",
    fingerprints: prints.status,
    dryRun,
  };
  if (layout) return legacyLayoutUpgrade(project, layout, base, prints.status === "valid" ? prints.fingerprints.files : undefined, options, running, templatesRoot);
  if (options.out !== undefined) {
    throw new UpgradeUsageError(
      `--out is for a project with the Praxis 1.x server layout, which upgrade does not restructure in place. ${project.root} has the layout this version writes, so it upgrades in place: praxiflow upgrade${dryRun ? " --dry-run" : ""}`,
    );
  }

  if (prints.status !== "valid") {
    const why = prints.status === "missing"
      ? `${project.root} has no ${FINGERPRINTS_FILE}`
      : `${prints.reason}`;
    return {
      ...base,
      status: "needs-fingerprints",
      applied: [],
      manual: [],
      decisionRecord: null,
      layoutChange: null,
      notes: [
        `${why}, so upgrade cannot tell the files Praxis wrote from the ones you changed, and changes nothing.`,
      ],
      next: [
        "praxiflow doctor --fix   (records fingerprints; files that differ from today's templates are recorded as of unknown origin)",
        "praxiflow upgrade",
      ],
    };
  }
  const recorded = prints.fingerprints.files;

  // A check newer than the project only warns there (passedDatabaseSeverity).
  const upgradedFrom = checksPassedDatabase(running) && !checksPassedDatabase(from ?? "1.0.0") ? from ?? "1.0.0" : undefined;
  const foundation = await composeFoundation(project.config, {
    templatesRoot,
    recordVersion: running,
    projectRoot: project.root,
    upgradedFrom,
  });
  try {
    const rewrites = await loadFrameworkRewrites(project.config, templatesRoot, foundation.modules);
    const current = await readTree(project.root, {
      gitignore: true,
      keep: new Set(foundation.tree.keys()),
      readContents: (file) => !isSecretFile(file),
    });
    const applied: UpgradeChange[] = [];
    const manual: UpgradeManualItem[] = [];
    const results = new Map<string, TreeFile | undefined>();
    const files: Record<string, string | null> = { ...recorded };
    let fingerprintsChanged = false;
    const decisionRecords = new Set(Object.keys(await recordedDecisions(project.root)));

    const terraform = hasTerraform(project.config);
    const heldInfrastructure = (file: string) => {
      if (!terraform || !INFRASTRUCTURE.test(file)) return false;
      manual.push({
        path: file,
        reason: "infrastructure",
        message: `Praxis ${running} writes it differently. Left as it is, because it may describe infrastructure that is running, and applying the new version could replace it.`,
      });
      return true;
    };

    const paths = [...new Set([...foundation.tree.keys(), ...current.keys()])].sort();
    for (const file of paths) {
      if (file === CONFIG_FILE || file === FINGERPRINTS_FILE) continue;
      // .env files hold secrets: never read, never written.
      if (isSecretFile(file)) continue;
      // On the exclude list: the project does without it, or keeps its own.
      if (project.excluded(file)) continue;
      const ours = current.get(file);
      const target = foundation.tree.get(file);
      if (!target && ours && isLockfile(file)) continue;
      // Later decision records are the project's history, not foundation.
      if (decisionRecords.has(file) && file !== FIRST_DECISION_FILE) continue;
      const known = Object.prototype.hasOwnProperty.call(recorded, file);
      const fingerprint = known ? recorded[file] : undefined;
      if (rewrites.same(file, ours, target)) {
        // Already what this version writes: its fingerprint follows it.
        if (target && ours && fingerprint !== null && fingerprint !== sha256(target.contents) && sameFile(ours, target)) {
          files[file] = sha256(target.contents);
          fingerprintsChanged = true;
        }
        continue;
      }
      if (rewrites.owns(file) && !target) continue;
      // The template is what Praxis wrote when the fingerprint was recorded:
      // any difference is the project's own change, with nothing to upgrade.
      const templateUnchanged = typeof fingerprint === "string" && target !== undefined && fingerprint === sha256(target.contents);
      if (target && ours) {
        if (typeof fingerprint === "string" && sha256(ours.contents) === fingerprint) {
          if (heldInfrastructure(file)) continue;
          const result = rewrites.carry(file, ours, target) ?? target;
          results.set(file, result);
          files[file] = sha256(target.contents);
          fingerprintsChanged = true;
          applied.push({ path: file, action: "update", reason: `As Praxis ${prints.fingerprints.praxisVersion} wrote it; takes the ${running} version.` });
        } else if (fingerprint === null) {
          manual.push({
            path: file,
            reason: "unknown-origin",
            message: `Its fingerprint was recorded as of unknown origin, so Praxis cannot tell whether it was edited. Compare it with the ${running} version (praxiflow diff) and merge by hand.`,
          });
        } else if (!known) {
          manual.push({
            path: file,
            reason: "added-by-project",
            message: `The project has its own file where Praxis ${running} now writes one. Compare the two (praxiflow diff) and merge by hand.`,
          });
        } else if (!templateUnchanged) {
          manual.push({
            path: file,
            reason: "edited",
            message: `Edited since Praxis wrote it, and Praxis ${running} writes it differently. praxiflow diff shows both changes; merge the template's by hand.`,
          });
        }
        continue;
      }
      if (target && !ours) {
        if (!known) {
          if (heldInfrastructure(file)) continue;
          results.set(file, target);
          files[file] = sha256(target.contents);
          fingerprintsChanged = true;
          applied.push({ path: file, action: "create", reason: `New in Praxis ${running}'s templates.` });
        } else if (!templateUnchanged && !rewrites.mayBeAbsent(file)) {
          manual.push({
            path: file,
            reason: "deleted",
            message: `Deleted from the project after Praxis wrote it, so it is not created again. Restore it from praxiflow diff if you need the ${running} version.`,
          });
        }
        continue;
      }
      // In the project, not in today's foundation.
      if (ours && known) {
        manual.push({
          path: file,
          reason: "removed-by-template",
          message: `Praxis ${running} no longer writes this file. Delete it if nothing uses it; upgrade never deletes a file.`,
        });
      }
    }

    const held = manual.filter((item) => item.reason === "infrastructure").length;
    const infrastructureNotes = held === 0 ? [] : [
      `${held} infrastructure file${held === 1 ? "" : "s"} (Terraform and the manifests that belong to it) differ${held === 1 ? "s" : ""} in Praxis ${running} and ${held === 1 ? "was" : "were"} left as ${held === 1 ? "it is" : "they are"}. If you have never applied the Terraform, take them all from a fresh copy: praxiflow --config ${CONFIG_FILE} --out <new folder>. If it is running, keep yours, and move single changes over only after reading terraform plan.`,
    ];

    const versionChanged = from !== running;
    const recordChanged = versionChanged || project.record.schemaVersion !== CURRENT_SCHEMA_VERSION || !Array.isArray(project.record.modules);
    if (applied.length === 0 && !recordChanged && !fingerprintsChanged) {
      return {
        ...base,
        status: "up-to-date",
        applied: [],
        manual,
        decisionRecord: null,
        layoutChange: null,
        notes: manual.length
          ? [`Nothing upgrade can apply: every file that differs from the ${running} foundation needs a person (listed under manual).`, ...infrastructureNotes]
          : [`The project is on the Praxis ${running} foundation.`],
        next: manual.length ? ["praxiflow diff   (the template's version of each file under manual)"] : [],
      };
    }

    // The decision record (spec 10.6): kept like 0001, appended to the history.
    let decisionRecord: string | null = null;
    if (existsSync(path.join(project.root, ...FIRST_DECISION_FILE.split("/")))) {
      const numbers = [...decisionRecords].map((file) => Number(DECISION_FILE.exec(file.slice(DECISIONS_DIRECTORY.length + 1))?.[1] ?? 0));
      const number = Math.max(1, ...numbers) + 1;
      decisionRecord = upgradeDecisionFile(number, running);
      const text = renderUpgradeDecision({ number, from, to: running, applied, manual, date: generationDate() });
      results.set(decisionRecord, { contents: Buffer.from(text), executable: false });
      files[decisionRecord] = sha256(text);
      applied.push({ path: decisionRecord, action: "create", reason: "The decision record of this upgrade." });
    }

    const fingerprintsText = serializeFingerprints({ praxisVersion: running, files });
    results.set(FINGERPRINTS_FILE, { contents: Buffer.from(fingerprintsText), executable: false });
    const record = upgradedRecord(project, project.config, running);
    record.fingerprints = fingerprintsDigest(fingerprintsText);
    results.set(CONFIG_FILE, { contents: Buffer.from(`${JSON.stringify(record, null, 2)}\n`), executable: false });
    applied.push(
      { path: CONFIG_FILE, action: "update", reason: `Records Praxis ${running}${project.record.schemaVersion !== CURRENT_SCHEMA_VERSION ? ", in schema version 4" : ""}.` },
      { path: FINGERPRINTS_FILE, action: "update", reason: "Follows the files upgrade wrote." },
    );
    applied.sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));

    if (!dryRun) await swapIntoProject(project.root, results, "upgrade");
    const notes: string[] = [...infrastructureNotes];
    if (upgradedFrom && results.get(ARCHITECTURE_RECORD_FILE)?.contents.includes('"upgradedFrom"')) {
      notes.push(`doctor --architecture now also finds the database used outside its data-access file. This project gets a warning for it, not an error, because ${ARCHITECTURE_RECORD_FILE} says "upgradedFrom": "${upgradedFrom}". Remove that line when there are no warnings left, and it fails from then on.`);
    }
    if (from === running) notes.push(`The project already records Praxis ${running}; upgrade brought the files Praxis owns in line with this build's templates.`);
    if (project.record.schemaVersion !== CURRENT_SCHEMA_VERSION) {
      notes.push(`${CONFIG_FILE} was in schema version ${String(project.record.schemaVersion)}; it is ${dryRun ? "to be " : ""}rewritten in schema version 4 with the same choices.`);
    }
    return {
      ...base,
      status: dryRun ? "dry-run" : "upgraded",
      applied,
      manual,
      decisionRecord,
      layoutChange: null,
      notes,
      next: [
        ...(dryRun ? ["praxiflow upgrade   (apply these changes)"] : []),
        ...(manual.length ? ["praxiflow diff   (the template's version of each file under manual)"] : []),
        ...(decisionRecord && !dryRun ? [`Write the reasons in ${decisionRecord}.`] : []),
        "praxiflow verify",
      ],
    };
  } finally {
    await foundation.dispose();
  }
}

/** The record after an upgrade: schema version 4, this version, today's modules; fields Praxis does not write are kept. */
function upgradedRecord(project: LoadedProject, config: PraxisConfig, running: string): Record<string, unknown> {
  const stored = project.record;
  if (stored.schemaVersion === CURRENT_SCHEMA_VERSION && Array.isArray(stored.modules)) {
    return { ...stored, $schema: configSchemaUrl(running), praxisVersion: running, modules: resolveModuleIds(config) };
  }
  return toConfigRecord(config, running);
}

/** docs/decisions/0003-upgrade-to-praxis-2-0-0.md */
export function upgradeDecisionFile(number: number, version: string): string {
  const slug = `upgrade-to-praxis-${version}`.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return `${DECISIONS_DIRECTORY}/${String(number).padStart(4, "0")}-${slug}.md`;
}

function renderUpgradeDecision(options: {
  number: number;
  from: string | null;
  to: string;
  date: string;
  applied: readonly UpgradeChange[];
  manual: readonly UpgradeManualItem[];
}): string {
  const number = String(options.number).padStart(4, "0");
  const code = (text: string) => `\`${text}\``;
  const list = (items: readonly string[]) => (items.length ? items.map((item) => `- ${item}`).join("\n") : "- none");
  return [
    `# ${number}. Upgrade to Praxis ${options.to}`,
    "",
    list(["Status: accepted", `Date: ${options.date}`, `Recorded by: Praxis ${options.to}, ${code("praxiflow upgrade")}`]),
    "",
    "## Context",
    "",
    `The project was written by ${options.from ? `Praxis ${options.from}` : "an unrecorded Praxis version"}. Praxis ${options.to} writes parts of its foundation differently.`,
    "",
    "## Decision",
    "",
    "Files still as Praxis wrote them take the new version; files new in the templates are added:",
    "",
    list(options.applied.map((change) => `${change.action === "create" ? "Added" : "Updated"}: ${code(change.path)}`)),
    "",
    "Left for a person, because the project changed them or they describe infrastructure that may be running:",
    "",
    list(options.manual.map((item) => `${code(item.path)} (${item.reason})`)),
    "",
    "## Reasons",
    "",
    "Not recorded by praxiflow upgrade. Write why the project takes this upgrade now, and how each file above was resolved.",
    "",
    "## Consequences",
    "",
    list([
      `${code("praxis.config.json")} and ${code("praxis.fingerprints.json")} record Praxis ${options.to}.`,
      `Check the project with ${code("praxiflow verify")}; ${code("praxiflow diff")} shows what is still different from the ${options.to} templates.`,
    ]),
    "",
  ].join("\n");
}

const LAYOUT_MESSAGES: Readonly<Record<"express" | "gin" | "django", string>> = {
  express:
    "Praxis 2.0 changed the Express layout: the helpers in src/lib/ became src/config (the only code that reads the environment), src/platform (logger, database, lifecycle, idempotency, locks) and src/http (router, middleware, errors, health), and features live in src/modules/<feature>/ with a public index.ts. 1.x projects are not restructured in place.",
  gin:
    "Praxis 2.0 changed the Gin layout: internal/httpserver became internal/http, the adapters (database, idempotency, locks, logger, lifecycle) moved under internal/platform, and features live in internal/modules/<feature>/. 1.x projects are not restructured in place.",
  django:
    "Praxis 2.0 changed the Django layout: the helpers in core/ moved into core/platform (logging, database, idempotency, locks, lifecycle) and core/http (middleware, errors, health, urls), settings are read only in core/config.py, and features live in modules/<feature>/. 1.x projects are not restructured in place.",
};

async function legacyLayoutUpgrade(
  project: LoadedProject,
  stack: "express" | "gin" | "django",
  base: Omit<UpgradeReport, "status" | "applied" | "manual" | "decisionRecord" | "layoutChange" | "notes" | "next">,
  recorded: Record<string, string | null> | undefined,
  options: UpgradeOptions,
  running: string,
  templatesRoot: string,
): Promise<UpgradeReport> {
  const where = options.base ?? process.cwd();
  const suggested = path.relative(where, path.join(path.dirname(project.root), `${project.config.name}-2`)) || `${project.config.name}-2`;
  const out = options.out === undefined ? null : path.resolve(where, options.out);
  const command = `praxiflow upgrade --out ${options.out ?? suggested}`;
  const prefix = stack === "express" && project.config.projectType === "fullstack" ? "backend/" : "";

  const foundation = await composeFoundation(project.config, { templatesRoot, recordVersion: running });
  let moves: LayoutMove[];
  try {
    const tree = await readTree(project.root, { gitignore: true, readContents: (file) => !isSecretFile(file) });
    moves = [];
    for (const [file, ours] of tree) {
      if (file === CONFIG_FILE || file === FINGERPRINTS_FILE || isLockfile(file) || isSecretFile(file)) continue;
      if (sameFile(ours, foundation.tree.get(file))) continue;
      const fingerprint = recorded && Object.prototype.hasOwnProperty.call(recorded, file) ? recorded[file] : undefined;
      // As Praxis 1.x wrote it: the 2.0 project brings its own version.
      if (typeof fingerprint === "string" && sha256(ours.contents) === fingerprint) continue;
      const origin: LayoutMove["origin"] = !recorded || fingerprint === null ? "unknown" : fingerprint === undefined ? "added" : "edited";
      moves.push({ path: file, origin, ...destinationFor(stack, prefix, file, foundation.tree.has(file)) });
    }
  } finally {
    await foundation.dispose();
  }

  const layoutChange: LayoutChange = { stack, message: LAYOUT_MESSAGES[stack], out, command, moves };
  const notes = [LAYOUT_MESSAGES[stack]];
  if (!recorded) {
    notes.push(`The project has no valid ${FINGERPRINTS_FILE}, so every file that differs from the 2.0 foundation is listed (origin unknown), including the ones Praxis 1.x wrote.`);
  }
  if (out === null) {
    return {
      ...base,
      status: "layout-changed",
      applied: [],
      manual: [],
      decisionRecord: null,
      layoutChange,
      notes,
      next: [
        `${command}   (generates a 2.0 project from the same configuration; nothing here changes)`,
        "Move each file under moves into the new project, then run praxiflow verify there.",
        `Or keep this layout with the version that wrote it: npx praxiflow@${project.writtenBy ?? "<that version>"} doctor`,
      ],
    };
  }
  if (existsSync(out)) {
    throw Object.assign(new Error(`${out} already exists. Choose a new folder for the 2.0 project: praxiflow upgrade --out <new folder>`), { name: "UpgradeDestinationError", exitCode: 4 });
  }
  const { createProject, planProject } = await import("../cli/project");
  const config = { ...project.config, installDependencies: false, initializeGit: false };
  const written = options.dryRun
    ? await planProject(config, { cwd: where, outDir: out, templatesRoot })
    : await createProject(config, { cwd: where, outDir: out, templatesRoot, childOutput: "stderr" });
  const relativeOut = path.relative(where, written.destination) || ".";
  notes.push(options.dryRun
    ? `Nothing was written (--dry-run). The 2.0 project would have ${written.files.length} files in ${relativeOut}.`
    : `Wrote a 2.0 project with ${written.files.length} files to ${relativeOut}, without installing dependencies or running git init. Nothing in ${project.root} changed.`);
  return {
    ...base,
    status: "generated",
    applied: [],
    manual: [],
    decisionRecord: null,
    layoutChange,
    notes,
    next: options.dryRun
      ? [`praxiflow upgrade --out ${options.out}   (write it)`]
      : [
        `cd ${relativeOut}`,
        "Move each file under moves into the new project (praxiflow explain <path> there says which layer it belongs to).",
        ...written.nextSteps.slice(1),
        "praxiflow verify",
      ],
  };
}

/** Where a 1.x file goes in the 2.0 layout. */
function destinationFor(stack: "express" | "gin" | "django", prefix: string, file: string, inFoundation: boolean): { to: string | null; note: string } {
  const keep = inFoundation
    ? { to: null, note: "The 2.0 project writes its own version of this file: carry your changes into it." }
    : { to: null, note: "Keeps its path if it still fits a layer; praxiflow explain <path> in the new project says where it belongs." };
  if (!file.startsWith(prefix)) return keep;
  const relative = file.slice(prefix.length);
  const ts = (name: string) => name.replace(/\.js$/, ".ts");
  const at = (to: string, note: string) => ({ to: `${prefix}${to}`, note });
  if (stack === "express") {
    const typescript = relative.endsWith(".js") ? " 2.0 server backends are TypeScript only." : "";
    if (/^src\/lib\/env\.(ts|js)$/.test(relative)) return at("src/config/index.ts", `Configuration: in 2.0 only src/config reads the environment.${typescript}`);
    if (/^src\/lib\/shutdown\.(ts|js)$/.test(relative)) return at("src/platform/lifecycle.ts", `The ordered startup and shutdown now live in the platform layer.${typescript}`);
    if (/^src\/lib\/prisma\.(ts|js)$/.test(relative)) return at("src/platform/database.ts", `The database client is a platform adapter.${typescript}`);
    let match = /^src\/lib\/(.+)$/.exec(relative);
    if (match) return at(`src/platform/${ts(match[1])}`, `Adapters live in the platform layer.${typescript}`);
    match = /^src\/auth\/(.+)$/.exec(relative);
    if (match) return at(`src/modules/auth/${ts(match[1])}`, `Authentication is a feature module with a public index.ts.${typescript}`);
    match = /^src\/routes\/([a-z][a-z0-9_-]*)\.(ts|js)$/.exec(relative);
    if (match) return at(`src/modules/${match[1].replace(/-/g, "_")}/routes.ts`, `Each feature module owns its routes; register it in src/http/router.ts at @praxis:routes (praxiflow add resource writes the whole module).${typescript}`);
    if (/^src\/server\.(ts|js)$/.test(relative)) {
      return { to: `${prefix}src/server.ts`, note: "The composition root. Routes move to src/http/router.ts (at @praxis:routes) or a feature module; startup and shutdown wiring stays here." };
    }
    match = /^src\/([a-z][a-z0-9_]*)\/(.+)$/.exec(relative);
    if (match && !["config", "platform", "http", "modules", "jobs"].includes(match[1])) {
      return at(`src/modules/${match[1]}/${ts(match[2])}`, `A feature folder: 2.0 keeps features in src/modules/<feature>/ with a public index.ts.${typescript}`);
    }
    return keep;
  }
  if (stack === "django") {
    const moved: Readonly<Record<string, [string, string]>> = {
      "core/logging.py": ["core/platform/logging.py", "Logging is a platform adapter."],
      "core/idempotency.py": ["core/platform/idempotency.py", "Idempotency is a platform adapter (finished in 2.0, on PostgreSQL)."],
      "core/locks.py": ["core/platform/locks.py", "Locks are a platform adapter."],
      "core/errors.py": ["core/http/errors.py", "The error envelope belongs to the HTTP layer."],
      "core/middleware.py": ["core/http/middleware.py", "Middleware belongs to the HTTP layer."],
      "core/views.py": ["core/http/health.py", "The health views are core/http/health.py."],
      "core/urls.py": ["core/http/urls.py", "Core routes belong to the HTTP layer."],
    };
    if (moved[relative]) return at(moved[relative][0], moved[relative][1]);
    const app = /^([a-z][a-z0-9_]*)\/(.+\.py)$/.exec(relative);
    if (app && !["config", "core", "modules", "tests", "docs", "openapi", "scripts"].includes(app[1])) {
      return at(`modules/${app[1]}/${app[2]}`, "A Django app: 2.0 keeps features in modules/<feature>/.");
    }
    return keep;
  }
  let match = /^internal\/httpserver\/(.+)$/.exec(relative);
  if (match) return at(`internal/http/${match[1]}`, "The HTTP layer (router, middleware, errors, health) is internal/http.");
  match = /^internal\/(database|idempotency|locks|logger|lifecycle)\/(.+)$/.exec(relative);
  if (match) return at(`internal/platform/${match[1]}/${match[2]}`, "Adapters live under internal/platform.");
  match = /^internal\/([a-z][a-z0-9_]*)\/(.+)$/.exec(relative);
  if (match && !["config", "http", "platform", "modules"].includes(match[1])) {
    return at(`internal/modules/${match[1]}/${match[2]}`, "A feature package: 2.0 keeps features in internal/modules/<feature>/.");
  }
  return keep;
}

export function formatUpgradeReport(report: UpgradeReport, options: { base?: string } = {}): string {
  const where = options.base ?? process.cwd();
  const shown = path.relative(where, report.root) || ".";
  const lines: string[] = [];
  const from = report.from ? `Praxis ${report.from}` : "an unrecorded Praxis version";
  const heading: Record<UpgradeStatus, string> = {
    "up-to-date": `praxiflow upgrade: ${shown} is up to date with Praxis ${report.to}.`,
    upgraded: `praxiflow upgrade: ${shown} from ${from} to Praxis ${report.to}.`,
    "dry-run": `praxiflow upgrade --dry-run: ${shown} from ${from} to Praxis ${report.to}. Nothing was written.`,
    "needs-fingerprints": `praxiflow upgrade: ${shown} cannot be upgraded safely yet.`,
    "layout-changed": `praxiflow upgrade: ${shown} has the Praxis 1.x ${{ express: "Express", gin: "Gin", django: "Django" }[report.layoutChange?.stack ?? "express"]} layout.`,
    generated: `praxiflow upgrade: a Praxis ${report.to} project for ${shown}${report.dryRun ? " (dry run)" : ""}.`,
  };
  lines.push(heading[report.status]);
  for (const note of report.notes) lines.push(`Note: ${note}`);
  const symbol = { create: "+", update: "~" } as const;
  if (report.applied.length) {
    lines.push("", report.dryRun ? "Would apply (each file is as Praxis wrote it, or new):" : "Applied (each file was as Praxis wrote it, or new):");
    for (const change of report.applied) lines.push(`  ${symbol[change.action]} ${change.path}`);
  }
  if (report.manual.length) {
    lines.push("", `For you to review (${report.manual.length}; upgrade left ${report.manual.length === 1 ? "it" : "them"} as ${report.manual.length === 1 ? "it is" : "they are"}):`);
    for (const item of report.manual) lines.push(`  ${item.path}  (${item.reason})`, `    ${item.message}`);
  }
  if (report.layoutChange) {
    const moves = report.layoutChange.moves;
    lines.push("", moves.length ? `Your files to move into the 2.0 layout (${moves.length}):` : "No files of your own to move: everything differs only as Praxis wrote it.");
    for (const move of moves) {
      lines.push(`  ${move.path}${move.to && move.to !== move.path ? ` -> ${move.to}` : ""}  (${move.origin})`, `    ${move.note}`);
    }
  }
  if (report.decisionRecord) lines.push("", `Decision record: ${report.decisionRecord}`);
  if (report.next.length) lines.push("", "Next:", ...report.next.map((step) => `  ${step}`));
  return lines.join("\n");
}
