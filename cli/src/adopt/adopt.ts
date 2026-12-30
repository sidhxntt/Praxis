import { existsSync } from "node:fs";
import { rm, stat, writeFile } from "node:fs/promises";
import path from "node:path";
import { UsageError } from "../cli/terminal";
import type { FeatureStep } from "../cli/feature";
import { readConfigFile } from "../config/load";
import { praxisVersion } from "../config/record";
import { asConfigV4 } from "../config/resolver";
import { PraxisConfig, PraxisConfigV4, validateConfig } from "../config/schema";
import { prepareConfig } from "../cli/project";
import { swapIntoProject } from "../lifecycle/add";
import { sha256 } from "../lifecycle/fingerprints";
import type { TreeFile } from "../lifecycle/tree";
import type { Finding } from "../verify/types";
import { ANSWERS_FILE, matchingOf, serializeAnswers } from "./answers";
import { ADOPTION_FILE, Blocker, checkGit, detect, Detected, git, sameName } from "./detect";
import { FoundationPlan, LaterFile, planFoundation } from "./foundation";
import { apiPrefixFor, finishedSteps, handoverSteps, moveSteps, proposedExclude, referenceFolder, writeReference } from "./handover";
import { LogicReport, logicSummary, logicText } from "./logic";
import {
  AdoptionState, assertNew, behaviourSteps, changedCommands, checkStage, Coverage, foundationSteps, newState, readState, serializeState, StageId, STAGES, startedWith, unrecordedLogic,
} from "./stages";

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
  /** Check the current stage and, when it passes, go to the next. */
  next?: boolean;
  /** A configuration file to use instead of the proposed one. */
  config?: string;
  /** The project's folder. */
  project?: string;
}

export interface AdoptChanges {
  /** Files stage 2 adds. */
  files: string[];
  /** Packages stage 2 adds to package.json. */
  dependencies: string[];
  /** Packages the project has in another major version than Praxis's files are written for. */
  versions: string[];
  /** Files later stages add or merge. */
  later: LaterFile[];
}

export interface AdoptReport {
  /** False when something blocks the adoption or a check found a problem. */
  ok: boolean;
  action: "check" | "start" | "next";
  project: string;
  /** The stage the adoption is in now; null before it starts. */
  stage: StageId | null;
  /** Why the repository cannot be adopted as it is. Empty when it can. */
  blockers: Blocker[];
  /** next: what the checks of the stage found. */
  findings: Finding[];
  /** next, in stage 1: the answers the behaviour tests saw, by route. */
  coverage: Coverage[];
  /** next, when stage 3 or 4 passes: the code that is not what it was, for a person to read. */
  logic: LogicReport | null;
  /** What was read from the repository; null when its stack is refused. */
  detected: Detected | null;
  /** The configuration the project would get; null when its stack is refused. */
  config: PraxisConfigV4 | null;
  changes: AdoptChanges | null;
  /** Files written or changed by this run. */
  files: string[];
  notes: string[];
  steps: FeatureStep[];
}

export interface AdoptOptions {
  cwd?: string;
  templatesRoot?: string;
  /** Told what is happening while the checks of a stage run. */
  progress?: (text: string) => void;
}

/** What adopt knows before it does anything. */
interface Assessment {
  report: AdoptReport;
  config?: PraxisConfig;
  plan?: FoundationPlan;
}

export async function runAdopt(request: AdoptRequest, options: AdoptOptions = {}): Promise<AdoptReport> {
  if (request.check && request.next) throw new UsageError("Give --check or --next, not both: --check only reports, --next checks the current stage and goes on.");
  if (request.next && request.config) throw new UsageError(`--config is for starting an adoption. The one that has started keeps its configuration in ${ADOPTION_FILE}.`);
  const root = await projectRoot(request, options);
  if (request.next) return next(root, options);
  const file = request.config === undefined ? undefined : path.resolve(options.cwd ?? process.cwd(), request.config);
  const assessment = await assess(root, options, file);
  return request.check ? assessment.report : start(root, assessment);
}

async function projectRoot(request: AdoptRequest, options: AdoptOptions): Promise<string> {
  const root = path.resolve(options.cwd ?? process.cwd(), request.project ?? ".");
  if (!(await stat(root).catch(() => undefined))?.isDirectory()) throw new UsageError(`${root} is not a folder. Give the project's folder with --project.`);
  return root;
}

