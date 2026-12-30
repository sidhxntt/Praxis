import { existsSync, realpathSync } from "node:fs";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import type { z } from "zod";
import { UsageError } from "../cli/terminal";
import { sha256 } from "../lifecycle/fingerprints";
import type { TreeFile } from "../lifecycle/tree";
import type { Finding } from "../verify/types";
import { behaviourFiles, behaviourFindings, changedTests, isTest } from "./behaviour";
import { handOver, ownFormat, undecided, verifyCopy } from "./handover";
import type { LogicReport } from "./logic";
import { adoptable, entryFor } from "./registry";
import { ADOPTION_FILE, AdoptionState, AdoptStack, ANSWERS_FILE, ConfigLike, commonState, Detected, finding, FoundationPlan, StageRun } from "./stack";

/*
 * praxis.adoption.json, and the checks praxiflow adopt --next makes before the
 * next stage: what is the same for every stack here, the rest by the stack.
 * Every command of the project runs in a copy, so a check changes nothing.
 */

export const serializeState = (state: AdoptionState): string => `${JSON.stringify(state, null, 2)}\n`;

/** The state, and the stack its configuration is for, whose fields it was checked with. */
export async function readState(root: string): Promise<{ state: AdoptionState; stack: AdoptStack }> {
  let text: string;
  try {
    text = await readFile(path.join(root, ADOPTION_FILE), "utf8");
  } catch {
    throw new UsageError(`No adoption has started in ${root}: there is no ${ADOPTION_FILE}. Run praxiflow adopt --check, then praxiflow adopt.`);
  }
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    throw new UsageError(`${ADOPTION_FILE} is not valid JSON: ${(error as Error).message}`);
  }
  const invalid = (issues: ReadonlyArray<Pick<z.core.$ZodIssue, "path" | "message">>) =>
    new UsageError(`${ADOPTION_FILE} is not valid:\n${issues.map((issue) => `- ${issue.path.join(".") || "(file)"}: ${issue.message}`).join("\n")}`);
  const entry = entryFor((value as { config?: ConfigLike } | null)?.config);
  if (!entry) {
    const { error } = commonState.safeParse(value);
    throw invalid(error?.issues ?? [{ path: ["config"], message: `it describes no stack this version of Praxis adopts (${adoptable("and")})` }]);
  }
  const stack = await entry.load();
  const parsed = stack.state.safeParse(value);
  if (!parsed.success) throw invalid(parsed.error.issues);
  stack.checkState(parsed.data);
  return { state: parsed.data, stack };
}

/* ------------------------------------------------------------ the checks */

export interface StageResult extends StageRun {
  /** Hashes of the behaviour tests that ran. */
  behaviour: Record<string, string>;
  /** Stage 3: the records and agent files, as they passed in the copy. */
  records: Map<string, TreeFile>;
  /** Stages 3 and 4, once they pass: what differs from the old code. For reading; it stops nothing. */
  logic?: LogicReport;
}

export interface StageOptions {
  stack: AdoptStack;
  detected: Detected;
  /** What Praxis writes for the project. */
  plan: FoundationPlan;
  /** Told what is happening, one line at a time; a check takes minutes. */
  progress?: (text: string) => void;
  templatesRoot?: string;
}

/** Runs the checks of the stage the adoption is in. */
export async function checkStage(root: string, state: AdoptionState, { stack, detected, plan, progress = () => undefined, templatesRoot }: StageOptions): Promise<StageResult> {
  const files = await behaviourFiles(root);
  const findings = state.stage === "behaviour" ? behaviourFindings(files) : changedTests(files, state, stack.formatter);
  const recorded = state.stage === "behaviour" ? undefined : await recordedAnswers(root, state, findings);
  if (state.stage === "foundation") {
    for (const file of state.foundation ?? []) if (!existsSync(path.join(root, file))) findings.push(finding("foundation-missing", "Stage 2 added this file and it is gone.", "Restore it from the commit that added it.", file));
  }
  findings.push(...(await stack.inspect(root, state, plan)), ...stack.frozen(root, state));
  if (state.stage === "handover") findings.push(...(await undecided(root, state)));
  const result: StageResult = { findings, coverage: [], records: new Map(), behaviour: Object.fromEntries([...files].map(([file, text]) => [file, sha256(text)])) };
  // Nothing below is worth its minutes while one of these is wrong.
  if (findings.length > 0) return result;
  const outcome = await stack.run({ root, state, detected, plan, tests: [...files.keys()].filter(isTest), recorded, progress }, async (copy) => {
    if (state.stage === "behaviour" || state.stage === "foundation") return [];
    if (state.stage === "move") {
      progress("Comparing the functions with the old code");
      result.logic = await stack.compare(root, state, plan.tree);
      progress("Checking the copy as a Praxis project");
      result.records = await handOver(copy, state, templatesRoot, await stack.commands(root, state), result.logic);
      return [...(await stack.anchors(copy)), ...ownFormat(await verifyCopy(copy, true, progress, stack.unconfigured), result.records, stack.formatter)];
    }
    await rm(path.join(copy, ANSWERS_FILE), { force: true });
    progress("Running praxiflow verify in full");
    const found = await verifyCopy(copy, false, progress, stack.unconfigured);
    if (found.length === 0) found.push(...(await tryGenerators(stack, copy, progress)));
    if (found.length === 0) result.logic = await stack.compare(root, state, plan.tree);
    return found;
  });
  return Object.assign(result, outcome);
}

/** New features and new code in every old one, in the copy, and everything still passes. */
async function tryGenerators(stack: AdoptStack, copy: string, progress: (text: string) => void): Promise<Finding[]> {
  progress("Trying the generators");
  const { named, findings } = await stack.generate(copy);
  if (findings.length) return findings;
  return (await verifyCopy(copy, true, progress, stack.unconfigured)).map((item) => ({ ...item, message: `After ${named}, in the copy: ${item.message}`, fix: `A generator wrote this in a copy, so correct what it meets there: the project's own code, tests or settings. ${item.fix}` }));
}

/** What the old code did, as stage 1 recorded it. */
async function recordedAnswers(root: string, state: AdoptionState, findings: Finding[]): Promise<string | undefined> {
  const text = await readFile(path.join(root, ANSWERS_FILE), "utf8").catch(() => undefined);
  if (text !== undefined && sha256(text) === state.answers) return text;
  findings.push(finding("answers-changed", text === undefined ? "The record of what the old code answers is gone." : "The record of what the old code answers was changed after stage 1.", `Restore it from the commit after stage 1: git checkout <commit> -- ${ANSWERS_FILE}. To accept a change, use "accepted" in ${ADOPTION_FILE}.`, ANSWERS_FILE));
  return undefined;
}

/** Refuses a target whose folder is a link out of the project, or that exists after all. */
export function assertNew(root: string, files: Iterable<string>): void {
  const base = realpathSync(root);
  for (const file of files) {
    if (existsSync(path.join(root, file))) throw new UsageError(`${file} exists, though Git does not list it. Move it away, then run praxiflow adopt --next again. Nothing was written.`);
    let parent = path.dirname(path.join(root, file));
    while (!existsSync(parent)) parent = path.dirname(parent);
    const relative = path.relative(base, realpathSync(parent));
    if (relative === ".." || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) throw new UsageError(`${parent} links to a folder outside the project, so ${file} was not written. Nothing was written.`);
  }
}
