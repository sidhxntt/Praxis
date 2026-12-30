import type { FeatureStep } from "../cli/feature";
import { DECISIONS_DIRECTORY } from "../foundation";
import { createPathMatcher } from "../lifecycle/tree";
import type { Finding } from "../verify/types";
import { logicMarkdown, LogicReport } from "./logic";
import { ADOPTION_FILE, AdoptionState, ANSWERS_FILE, ChangedCommand, finding, FoundationPlan } from "./stack";

/*
 * Steps and findings that are the same whatever the stack: a stack puts them
 * between its own.
 */

/** The owner's rule for the whole adoption. */
export const LOGIC_RULE = "Move files, split them, and correct imports and wiring as much as the layers need. Do not change business logic: no condition, calculation, query or message, and not the order in which things happen. When something looks like a bug or unsafe, leave it as it is and tell the person.";

/** The section of the decision record with the code that is not what it was. */
export const LOGIC_SECTION = "Code to read";

/* ----------------------------------------------------------------- stage 1 */

/** Where to work, for a project in a folder. */
export const folderStep = ({ folder }: Pick<AdoptionState, "folder">): FeatureStep[] =>
  (folder ? [{ do: `This project is the folder ${folder}/ of its repository. Every path and command in these steps is inside it: work there, or give the praxiflow commands --project ${folder}. Commit only that folder. The other folders are other people's; merging the main branch into this one is fine at any time.` }] : []);

/** What a behaviour test looks like. */
export const EXAMPLE_TEST = [
  'import assert from "node:assert/strict";',
  'import { test } from "node:test";',
  "",
  "const url = process.env.BASE_URL;",
  "",
  'test("an unknown page is a 404", async () => {',
  "  const response = await fetch(`${url}/nowhere`);",
  "  assert.equal(response.status, 404);",
  "});",
].join("\n");

/* ------------------------------------------------------------ stages 2 to 4 */

/** Files of stage 2 that wait for one the project has itself. */
export function waitingStep({ later }: Pick<FoundationPlan, "later">): FeatureStep[] {
  const waiting = later.filter((item) => item.reason.startsWith("it uses"));
  return waiting.length ? [{ do: `Leave these for stage 3; they need a file the project has under the same name: ${waiting.map((item) => item.path).join(", ")}.` }] : [];
}

/** The first step of stage 3. */
export const ruleStep = (): FeatureStep => ({ do: `The rule for this stage: ${LOGIC_RULE} When the stage passes, adopt compares every function with the old code and lists the conditions, calculations, queries, numbers and texts that are gone, changed or new.` });

/** Files elsewhere in the repository that name the project's folder: those that start with ../ in what deploymentFiles found. */
export function outsideStep(deployment: readonly string[]): FeatureStep[] {
  const elsewhere = deployment.filter((file) => file.startsWith("../"));
  return elsewhere.length ? [{ file: elsewhere.join(", "), do: `These files outside the project name its folder. Correct what builds, starts or deploys it from an old path, and nothing else in them. Tell the person which you changed.` }] : [];
}

/** Patterns of "exclude" that would hide what the Praxis commands work on. */
export function coveredFindings(exclude: readonly string[], foundation: Iterable<string>, needed: RegExp): Finding[] {
  const covers = createPathMatcher([...exclude]);
  return [...foundation].filter((file) => needed.test(file) && covers(file)).map((file) =>
    finding("exclude", `"exclude" covers ${file}, which the Praxis commands work on.`, "Take the pattern out, and give the project that file; it may differ from Praxis's.", ADOPTION_FILE));
}

/** What the agent does with the list of changed code. */
export const logicStep = (file: string): FeatureStep => ({ file, do: `Show the person the whole list of code to read, under "${LOGIC_SECTION}": for each entry, say in a few words what differs and why. Put back every change that the move did not need, and take its entry out. Write the reason beside each one that stays. Do not decide for the person that one does not matter.` });

/** The first steps of stage 4: the decision record. */
export const recordSteps = (logic?: LogicReport): FeatureStep[] => [
  ...(logic?.functions.length ? [logicStep(`${DECISIONS_DIRECTORY}/`)] : []),
  { file: `${DECISIONS_DIRECTORY}/`, do: "Complete the adoption's decision record: correct what was kept as it was, and write the reasons with the person." },
];

export const commandLine = ({ name, before, after }: ChangedCommand) => `\`${name}\` ran \`${before}\`${after === null ? ", and is gone" : ` and runs \`${after}\``}.`;

/** What the person must hear before the hand-over is finished. */
export const tellSteps = ({ testsLeftOut }: Pick<AdoptionState, "testsLeftOut">, commands: readonly ChangedCommand[]): FeatureStep[] => [
  ...(commands.length ? [{ do: `Tell the person that these commands changed. A host that has the old line itself must get the new one before this is deployed:\n${commands.map((command) => `- ${commandLine(command)}`).join("\n")}` }] : []),
  ...(testsLeftOut?.length ? [{ do: `Tell the person which of the project's tests did not run during the adoption, and run them where their services are: ${testsLeftOut.join(", ")}.` }] : []),
];

/** After the last stage. */
export function finishSteps(undecided: LogicReport["functions"]): FeatureStep[] {
  return [
    ...(undecided.length ? [{ file: `${DECISIONS_DIRECTORY}/`, do: `The adoption's decision record does not have these entries of the list of code to read. Show them to the person, and add under "${LOGIC_SECTION}" the ones that stay, each with the reason.`, code: logicMarkdown(undecided) }] : []),
    { do: `Commit. ${ADOPTION_FILE} and ${ANSWERS_FILE} are gone and this is a Praxis project: use praxiflow status, verify, add and explain, as AGENTS.md says.` },
    { do: "Open the pull request. Say in it which routes only errors were recorded for, what background work and outside calls no test reaches, what is on the exclude list, and what the decision record says: code to read, answers and commands that changed, tests that were left out, and what it leaves for later. Reverting it undoes the adoption." },
  ];
}
