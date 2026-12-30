import { readFile } from "node:fs/promises";
import path from "node:path";
import { sha256 } from "../lifecycle/fingerprints";
import { tail } from "../verify/parse";
import type { Finding } from "../verify/types";
import { AnswerRecord, answerFindings, askPaths, compareAnswers, MatchingFix, Observation, observe, recordAnswers, unusedAccepted } from "./answers";
import { git } from "./repository";
import { routeOf } from "./routes";
import { RunResult, SeenRequest, withRecorder, withWrongAnswers } from "./sandbox";
import { ADOPTION_FILE, AdoptionState, AdoptStack, Coverage, finding, StageJob } from "./stack";

/*
 * The behaviour tests: what the project does today, written by its agent in
 * stage 1 and never changed after. They are the same for every stack: Node's
 * own runner, requests to BASE_URL, and nothing imported from the project. So
 * is how they prove something: twice on the old code, to record what it
 * answers, and compared with that later. A stack brings the application up.
 */

export const BEHAVIOUR = "test/behaviour";

export const isTest = (file: string) => file.endsWith(".behaviour.mjs");

/** The committed files under test/behaviour: the tests and whatever they share. */
export async function behaviourFiles(root: string): Promise<Map<string, string>> {
  const names = git(root, "ls-files", "-z", "--", BEHAVIOUR).output.split("\0").filter(Boolean).sort();
  return new Map(await Promise.all(names.map(async (file): Promise<[string, string]> => [file, await readFile(path.join(root, file), "utf8")])));
}