const emptyReport = (project: string): AdoptReport => ({
  ok: false, action: "check", project, stage: null, blockers: [], findings: [], coverage: [], logic: null, detected: null, config: null, changes: null, files: [], notes: [], steps: [],
});

/** Reads the repository and says whether it can be adopted. Writes nothing. */
async function assess(root: string, options: AdoptOptions, configFile?: string): Promise<Assessment> {
  const { blockers, detected, notes } = await detect(root);
  const report: AdoptReport = { ...emptyReport(root), blockers, detected, notes };
  // A refused stack is the whole answer: the branch and the tree do not matter then.
  if (!detected) return { report };
  if (existsSync(path.join(root, ADOPTION_FILE))) {
    blockers.push({ code: "adoption-started", file: ADOPTION_FILE, message: "An adoption has started here already.", fix: "Go on with it: praxiflow adopt --next. To start again, go back to the commit before it, or delete the branch." });
  }
  const at = checkGit(root);
  blockers.push(...at.blockers);
  notes.push(...at.notes);
  const config = configFile ? await givenConfig(configFile, detected) : (await prepareConfig({
    schemaVersion: 4,
    name: detected.name,
    shape: "backend",
    // The project's own sign-in stays its own code: "none" adds no Praxis module for it.
    backend: { architecture: "server", stack: "express", auth: { provider: "none" } },
    packageManager: detected.packageManager,
  })).config;
  const namesakes = sameName(root, config.name);
  if (namesakes.length) notes.push(`The Praxis project in ${namesakes.join(", ")} is called ${config.name} too, and praxiflow verify names its containers after the project. Give this one another name with --config.`);
  const plan = await planFoundation(root, config, detected, { apiPrefix: apiPrefixFor(detected.routes) }, options.templatesRoot);
  report.ok = blockers.length === 0;
  report.config = asConfigV4(config);
  report.changes = changesOf(plan);
  return { report, config, plan };
}

/** A configuration file for the adoption. It may name the project; what it adds comes after the adoption, with praxiflow add. */
async function givenConfig(file: string, detected: Detected): Promise<PraxisConfig> {
  const { config, configV4 } = await readConfigFile(file);
  const { shape, backend } = configV4;
  if (shape !== "backend" || backend?.architecture !== "server" || backend.stack !== "express") {
    throw new UsageError(`${file} does not describe an Express backend, which is what this release adopts: shape "backend", backend.stack "express".`);
  }
  if (backend.auth.provider !== "none" || backend.capabilities.resolved.length || backend.infrastructure.kubernetes || backend.infrastructure.terraform || backend.deployment.length) {
    throw new UsageError(`${file} adds sign-in, capabilities, infrastructure or deployment files. Adopt the project as it is first (auth.provider "none" and nothing requested), then add them with praxiflow add.`);
  }
  if (configV4.packageManager !== detected.packageManager) throw new UsageError(`${file} says ${configV4.packageManager}, but the project's lockfile is ${detected.packageManager}'s.`);
  return config;
}

/** praxiflow adopt: writes praxis.adoption.json and nothing else. */
async function start(root: string, { report, config }: Assessment): Promise<AdoptReport> {
  report.action = "start";
  if (!report.ok) return report;
  const { state: at } = checkGit(root);
  const state = newState(report.detected!, asConfigV4(config!), at!.commit, praxisVersion());
  await writeFile(path.join(root, ADOPTION_FILE), serializeState(state), { flag: "wx" });
  return { ...report, stage: "behaviour", files: [ADOPTION_FILE], steps: behaviourSteps(state) };
}

