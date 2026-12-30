import { existsSync, realpathSync } from "node:fs";
import { chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { praxisVersion } from "../config/record";
import { PraxisConfig, validateConfig } from "../config/schema";
import { ARCHITECTURE_RECORD_FILE, DECISIONS_DIRECTORY, FIRST_DECISION_FILE } from "../foundation";
import { generationDate, recordedDecisions } from "../generator/foundation";
import { FINGERPRINTS_FILE, fingerprintsDigest, fingerprintTree, serializeFingerprints, sha256 } from "../lifecycle/fingerprints";
import { CONFIG_FILE } from "../lifecycle/project";
import { createPathMatcher, TreeFile } from "../lifecycle/tree";
import { loadVerifyProject } from "../verify/project";
import { runVerify } from "../verify/runner";
import type { Finding } from "../verify/types";
import { acceptedLine } from "./answers";
import { composeServed, isRecordFile } from "./foundation";
import { logicMarkdown, LogicReport, logicSummary } from "./logic";
import { stackFor } from "./registry";
import { defaultBranch, git } from "./repository";
import { ADOPTION_FILE, AdoptionState, AdoptStack, ANSWERS_FILE, ChangedCommand, Decision, finding } from "./stack";
import { commandLine, LOGIC_SECTION } from "./steps";

/*
 * Stages 3 and 4: the project becomes a Praxis project. The records and the
 * agent files are first written to the copy the checks run in, so praxiflow
 * verify, doctor and the generators judge the project exactly as they will
 * once they are in place; they reach the project itself only when it passes.
 */

const configOf = (state: AdoptionState): PraxisConfig => validateConfig({ ...state.config, ...(state.exclude.length ? { exclude: state.exclude } : {}) });

async function writeTree(root: string, files: ReadonlyMap<string, TreeFile>): Promise<void> {
  for (const [file, { contents, executable }] of files) {
    const target = path.join(root, file);
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, contents);
    if (executable) await chmod(target, 0o755);
  }
}

/** Where the files Praxis writes for a new project are, for the agent to read and copy from. */
export const referenceFolder = (root: string): string => path.join(os.tmpdir(), `praxis-adopt-reference-${sha256(realpathSync(root)).slice(0, 10)}`);

/** Writes them, with one generated module as the example of how a feature is laid out. */
export async function writeReference(root: string, state: AdoptionState, templatesRoot?: string): Promise<string> {
  const target = referenceFolder(root);
  const { reference } = await stackFor(state.config);
  const tree = await composeServed(configOf({ ...state, exclude: [] }), state, undefined, templatesRoot);
  await rm(target, { recursive: true, force: true });
  const served = await reference.adjust(tree, state);
  await writeTree(target, state.folder ? new Map([...served].filter(([file]) => !file.startsWith(".github/"))) : served);
  if (state.folder) await writeTree(target, reference.repository(tree, state.folder, defaultBranch(root) ?? "main"));
  await reference.example(target);
  return target;
}

/**
 * Makes the copy a Praxis project: the configuration, the architecture record,
 * the fingerprints, the agent files and a decision record. Fingerprints say
 * what this version writes, as for a generated project, so the project's own
 * files count as edited and no later upgrade overwrites them. Returns what it
 * wrote, for the project itself.
 */
export async function handOver(copy: string, state: AdoptionState, templatesRoot?: string, commands: readonly ChangedCommand[] = [], logic?: LogicReport): Promise<Map<string, TreeFile>> {
  const written = new Map<string, TreeFile>();
  const stack = await stackFor(state.config);
  const text = (contents: string): TreeFile => ({ contents: Buffer.from(contents), executable: false });
  for (const file of [ADOPTION_FILE, ANSWERS_FILE]) await rm(path.join(copy, file), { force: true });
  const numbers = Object.keys(await recordedDecisions(copy)).map((file) => Number(/(\d{4})-[^/]*$/.exec(file)?.[1] ?? 0));
  const decision = `${DECISIONS_DIRECTORY}/${String(Math.max(1, ...numbers) + 1).padStart(4, "0")}-adopt-praxis.md`;
  written.set(decision, text(decisionRecord(decision, state, stack.decision(state), commands, logic)));
  await writeTree(copy, written);

  const tree = new Map(await composeServed(configOf(state), state, copy, templatesRoot));
  const first = tree.get(FIRST_DECISION_FILE);
  if (first) tree.set(FIRST_DECISION_FILE, text(foundNotChosen(first.contents.toString("utf8"))));
  const excluded = createPathMatcher(state.exclude);
  for (const [file, contents] of tree) {
    if (file === ARCHITECTURE_RECORD_FILE || (isRecordFile(file) && !excluded(file) && !existsSync(path.join(copy, file)))) written.set(file, contents);
  }
  const prints = Object.fromEntries(Object.entries(fingerprintTree(tree)).filter(([file]) => !excluded(file)));
  const fingerprints = serializeFingerprints({ praxisVersion: praxisVersion(), files: prints });
  const record = JSON.parse(tree.get(CONFIG_FILE)!.contents.toString("utf8")) as Record<string, unknown>;
  written.set(FINGERPRINTS_FILE, text(fingerprints));
  written.set(CONFIG_FILE, text(`${JSON.stringify({ ...record, fingerprints: fingerprintsDigest(fingerprints) }, null, 2)}\n`));
  await writeTree(copy, written);
  return written;
}