export function behaviourFindings(files: ReadonlyMap<string, string>): Finding[] {
  if (![...files.keys()].some(isTest)) {
    return [finding("behaviour-missing", `There is no behaviour test: no committed file ${BEHAVIOUR}/*.behaviour.mjs.`, "Write them as praxiflow adopt described, and commit them. An adoption cannot go on without them.")];
  }
  const findings: Finding[] = [];
  for (const [file, text] of files) {
    text.split("\n").forEach((line, index) => {
      for (const match of line.matchAll(/(?:from|import)\s*\(?\s*["'](\.[^"']*)["']/g)) {
        if (path.posix.join(path.posix.dirname(file), match[1]).startsWith(`${BEHAVIOUR}/`)) continue;
        findings.push(finding("behaviour-imports-code", `${match[1]} is outside ${BEHAVIOUR}. The tests must reach the application over HTTP only, because its files move in stage 3.`, "Send a request to BASE_URL instead.", file, index + 1));
      }
    });
  }
  return findings;
}

export function changedTests(files: ReadonlyMap<string, string>, state: AdoptionState, formatter: AdoptStack["formatter"]): Finding[] {
  const recorded = state.behaviour ?? {};
  const restore = `Restore it with git checkout <commit> -- ${BEHAVIOUR}: the tests are the proof that behaviour did not change.${formatter ? ` If a formatter rewrote it, add ${BEHAVIOUR}/ to ${formatter.ignore}.` : ""} If the test itself is wrong, start again from the old code.`;
  return [
    ...Object.entries(recorded).filter(([file, hash]) => !files.has(file) || sha256(files.get(file)!) !== hash)
      .map(([file]) => finding("behaviour-changed", files.has(file) ? "This behaviour test changed after it passed on the old code." : "This behaviour test was deleted.", restore, file)),
    ...[...files.keys()].filter((file) => !(file in recorded)).map((file) => finding("behaviour-changed", "This file was added after stage 1, so it never ran against the old code.", "Put new tests in another folder.", file)),
  ];
}

/** The command that runs one of them, where test/behaviour is. BASE_URL must be in its environment. */
export const testCommand = (file: string): string[] => [process.execPath, "--test", "--test-reporter=tap", file];
export const TEST_TIMEOUT_MS = 3 * 60_000;

/** Why a command failed, with the end of its output. */
export const reason = (result: RunResult) => [result.problem, tail(result.output, 20)].filter(Boolean).join("\n") || `exit code ${result.code}`;

/** The failed tests of one file, from node --test's TAP. */
function failures(file: string, result: RunResult): Finding[] {
  if (result.code === 0) return [];
  const fix = "On the old code, correct the test: what the application does today is right by definition. In a later stage, correct the application.";
  const found = result.output.split(/^(?=\s*not ok \d+)/m).slice(1).filter((block) => !/failureType: 'subtestsFailed'/.test(block)).map((block) => {
    const name = /not ok \d+ - (.*)/.exec(block)?.[1] ?? file;
    const message = /^\s*error: (?:\|-\n([\s\S]*?)\n\s*(?:code|stack|name|expected|\.\.\.)|(.*))/m.exec(block);
    const line = /location: '.*?:(\d+):\d+'/.exec(block)?.[1];
    return finding("behaviour", `${name}: ${(message?.[1] ?? message?.[2] ?? "failed").replace(/\s+/g, " ").trim().replace(/^'|'$/g, "")}`, fix, file, line ? Number(line) : null);
  });
  return found.length ? found : [finding("behaviour", `The file did not run: ${reason(result)}`, fix, file)];
}

/** A second run in stage 1, on an empty database again, must give what the first gave. */
const onlyOnce = (findings: readonly Finding[]): Finding[] =>
  findings.map((item) => ({ ...item, message: `This passed the first time and failed the second, on an empty database again: ${item.message}`, fix: "Make the test independent of the time, of chance and of what ran before, so that it can prove something later." }));

/** Files that pass whatever the application answers. `run` runs one against an address that answers everything wrong. */
function provesNothing(tests: readonly string[], run: (file: string, address: string) => Promise<RunResult>): Promise<Finding[]> {
  return withWrongAnswers(async (address) => {
    const findings: Finding[] = [];
    for (const file of tests) {
      if ((await run(file, address)).code === 0) {
        findings.push(finding("behaviour-proves-nothing", "This file passes even when every answer is an empty 418, so it proves nothing about the application.", "Check the status, the body and the headers that matter of every answer.", file));
      }
    }
    return findings;
  });
}

/* ------------------------------------------------------- what they prove */

export interface ListedRoute {
  method: string;
  path: string;
  source?: string;
  /** Why it can only be refused here. */
  note?: string;
}

/** An application the tests can be run against. */
export interface Host {
  /** Brings it up on empty data and calls `use` with its port, while it runs; or says why it did not start. */
  serve<T>(use: (port: number) => Promise<T>): Promise<{ value: T } | { findings: Finding[] }>;
  /** Makes the data empty again, before a second `serve`. */
  again(): Promise<Finding[]>;
  /** Runs one test file with BASE_URL set to this address. */
  test(file: string, address: string): Promise<RunResult>;
  matching?: MatchingFix;
}

export interface Proof {
  findings: Finding[];
  coverage: Coverage[];
  /** Stage 1, when it passed. */
  record?: AnswerRecord;
}

/** Runs the tests and compares every answer with `before`. Without it, in stage 1, it records them. */
export async function proveBehaviour({ state, tests, progress }: Pick<StageJob, "tests" | "progress"> & { state: Pick<AdoptionState, "accepted"> & { routes: readonly ListedRoute[] } }, host: Host, before?: AnswerRecord): Promise<Proof> {
  const coverage: Coverage[] = [];
  const run = async (): Promise<{ findings: Finding[]; seen: SeenRequest[]; observation?: Observation }> => {
    const served = await host.serve((port) =>
      withRecorder(port, async (address, seen) => {
        progress(`Running ${tests.length} behaviour test file${tests.length === 1 ? "" : "s"}`);
        const findings: Finding[] = [];
        for (const file of tests) findings.push(...failures(file, await host.test(file, address)));
        // Last, because an application may count requests nobody signed in for.
        const paths = findings.length ? {} : await askPaths(port, state.routes);
        return { findings, seen, observation: observe(state.routes, seen, paths) };
      }));
    return "value" in served ? served.value : { ...served, seen: [] };
  };

  const first = await run();
  if (!first.observation) return { findings: first.findings, coverage };
  const covered = routeFindings(state.routes, first.seen, coverage);
  if (first.findings.length || (!before && covered.length)) return { findings: first.findings.length ? first.findings : covered, coverage };

  if (before) {
    const accepted = state.accepted ?? [];
    const changes = compareAnswers(before, first.observation);
    if (answerFindings(changes, accepted, host.matching).length === 0) return { findings: unusedAccepted(changes, accepted), coverage };
    // What a second run does not show was chance, not the code.
    progress("The answers differ from the old code's: running the tests again to be sure");
    const failed = await host.again();
    if (failed.length) return { findings: failed, coverage };
    const second = await run();
    const again = second.observation && second.findings.length === 0 ? compareAnswers(before, second.observation) : changes;
    const sure = changes.filter((change) => again.some((other) => other.route === change.route && other.status === change.status && other.what === change.what));
    return { findings: [...answerFindings(sure, accepted, host.matching), ...unusedAccepted(changes, accepted)], coverage };
  }

  progress("Running the tests a second time, to record what the application answers");
  const failed = await host.again();
  if (failed.length) return { findings: failed, coverage };
  const second = await run();
  if (!second.observation || second.findings.length) return { findings: onlyOnce(second.findings), coverage };
  const record = recordAnswers(first.observation, second.observation);

  progress("Checking that the tests fail when the answers are wrong");
  return { findings: await provesNothing(tests, host.test), coverage, record };
}

/** Every listed route was asked for and answered, and every answer belongs to a listed route. */
function routeFindings(routes: ReadonlyArray<ListedRoute>, seen: ReadonlyArray<{ method: string; path: string; status: number }>, coverage: Coverage[]): Finding[] {
  const findings: Finding[] = [];
  const statuses = new Map(routes.map((route) => [route, new Set<number>()]));
  const unlisted = new Set<string>();
  for (const request of seen) {
    const route = routeOf(routes, request.method, request.path);
    if (route) statuses.get(route)!.add(request.status);
    else if (request.status < 400 && request.method !== "OPTIONS") unlisted.add(`${request.method} ${request.path}`);
  }
  for (const [route, codes] of statuses) {
    const name = `${route.method} ${route.path}`;
    const list = [...codes].sort((a, b) => a - b);
    coverage.push({ method: route.method, path: route.path, statuses: list });
    const [file, line] = /^(.+):(\d+)$/.exec(route.source ?? "")?.slice(1) ?? [];
    const where: [string | null, number | null] = [file ?? null, line ? Number(line) : null];
    if (list.length === 0) findings.push(finding("route-untested", `No behaviour test asks for ${name}.`, `Add one to ${BEHAVIOUR}, or take the route out of praxis.adoption.json if the application does not serve it.`, ...where));
    else if (list.every((status) => status >= 400) && !route.note) findings.push(finding("route-untested", `${name} was only ever refused (${list.join(", ")}), so what it does was not recorded.`, "Add a test in which it succeeds. If it cannot succeed here (it calls another service, say), write why in the route's \"note\" in praxis.adoption.json and tell the person.", ...where));
  }
  for (const name of unlisted) findings.push(finding("route-unlisted", `${name} was answered, and no route in the list matches it.`, "Add its route to praxis.adoption.json, and look for others that are missing.", ADOPTION_FILE));
  return findings;
}