/** praxiflow adopt --next: checks the stage and, when it passes, writes what the next one starts from. */
async function next(root: string, options: AdoptOptions): Promise<AdoptReport> {
  const state = await readState(root);
  if (state.praxisVersion !== praxisVersion()) {
    throw new UsageError(`This adoption started with praxiflow ${state.praxisVersion}, and this is ${praxisVersion()}. Go on with the version that started it: npx praxiflow@${state.praxisVersion} adopt --next`);
  }
  const { blockers: found, detected } = await detect(root);
  // From stage 2 on that table is the one Praxis's own migration creates, and in stage 4 the records are there.
  const expected = { behaviour: "", foundation: "idempotency-table", move: "idempotency-table", handover: "idempotency-table already-praxis" }[state.stage];
  const blockers = found.filter((blocker) => !expected.split(" ").includes(blocker.code));
  blockers.push(...checkGit(root).blockers);
  if (!git(root, "merge-base", "--is-ancestor", state.startCommit, "HEAD").ok) {
    blockers.push({ code: "start-commit", file: ADOPTION_FILE, message: `The commit the adoption started from, ${state.startCommit.slice(0, 12)}, is not part of this branch's history.`, fix: "Switch to the branch the adoption is on. After a rebase or a squash merge, set startCommit to the last commit before the adoption." });
  }
  if (detected && (state.folder ?? null) !== detected.folder) {
    blockers.push({ code: "folder-moved", file: ADOPTION_FILE, message: `The adoption started in ${state.folder ? `${state.folder}/` : "the repository's root"} and the project is now in ${detected.folder ? `${detected.folder}/` : "the repository's root"}, so it cannot be compared with the commit it started from.`, fix: "Move it back, finish the adoption, then move it as a change of its own." });
  }
  const report: AdoptReport = { ...emptyReport(root), action: "next", stage: state.stage, blockers, detected };
  if (blockers.length || !detected) return report;

  const config = validateConfig(state.config);
  const plan = await planFoundation(root, config, detected, state, options.templatesRoot);
  report.config = asConfigV4(config);
  const { findings, coverage, behaviour, records, answers, logic } = await checkStage(root, state, detected.packageManager, { progress: options.progress, plan, templatesRoot: options.templatesRoot });
  Object.assign(report, { findings, coverage });
  if (findings.length) {
    // The folder is in the system's temporary files, which may have been cleared.
    if ((state.stage === "move" || (state.stage === "handover" && state.folder)) && !existsSync(referenceFolder(root))) await writeReference(root, state, options.templatesRoot);
    if (state.stage === "move") report.notes = [`What Praxis writes for a new project, to copy from: ${referenceFolder(root)}`];
    return report;
  }

  report.logic = logic ?? null;

  const writes = new Map<string, TreeFile | undefined>();
  let moved: AdoptionState | undefined;
  switch (state.stage) {
    case "behaviour": {
      const recorded = serializeAnswers(answers!);
      moved = { ...state, stage: "foundation", behaviour, answers: sha256(recorded), matching: matchingOf(answers!), started: startedWith(state), foundation: [...plan.files.keys()] };
      assertNew(root, [...plan.files.keys(), ANSWERS_FILE]);
      writes.set(ANSWERS_FILE, { contents: Buffer.from(recorded), executable: false });
      for (const [file, contents] of plan.files) writes.set(file, contents);
      if (plan.packageJson) writes.set("package.json", plan.packageJson);
      report.changes = changesOf(plan);
      report.steps = foundationSteps(moved, plan, detected.packageManager);
      break;
    }
    case "foundation":
      moved = { ...state, stage: "move", exclude: [...new Set([...state.exclude, ...proposedExclude(detected, plan.tree)])] };
      report.steps = moveSteps(moved, await writeReference(root, moved, options.templatesRoot), detected);
      break;
    case "move":
      moved = { ...state, stage: "handover" };
      assertNew(root, records.keys());
      for (const [file, contents] of records) writes.set(file, contents);
      if (moved.folder && !existsSync(referenceFolder(root))) await writeReference(root, moved, options.templatesRoot);
      report.steps = handoverSteps(moved, await changedCommands(root, state), { reference: referenceFolder(root), detected, foundation: plan.tree }, logic);
      break;
    case "handover":
      report.steps = finishedSteps(await unrecordedLogic(root, logic!));
      writes.set(ANSWERS_FILE, undefined);
      await rm(referenceFolder(root), { recursive: true, force: true });
  }
  writes.set(ADOPTION_FILE, moved && { contents: Buffer.from(serializeState(moved)), executable: false });
  // All of them or none: an interruption waits until the files are in place.
  await swapIntoProject(root, writes, "adopt");
  return { ...report, ok: true, stage: moved?.stage ?? null, files: [...writes.keys()].sort() };
}

const changesOf = (plan: FoundationPlan): AdoptChanges => ({ files: [...plan.files.keys()], dependencies: plan.dependencies, versions: plan.versions, later: plan.later });

