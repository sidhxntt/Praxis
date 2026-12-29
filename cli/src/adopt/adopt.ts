import { stat } from "node:fs/promises";
import path from "node:path";
import { UsageError } from "../cli/terminal";
import type { FeatureStep } from "../cli/feature";
import { asConfigV4 } from "../config/resolver";
import type { PraxisConfig, PraxisConfigV4 } from "../config/schema";
import { prepareConfig } from "../cli/project";
import { Blocker, checkGit, detect, Detected } from "./detect";
import { FoundationPlan, LaterFile, planFoundation } from "./foundation";

/*
 * praxiflow adopt: brings an existing repository onto the Praxis architecture
 * in place (docs/superpowers/specs/2026-12-29-adopt-existing-project.md).
 * Praxis detects, writes files that do not exist yet and checks; the project's
 * agent does what needs judgement. Praxis never moves or rewrites the
 * project's code and never commits.
 */

export interface AdoptRequest {
  /** Only report: read the repository and write nothing. */
  check?: boolean;
  /** The project's folder. */
  project?: string;
}

export interface AdoptChanges {
  /** Files stage 2 adds. */
  files: string[];
  /** Packages stage 2 adds to package.json. */
  dependencies: string[];
  /** Packages the project has in another major version than Praxis's files are written for. */
  versions: FoundationPlan["versions"];
  /** Files later stages add or merge. */
  later: LaterFile[];
}

export interface AdoptReport {
  /** False when something blocks the adoption. */
  ok: boolean;
  action: "check";
  project: string;
  /** Why the repository cannot be adopted as it is. Empty when it can. */
  blockers: Blocker[];
  /** What was read from the repository; null when its stack is refused. */
  detected: Detected | null;
  /** The configuration the project would get; null when its stack is refused. */
  config: PraxisConfigV4 | null;
  changes: AdoptChanges | null;
  notes: string[];
  steps: FeatureStep[];
}

export interface AdoptOptions {
  cwd?: string;
  templatesRoot?: string;
}

/** What adopt knows before it does anything. */
export interface Assessment {
  root: string;
  report: AdoptReport;
  config?: PraxisConfig;
  plan?: FoundationPlan;
}

export async function runAdopt(request: AdoptRequest, options: AdoptOptions = {}): Promise<AdoptReport> {
  if (!request.check) throw new UsageError("praxiflow adopt needs --check in this version: it reports whether the repository can be adopted and what would change.");
  return (await assess(await projectRoot(request, options), options)).report;
}

export async function projectRoot(request: AdoptRequest, options: AdoptOptions): Promise<string> {
  const root = path.resolve(options.cwd ?? process.cwd(), request.project ?? ".");
  if (!(await stat(root).catch(() => undefined))?.isDirectory()) throw new UsageError(`${root} is not a folder. Give the project's folder with --project.`);
  return root;
}

/** Reads the repository and says whether it can be adopted. Writes nothing. */
export async function assess(root: string, options: AdoptOptions = {}): Promise<Assessment> {
  const { blockers, detected } = await detect(root);
  const report: AdoptReport = { ok: false, action: "check", project: root, blockers, detected, config: null, changes: null, notes: detected?.notes ?? [], steps: [] };
  // A refused stack is the whole answer: the branch and the tree do not matter then.
  if (!detected) return { root, report };
  blockers.push(...checkGit(root).blockers);
  const { config } = await prepareConfig({
    schemaVersion: 4,
    name: detected.name,
    shape: "backend",
    // The project's own sign-in stays its own code: "none" adds no Praxis module for it.
    backend: { architecture: "server", stack: "express", auth: { provider: "none" } },
    packageManager: detected.packageManager,
  });
  const plan = await planFoundation(root, config, detected, options.templatesRoot);
  report.ok = blockers.length === 0;
  report.config = asConfigV4(config);
  report.changes = { files: [...plan.files.keys()], dependencies: plan.dependencies, versions: plan.versions, later: plan.later };
  return { root, report, config, plan };
}

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** The report as text, for a person or an agent without --json. */
export function formatAdopt(report: AdoptReport): string {
  const { blockers, detected, changes } = report;
  const lines: string[] = [];
  if (detected) {
    const { versions, app } = detected;
    lines.push(
      `${report.project}: Express ${versions.express}, Prisma ${versions.prisma || "not used"}, TypeScript ${versions.typescript || "not used"}, ${detected.packageManager}`,
      `Starts from ${app.entry ?? "an entry file that was not found"}. ${plural(detected.routes.length, "route")} found by reading the code, ${plural(detected.migrations.length, "migration")}.`,
      "",
    );
  }
  if (blockers.length) {
    lines.push(`This repository cannot be adopted as it is (${plural(blockers.length, "reason")}):`);
    blockers.forEach((blocker, index) => {
      lines.push(`${index + 1}. ${blocker.file ? `${blocker.file}${blocker.line ? `:${blocker.line}` : ""}: ` : ""}${blocker.message}`, `   ${blocker.fix}`);
    });
  } else {
    lines.push("This repository can be adopted.");
  }
  if (changes && report.ok) {
    lines.push("", `Praxis would add ${plural(changes.files.length, "file")} that nothing runs yet:`, ...changes.files.map((file) => `  ${file}`));
    if (changes.dependencies.length) lines.push(`and to package.json: ${changes.dependencies.join(", ")}`);
    for (const item of changes.versions) lines.push(`  ${item.name} is ${item.project} here; the files are written for ${item.praxis}.`);
    const merged = changes.later.filter((item) => item.reason.startsWith("the project has its own"));
    lines.push("", `Later stages add or merge ${plural(changes.later.length, "more file")}${merged.length ? `; the project has its own ${merged.map((item) => item.path).join(", ")}` : ""}.`);
  }
  if (report.notes.length) lines.push("", ...report.notes.map((note) => `Note: ${note}`));
  lines.push("", "Nothing was written.");
  return lines.join("\n");
}