/** The first decision record, which gives the reasons for a new project: here nothing was chosen, and there may be a sign-in Praxis does not know. */
const foundNotChosen = (record: string): string => record
  .replace(", at generation", ", when the project was adopted")
  .replace(/Chosen at generation \(/g, "What the project had when it was adopted (")
  .replace(/^\| No authentication \|.*$/m, "| No Praxis module for signing in | A sign-in the project has is its own code, which Praxis does not know |");

/** praxiflow verify on the copy. Everything it says must be dealt with, notes included: an adoption ends without exceptions. `unconfigured`: see AdoptStack. */
export async function verifyCopy(copy: string, fast: boolean, progress: (text: string) => void, unconfigured: readonly string[] = []): Promise<Finding[]> {
  const { report } = await runVerify({
    project: loadVerifyProject(copy),
    fast,
    praxisVersion: praxisVersion(),
    // In CI, and with this variable, verify uses a database it was given. An adoption gives it none.
    env: { ...process.env, CI: undefined, PRAXIS_VERIFY_DATABASE_URL: undefined },
    listener: { stepFinished: (step, result) => progress(`  verify: ${step.title}${result.ok ? "" : ": failed"}`) },
  });
  return report.steps.flatMap((step) => step.findings.filter((item) => !(item.rule === "verify/not-configured" && unconfigured.includes(step.id))));
}

/** The format check looks at files Praxis wrote in the copy when the project's own ignore file lets it. */
export function ownFormat(findings: readonly Finding[], records: ReadonlyMap<string, TreeFile>, formatter: AdoptStack["formatter"]): Finding[] {
  const own = findings.filter((item) => item.rule === formatter?.rule && item.file !== null && records.has(item.file));
  if (!formatter || own.length === 0) return [...findings];
  return [
    ...findings.filter((item) => !own.includes(item)),
    finding("format-covers-praxis", `The format check covers files Praxis writes itself, which are not in the project yet: ${own.map((item) => item.file).join(", ")}.`, `Take over the rules of the reference folder's ${formatter.ignore}: it leaves these files to Praxis.`, formatter.ignore),
  ];
}

/* ------------------------------------------------------ the decision record */

async function decisions(root: string): Promise<{ files: string[]; text: string }> {
  const files = git(root, "ls-files", "-z", "--", DECISIONS_DIRECTORY).output.split("\0").filter(Boolean);
  return { files, text: (await Promise.all(files.map((file) => readFile(path.join(root, file), "utf8").catch(() => "")))).join("\n") };
}

/** Code that differs from the old and is not in the decision record: it changed after that was written, or its entry was taken out. */
export async function unrecordedLogic(root: string, logic: LogicReport): Promise<LogicReport["functions"]> {
  const { text } = await decisions(root);
  return logic.functions
    .map((item) => ({ ...item, differences: item.differences.filter(({ before, after }) => [before, after].some((code) => code !== null && !text.includes(code))) }))
    .filter((item) => item.differences.length > 0);
}

/** Changes that were accepted after the decision record was written, and are not in it. */
export async function undecided(root: string, state: AdoptionState): Promise<Finding[]> {
  const { files, text } = await decisions(root);
  const missing = (state.accepted ?? []).filter((item) => item.what.some((what) => !text.includes(`\`${what}\``)));
  if (missing.length === 0) return [];
  return [finding("accepted-undecided", "The adoption's decision record does not have every change that was accepted.", `Add under "Answers that changed":\n${missing.map((item) => `- ${acceptedLine(item)}`).join("\n")}`, files.find((file) => file.endsWith("-adopt-praxis.md")) ?? DECISIONS_DIRECTORY)];
}

function decisionRecord(file: string, state: AdoptionState, { context, decisions, compared, kept }: Decision, commands: readonly ChangedCommand[], logic?: LogicReport): string {
  const list = (items: readonly string[]) => items.map((item) => `- ${item}`).join("\n");
  const section = (title: string, text: string, items: readonly string[]) => (items.length ? `## ${title}\n\n${text}\n\n${list(items)}\n\n` : "");
  return `# ${Number(path.basename(file).slice(0, 4))}. Adopt the Praxis architecture

${list(["Status: accepted", `Date: ${generationDate()}`, `Recorded by: Praxis ${praxisVersion()}, \`praxiflow adopt\``])}

## Context

${context}, starting from commit ${state.startCommit.slice(0, 12)}.

## Decision

${list([
    ...decisions,
    ...(state.folder ? [`The project is the folder \`${state.folder}/\` of its repository. Praxis works on nothing outside it.`] : []),
    `Praxis leaves these files to the project: ${state.exclude.map((item) => `\`${item}\``).join(", ") || "none"}.`,
  ])}

## Kept as it was

${kept.text}

${list(kept.items)}

${section("Answers that changed", `The person accepted these when the project was adopted. Every other answer has the shape it had: \`praxiflow adopt\` recorded ${compared} and compared them.`, (state.accepted ?? []).map(acceptedLine))}${section("Commands that changed", "A host that has one of the old lines itself, instead of the name of the script, must get the new one before this is deployed.", commands.map(commandLine))}${section("Tests that were left out", "These need a service that did not run during the adoption, so nothing here says whether they pass on the new code. Run them before this is merged.", (state.testsLeftOut ?? []).map((name) => `\`${name}\``))}${logicSection(logic)}## Reasons

Write why the project adopts Praxis now, and what was left for later.
`;
}

function logicSection(logic: LogicReport | undefined): string {
  if (!logic?.functions.length) return "";
  return `## ${LOGIC_SECTION}

The adoption moves and splits code and does not change what it decides. \`praxiflow adopt\` compared the functions of the old code with the new. ${logicSummary(logic)} Splitting code changes it a little by necessity, so an entry is something to look at, not a mistake. Read each one, put back what nobody asked for, and write the reason beside what stays.

${logicMarkdown(logic.functions)}

`;
}