/** What --next writes when the stage passes, so that nobody is surprised by it. */
const WRITES: Readonly<Record<StageId, string>> = {
  behaviour: `the files of stage 2, the packages they need in package.json, ${ANSWERS_FILE} and ${ADOPTION_FILE}`,
  foundation: `${ADOPTION_FILE}, and the reference folder outside the project`,
  move: `the Praxis records and agent files, the decision records and ${ADOPTION_FILE}`,
  handover: `nothing new, and removes ${ADOPTION_FILE} and ${ANSWERS_FILE}`,
};

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** The report as text, for a person or an agent without --json. */
export function formatAdopt(report: AdoptReport): string {
  const { action, blockers, detected, changes, findings } = report;
  const stage = report.stage && STAGES[report.stage];
  const lines: string[] = [];
  if (detected && action !== "next") {
    const { versions, app } = detected;
    lines.push(
      `${report.project}: Express ${versions.express}, Prisma ${versions.prisma || "not used"}, TypeScript ${versions.typescript || "not used"}, ${detected.packageManager}`,
      `Starts from ${app.entry ?? "an entry file that was not found"}. ${plural(detected.routes.length, "route")} found by reading the code, ${plural(detected.migrations.length, "migration")}.`,
      "",
    );
  }
  if (blockers.length) {
    lines.push(action === "next" ? `The adoption cannot go on yet (${plural(blockers.length, "reason")}):` : `This ${detected?.folder ? "folder" : "repository"} cannot be adopted as it is (${plural(blockers.length, "reason")}):`);
    blockers.forEach((blocker, index) => {
      lines.push(`${index + 1}. ${blocker.file ? `${blocker.file}${blocker.line ? `:${blocker.line}` : ""}: ` : ""}${blocker.message}`, `   ${blocker.fix}`);
    });
  } else if (action === "check") {
    lines.push(`This ${detected?.folder ? "folder" : "repository"} can be adopted.`);
  } else if (!report.ok) {
    lines.push(`${stage}: ${plural(findings.length, "problem")}`);
    for (const item of findings) {
      lines.push("", `${item.file ? `${item.file}${item.line ? `:${item.line}` : ""}` : "project"}  ${item.rule}`, ...item.message.split("\n").map((line) => `  ${line}`), `  Fix: ${item.fix}`);
    }
  } else {
    lines.push(action === "start" ? "The adoption has started." : stage ? "The stage passed." : "The adoption is finished.", ...report.files.map((file) => `  ${stage || (file !== ADOPTION_FILE && file !== ANSWERS_FILE) ? "wrote" : "removed"} ${file}`));
  }
  if (report.coverage.length) lines.push("", "Answers the behaviour tests saw:", ...report.coverage.map((item) => `  ${item.method} ${item.path}: ${item.statuses.join(", ") || "none"}`));
  if (report.logic) {
    const { functions } = report.logic;
    lines.push("", `The code beside the old code. ${logicSummary(report.logic)}${functions.length ? " Show the person this list:" : ""}`, ...logicText(report.logic));
  }
  if (changes && report.ok && action === "check") {
    lines.push("", `Praxis would add ${plural(changes.files.length, "file")} that nothing runs yet:`, ...changes.files.map((file) => `  ${file}`));
    if (changes.dependencies.length) lines.push(`and to package.json: ${changes.dependencies.join(", ")}`);
    if (changes.versions.length) lines.push(`Another major version here: ${changes.versions.join(", ")}`);
    const merged = changes.later.filter((item) => item.reason.startsWith("the project has its own"));
    lines.push("", `Later stages add or merge ${plural(changes.later.length, "more file")}${merged.length ? `; the project has its own ${merged.map((item) => item.path).join(", ")}` : ""}.`);
  }
  if (report.notes.length) lines.push("", ...report.notes.map((note) => `Note: ${note}`));
  if (report.steps.length) {
    lines.push("", `${stage ? `${stage}. ` : ""}Now do these:`);
    report.steps.forEach((step, index) => {
      lines.push(`${index + 1}. ${step.file ? `${step.file}: ` : ""}${step.do}`);
      if (step.code) lines.push(...step.code.split("\n").map((line) => (line ? `     ${line}` : "")));
    });
  }
  if (action === "next" && !report.ok && report.stage && blockers.length === 0) lines.push("", `Nothing was changed: the checks ran in a copy. When the stage passes, adopt writes ${WRITES[report.stage]}.`);
  else if (report.files.length === 0) lines.push("", action === "check" && report.ok ? `Nothing was written. Start with: praxiflow adopt${detected?.folder ? ` --project ${detected.folder}` : ""}` : "Nothing was written.");
  return lines.join("\n");
}
