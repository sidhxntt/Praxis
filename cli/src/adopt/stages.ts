import { existsSync, realpathSync } from "node:fs";
import type { TreeFile } from "../lifecycle/tree";
import { readFile, rm } from "node:fs/promises";
import path from "node:path";
import { z } from "zod";
import type { FeatureStep } from "../cli/feature";
import { UsageError } from "../cli/terminal";
import type { PackageManager } from "../config/schema";
import { parsePrismaModels } from "../generators/prisma";
import { sha256 } from "../lifecycle/fingerprints";
import { frozenInstall } from "../verify/commands";
import { tail } from "../verify/parse";
import type { Finding } from "../verify/types";
import { ADOPTION_FILE, Detected, git } from "./detect";
import type { FoundationPlan } from "./foundation";
import { DECISIONS_DIRECTORY } from "../foundation";
import { anchorFindings, apiPrefixFor, ChangedCommand, excludeFindings, handOver, movedLogic, tryGenerators, verifyCopy } from "./handover";
import type { LogicReport } from "./logic";
import { routeOf } from "./routes";
import {
  acceptedLine, acceptedSchema, answerFindings, AnswerRecord, ANSWERS_FILE, askPaths, compareAnswers, Observation, observe, parseAnswers, recordAnswers, unusedAccepted,
} from "./answers";
import { answers, freePort, RunResult, Sandbox, SeenRequest, withApplication, withRecorder, withSandbox, withWrongAnswers } from "./sandbox";

/*
 * The stages of an adoption, the checks praxiflow adopt --next makes before
 * the next one, and what the project's agent does in the first two (the others
 * are in handover.ts). Every command of the project runs in the sandbox
 * (sandbox.ts), so a check changes nothing.
 */

export const BEHAVIOUR = "test/behaviour";

export const STAGES = {
  behaviour: "Stage 1, Record behaviour",
  foundation: "Stage 2, Add what is missing",
  move: "Stage 3, Move the code",
  handover: "Stage 4, Hand over",
} as const;
export type StageId = keyof typeof STAGES;

/* ----------------------------------------------------- praxis.adoption.json */

const nullableText = z.string().min(1).nullable();
const stateSchema = z.strictObject({
  $comment: z.string(),
  praxisVersion: z.string(),
  startCommit: z.string(),
  stage: z.enum(Object.keys(STAGES) as [StageId, ...StageId[]]),
  config: z.record(z.string(), z.unknown()),
  app: z.strictObject({
    entry: nullableText,
    build: nullableText,
    start: z.string().min(1),
    test: nullableText,
    portVariable: nullableText,
    port: z.number().int().min(1).max(65535),
    databaseVariables: z.array(z.string().regex(/^[A-Za-z_]\w*$/)).min(1),
    postgresImage: nullableText,
  }),
  environment: z.record(z.string().regex(/^[A-Za-z_]\w*$/), z.string()),
  /** The path the API is under, "" for the root. Praxis's generators write new routes under it. */
  apiPrefix: z.string().regex(/^(?:\/[A-Za-z0-9._~-]+)*$/),
  /** How praxiflow verify reaches the API in Compose, when that differs from Praxis's: see praxis.architecture.json. */
  runtime: z.strictObject({ service: z.string().optional(), port: z.number().int().optional(), healthPaths: z.array(z.string()).optional() }).optional(),
  /** The project's folder in its repository, when it is not the root: see praxis.architecture.json. */
  folder: z.string().min(1).optional(),
  /** Foundation files the project does without or keeps as its own; becomes exclude in praxis.config.json. */
  exclude: z.array(z.string().min(1)),
  routes: z.array(z.strictObject({ method: z.string().regex(/^[A-Z]+$/), path: z.string().startsWith("/"), source: z.string().optional(), note: z.string().min(1).optional() })).min(1),
  /** Names of tests of the project that cannot run here, or of files of them; the decision record lists them. */
  testsLeftOut: z.array(z.string().min(1)).optional(),
  /** Changes to the answers that the person wants. Each ends up in the decision record. */
  accepted: z.array(acceptedSchema).optional(),
  /** The hash of praxis.adoption.answers.json. */
  answers: z.string().optional(),
  /** How the old application treated a trailing slash and the letter case of a path. */
  matching: z.strictObject({ trailingSlash: z.enum(["same", "different"]).optional(), letterCase: z.enum(["same", "different"]).optional() }).optional(),
  /** The behaviour tests as they passed on the old code, by file. */
  behaviour: z.record(z.string(), z.string()).optional(),
  /** How the application was started then: the present hosting depends on it. */
  started: z.strictObject({ start: z.string(), portVariable: nullableText, port: z.number(), environment: z.array(z.string()) }).optional(),
  /** What stage 2 wrote. */
  foundation: z.array(z.string()).optional(),
});
export type AdoptionState = z.infer<typeof stateSchema>;

const COMMENT = `Correct "app", complete "routes", list under "testsLeftOut" the tests that cannot run here, and give test values under "environment" (never a real secret: this file is committed). praxiflow adopt --next writes the rest.`;

export function newState(detected: Detected, config: object, startCommit: string, praxisVersion: string): AdoptionState {
  const { app } = detected;
  const names = detected.environment.filter((name) => !app.databaseVariables.includes(name) && name !== app.portVariable && name !== "NODE_ENV");
  return {
    $comment: COMMENT,
    praxisVersion,
    startCommit,
    stage: "behaviour",
    config: { ...config },
    app,
    environment: Object.fromEntries(names.map((name) => [name, ""])),
    apiPrefix: apiPrefixFor(detected.routes),
    ...(detected.folder ? { folder: detected.folder } : {}),
    exclude: [],
    testsLeftOut: [],
    accepted: [],
    routes: detected.routes,
  };
}

/** What the present hosting relies on: the start command, the port and which variables are set. */
export const startedWith = ({ app, environment }: AdoptionState) => ({
  start: app.start, portVariable: app.portVariable, port: app.port, environment: Object.entries(environment).filter(([, value]) => value !== "").map(([name]) => name).sort(),
});

export const serializeState = (state: AdoptionState): string => `${JSON.stringify(state, null, 2)}\n`;

export async function readState(root: string): Promise<AdoptionState> {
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
  const parsed = stateSchema.safeParse(value);
  if (!parsed.success) {
    throw new UsageError(`${ADOPTION_FILE} is not valid:\n${parsed.error.issues.map((issue) => `- ${issue.path.join(".") || "(file)"}: ${issue.message}`).join("\n")}`);
  }
  for (const [name, setting] of Object.entries(parsed.data.environment)) {
    if (parsed.data.app.databaseVariables.includes(name) || /\bpostgres(ql)?:\/\//.test(setting)) {
      throw new UsageError(`${ADOPTION_FILE}: "environment" must not hold a database address (${name}). adopt gives the application a database of its own; list the variable's name under app.databaseVariables.`);
    }
  }
  return parsed.data;
}

/* ------------------------------------------------------------ the checks */

export interface Coverage {
  method: string;
  path: string;
  /** The status codes the behaviour tests saw. */
  statuses: number[];
}

export interface StageResult {
  findings: Finding[];
  coverage: Coverage[];
  /** Hashes of the behaviour tests that ran. */
  behaviour: Record<string, string>;
  /** Stage 3: the records and agent files, as they passed in the copy. */
  records: Map<string, TreeFile>;
  /** Stage 1: what the old code answers. */
  answers?: AnswerRecord;
  /** Stages 3 and 4, once they pass: what differs from the old code. For reading; it stops nothing. */
  logic?: LogicReport;
}

export interface StageOptions {
  /** Told what is happening, one line at a time; a check takes minutes. */
  progress?: (text: string) => void;
  /** What Praxis writes for the project. */
  plan: FoundationPlan;
  templatesRoot?: string;
}

/** Runs the checks of the stage the adoption is in. */
export async function checkStage(root: string, state: AdoptionState, packageManager: PackageManager, options: StageOptions): Promise<StageResult> {
  const files = await behaviourFiles(root);
  const findings = state.stage === "behaviour" ? behaviourFindings(files) : changedTests(files, state);
  const recorded = state.stage === "behaviour" ? undefined : await recordedAnswers(root, state, findings);
  if (state.stage === "foundation") findings.push(...(await foundationFindings(root, state)));
  if (state.stage === "move" || state.stage === "handover") findings.push(...movedFindings(root, state, options.plan));
  findings.push(...changedMigrations(root, state.startCommit));
  if (state.stage === "handover") findings.push(...(await undecided(root, state)));
  const result: StageResult = { findings, coverage: [], records: new Map(), behaviour: Object.fromEntries([...files].map(([file, text]) => [file, sha256(text)])) };
  // Nothing below is worth its minutes while one of these is wrong.
  if (findings.length > 0) return result;
  options.progress?.("Starting PostgreSQL in Docker (the first time, Docker downloads its image)");
  await withSandbox(root, {
    image: state.app.postgresImage ?? options.plan.postgresImage,
    databaseVariables: state.app.databaseVariables,
    environment: Object.fromEntries(Object.entries(state.environment).filter(([, value]) => value !== "")),
  }, async (sandbox) => {
    const tests = [...files.keys()].filter(isTest);
    const progress = options.progress ?? (() => undefined);
    const outcome = await runProject(sandbox, state, packageManager, tests, result.coverage, progress, recorded);
    result.findings = outcome.findings;
    result.answers = outcome.answers;
    if (result.findings.length || state.stage === "behaviour" || state.stage === "foundation") return;
    const copy = sandbox.directory;
    if (state.stage === "move") {
      progress("Comparing the functions with the old code");
      result.logic = await movedLogic(root, state, options.plan.tree);
      progress("Checking the copy as a Praxis project");
      result.records = await handOver(copy, state, options.templatesRoot, await changedCommands(root, state), result.logic);
      result.findings = [...(await anchorFindings(copy)), ...ownFormat(await verifyCopy(copy, true, progress), result.records)];
    } else {
      await rm(path.join(copy, ANSWERS_FILE), { force: true });
      progress("Running praxiflow verify in full");
      result.findings = await verifyCopy(copy, false, progress);
      if (result.findings.length === 0) result.findings = await tryGenerators(copy, progress);
      if (result.findings.length === 0) result.logic = await movedLogic(root, state, options.plan.tree);
    }
  });
  return result;
}

/** What the old code answered, as stage 1 recorded it. */
async function recordedAnswers(root: string, state: AdoptionState, findings: Finding[]): Promise<AnswerRecord | undefined> {
  const text = await readFile(path.join(root, ANSWERS_FILE), "utf8").catch(() => undefined);
  if (text !== undefined && sha256(text) === state.answers) return parseAnswers(text);
  findings.push(finding("answers-changed", text === undefined ? "The record of what the old code answers is gone." : "The record of what the old code answers was changed after stage 1.", `Restore it from the commit after stage 1: git checkout <commit> -- ${ANSWERS_FILE}. To accept a change, use "accepted" in ${ADOPTION_FILE}.`, ANSWERS_FILE));
  return undefined;
}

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
async function undecided(root: string, state: AdoptionState): Promise<Finding[]> {
  const { files, text } = await decisions(root);
  const missing = (state.accepted ?? []).filter((item) => item.what.some((what) => !text.includes(`\`${what}\``)));
  if (missing.length === 0) return [];
  return [finding("accepted-undecided", "The adoption's decision record does not have every change that was accepted.", `Add under "Answers that changed":\n${missing.map((item) => `- ${acceptedLine(item)}`).join("\n")}`, files.find((file) => file.endsWith("-adopt-praxis.md")) ?? DECISIONS_DIRECTORY)];
}

/** Scripts that run a built file, and are not what they were: a host may have the old line itself. */
export async function changedCommands(root: string, state: AdoptionState): Promise<ChangedCommand[]> {
  const scriptsOf = (text: string) => ((JSON.parse(text) as { scripts?: Record<string, string> }).scripts ?? {});
  const before = git(root, "show", `${state.startCommit}:./package.json`);
  if (!before.ok) return [];
  const now = scriptsOf(await readFile(path.join(root, "package.json"), "utf8"));
  return Object.entries(scriptsOf(before.output))
    .filter(([name, command]) => /\bnode\b.*\.[cm]?js\b/.test(command) && !/^(pre|post)?(test|build|dev|lint)/.test(name) && now[name] !== command)
    .map(([name, command]) => ({ name, before: command, after: now[name] ?? null }));
}

/** The format check looks at files Praxis wrote in the copy when the project's own .prettierignore lets it. */
function ownFormat(findings: readonly Finding[], records: ReadonlyMap<string, TreeFile>): Finding[] {
  const own = findings.filter((item) => item.rule === "prettier/unformatted" && item.file !== null && records.has(item.file));
  if (own.length === 0) return [...findings];
  return [
    ...findings.filter((item) => !own.includes(item)),
    finding("format-covers-praxis", `The format check covers files Praxis writes itself, which are not in the project yet: ${own.map((item) => item.file).join(", ")}.`, "Take over the rules of the reference folder's .prettierignore: it leaves these files to Praxis.", ".prettierignore"),
  ];
}

const isTest = (file: string) => file.endsWith(".behaviour.mjs");
const finding = (rule: string, message: string, fix: string, file: string | null = null, line: number | null = null): Finding => ({ file, line, rule: `adopt/${rule}`, message, fix });

/** The committed files under test/behaviour: the tests and whatever they share. */
async function behaviourFiles(root: string): Promise<Map<string, string>> {
  const names = git(root, "ls-files", "-z", "--", BEHAVIOUR).output.split("\0").filter(Boolean).sort();
  return new Map(await Promise.all(names.map(async (file): Promise<[string, string]> => [file, await readFile(path.join(root, file), "utf8")])));
}

function behaviourFindings(files: ReadonlyMap<string, string>): Finding[] {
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

function changedTests(files: ReadonlyMap<string, string>, state: AdoptionState): Finding[] {
  const recorded = state.behaviour ?? {};
  const restore = `Restore it with git checkout <commit> -- ${BEHAVIOUR}: the tests are the proof that behaviour did not change. If a formatter rewrote it, add ${BEHAVIOUR}/ to .prettierignore. If the test itself is wrong, start again from the old code.`;
  return [
    ...Object.entries(recorded).filter(([file, hash]) => !files.has(file) || sha256(files.get(file)!) !== hash)
      .map(([file]) => finding("behaviour-changed", files.has(file) ? "This behaviour test changed after it passed on the old code." : "This behaviour test was deleted.", restore, file)),
    ...[...files.keys()].filter((file) => !(file in recorded)).map((file) => finding("behaviour-changed", "This file was added after stage 1, so it never ran against the old code.", "Put new tests in another folder.", file)),
  ];
}

/** An applied migration must never change: every one the project had is byte for byte what it was. */
function changedMigrations(root: string, startCommit: string): Finding[] {
  return git(root, "diff", "--name-status", "--no-renames", "--relative", startCommit, "HEAD", "--", "prisma/migrations").output.split("\n").filter(Boolean)
    .map((line) => line.split("\t"))
    .filter(([status]) => status !== "A")
    .map(([status, file]) => finding("migration-changed", `This migration was ${status === "D" ? "deleted" : "changed"} since the adoption started. It may be applied on a live database.`, `Restore it: git checkout ${startCommit.slice(0, 12)} -- ${file}`, file));
}

async function foundationFindings(root: string, state: AdoptionState): Promise<Finding[]> {
  const findings: Finding[] = [];
  const written = state.foundation ?? [];
  for (const file of written) if (!existsSync(path.join(root, file))) findings.push(finding("foundation-missing", "Stage 2 added this file and it is gone.", "Restore it from the commit that added it.", file));
  const { entry } = state.app;
  if (entry && !existsSync(path.join(root, entry))) findings.push(finding("entry-changed", "The application's entry file is gone. It moves in stage 3, not before.", "Restore it, so this stage changes nothing the application runs.", entry));
  const startScript = (text: string) => (JSON.parse(text) as { scripts?: Record<string, string> }).scripts?.start;
  const before = git(root, "show", `${state.startCommit}:./package.json`);
  if (before.ok && startScript(before.output) !== startScript(await readFile(path.join(root, "package.json"), "utf8"))) {
    findings.push(finding("entry-changed", "The start script changed. The application must still start the old way in this stage.", `Put it back: "start": ${JSON.stringify(startScript(before.output))}`, "package.json"));
  }
  if (written.includes("src/platform/idempotency.ts")) {
    const schema = await readFile(path.join(root, "prisma/schema.prisma"), "utf8");
    if (!parsePrismaModels(schema).some((model) => model.table === "idempotency_keys")) findings.push(finding("schema", "The schema has no model for the idempotency_keys table the new migration creates.", "Add the IdempotencyKey model praxiflow adopt gave in this stage's steps.", "prisma/schema.prisma"));
    if (!/output\s*=\s*"\.\.\/src\/generated\/prisma"/.test(schema)) findings.push(finding("schema", "No generator writes the Prisma client to src/generated/prisma, where src/platform/database.ts reads it.", "Add the generator block praxiflow adopt gave in this stage's steps, beside the one that is there.", "prisma/schema.prisma"));
  }
  return findings;
}

/** Stages 3 and 4: what must hold before the project is worth running. */
function movedFindings(root: string, state: AdoptionState, plan: FoundationPlan): Finding[] {
  const findings = excludeFindings(state, plan.tree.keys());
  const { entry } = state.app;
  if (entry && !plan.tree.has(entry) && existsSync(path.join(root, entry))) findings.push(finding("entry-left", "The old entry file is still there. Two entry points drift apart.", "Move what it does to src/server.ts and src/app.ts, delete it, and point the start script at the new one.", entry));
  const now = startedWith(state);
  const then = state.started;
  if (then && JSON.stringify(now) !== JSON.stringify(then)) {
    findings.push(finding("start-changed", `The application was started with ${JSON.stringify(then)} and now needs ${JSON.stringify(now)}. The present hosting would not start it.`, "Keep the start command, the port and the variables as they were; give a new variable a default.", ADOPTION_FILE));
  }
  return findings;
}

/** Installs, builds, migrates, tests and starts the copy, and runs the behaviour tests against it. Stops at the first step that fails. */
async function runProject(sandbox: Sandbox, state: AdoptionState, packageManager: PackageManager, tests: readonly string[], coverage: Coverage[], progress: (text: string) => void, recorded?: AnswerRecord): Promise<{ findings: Finding[]; answers?: AnswerRecord }> {
  const { app, stage } = state;
  const { databases } = sandbox;
  const prisma = (...args: string[]) => [path.join(sandbox.directory, "node_modules", ".bin", process.platform === "win32" ? "prisma.cmd" : "prisma"), ...args];
  const old = stage === "behaviour";
  type Step = { say: string; rule: string; display: string; command: string | string[]; database: string; fix: string };
  const migrate = (database: string): Step => ({ say: "Applying the migrations to an empty database", rule: "migrate", display: "prisma migrate deploy", command: prisma("migrate", "deploy"), database, fix: "The migration history must apply to an empty database. Never edit a migration that was applied; add a new one." });
  const steps: Step[] = [
    { say: "Installing the dependencies", rule: "install", display: frozenInstall(packageManager), command: frozenInstall(packageManager), database: databases.tests, fix: `Run ${packageManager} install and commit the lockfile.` },
    { say: "Generating the Prisma client", rule: "prisma", display: "prisma generate", command: prisma("generate"), database: databases.tests, fix: "Correct prisma/schema.prisma." },
    ...(app.build ? [{ say: "Building", rule: "build", display: app.build, command: app.build, database: databases.tests, fix: old ? "The project must build before anything changes." : "Correct the file the message names." }] : []),
    migrate(databases.tests),
    migrate(databases.behaviour),
    ...(app.test ? [{ say: "Running the project's own tests", rule: "tests", display: app.test, command: app.test, database: databases.tests, fix: old ? "The project's tests must pass before anything changes. Correct them. For those that need a service adopt does not start, set app.test in praxis.adoption.json to a command that leaves them out by name, and list them under testsLeftOut." : "Correct the code; change a test only where it names a file that moved." }] : []),
  ];
  const perform = async (step: Step): Promise<Finding[]> => {
    progress(step.say);
    const result = await sandbox.run(step.command, sandbox.env(step.database));
    return result.code === 0 ? [] : [finding(step.rule, `"${step.display}" failed: ${reason(result)}`, `${step.fix}${unset(state)}`)];
  };
  for (const step of steps) {
    const failed = await perform(step);
    if (failed.length) return { findings: failed };
  }

  /** Starts the application on an empty database and runs the behaviour tests against it. */
  const run = async (database: string): Promise<{ findings: Finding[]; seen: SeenRequest[]; observation?: Observation }> => {
    const port = app.portVariable ? await freePort() : app.port;
    if (!app.portVariable && (await answers(port))) return { seen: [], findings: [finding("port", `Port ${port} is in use, and the application always listens there.`, "Stop what is using it, or read the port from a variable and name it under app.portVariable in praxis.adoption.json.")] };
    progress("Starting the application");
    const env = sandbox.env(database, app.portVariable ? { [app.portVariable]: String(port) } : {});
    const running = await withApplication({ command: app.start, cwd: sandbox.directory, env }, port, () =>
      withRecorder(port, async (address, seen) => {
        progress(`Running ${tests.length} behaviour test file${tests.length === 1 ? "" : "s"}`);
        const findings: Finding[] = [];
        for (const file of tests) findings.push(...failures(file, await behaviourTest(sandbox, file, address, database)));
        // Last, because an application may count requests nobody signed in for.
        const paths = findings.length ? {} : await askPaths(port, state.routes);
        return { findings, seen, observation: observe(state.routes, seen, paths) };
      }));
    if (running.problem) {
      return { seen: [], findings: [finding("start", `"${app.start}" did not start the application: ${running.problem}.${running.output.trim() ? `\n${tail(running.output, 15)}` : ""}`, `Correct "app" in praxis.adoption.json when the command or the port is wrong.${unset(state)}`)] };
    }
    return running.value!;
  };

  const first = await run(databases.behaviour);
  if (!first.observation) return first;
  const covered = routeFindings(state, first.seen, coverage);
  if (first.findings.length || (old && covered.length)) return { findings: first.findings.length ? first.findings : covered };

  if (!old) {
    const changes = compareAnswers(recorded!, first.observation);
    if (answerFindings(changes, state.accepted ?? []).length === 0) return { findings: unusedAccepted(changes, state.accepted ?? []) };
    // What a second run does not show was chance, not the code.
    progress("The answers differ from the old code's: running the tests again to be sure");
    const failed = await perform(migrate(databases.again));
    if (failed.length) return { findings: failed };
    const second = await run(databases.again);
    const again = second.observation && second.findings.length === 0 ? compareAnswers(recorded!, second.observation) : changes;
    const sure = changes.filter((change) => again.some((other) => other.route === change.route && other.status === change.status && other.what === change.what));
    return { findings: [...answerFindings(sure, state.accepted ?? []), ...unusedAccepted(changes, state.accepted ?? [])] };
  }

  progress("Running the tests a second time, to record what the application answers");
  const failed = await perform(migrate(databases.again));
  if (failed.length) return { findings: failed };
  const second = await run(databases.again);
  if (!second.observation || second.findings.length) {
    return { findings: second.findings.map((item) => ({ ...item, message: `This passed the first time and failed the second, on an empty database again: ${item.message}`, fix: "Make the test independent of the time, of chance and of what ran before, so that it can prove something later." })) };
  }
  const answersNow = recordAnswers(first.observation, second.observation);

  progress("Checking that the tests fail when the answers are wrong");
  const empty = await withWrongAnswers(async (address) => {
    const findings: Finding[] = [];
    for (const file of tests) {
      if ((await behaviourTest(sandbox, file, address, databases.behaviour)).code === 0) {
        findings.push(finding("behaviour-proves-nothing", "This file passes even when every answer is an empty 418, so it proves nothing about the application.", "Check the status, the body and the headers that matter of every answer.", file));
      }
    }
    return findings;
  });
  return { findings: empty, answers: answersNow };
}

function behaviourTest(sandbox: Sandbox, file: string, address: string, database: string): Promise<RunResult> {
  return sandbox.run([process.execPath, "--test", "--test-reporter=tap", file], sandbox.env(database, { BASE_URL: address }), 3 * 60_000);
}

const reason = (result: RunResult) => [result.problem, tail(result.output, 20)].filter(Boolean).join("\n") || `exit code ${result.code}`;

/** The variables still without a test value: the usual cause when something does not start. */
function unset(state: AdoptionState): string {
  const names = Object.entries(state.environment).filter(([, value]) => value === "").map(([name]) => name);
  return names.length ? ` No .env file is read here: give a test value under "environment" in praxis.adoption.json to the ones it needs of ${names.join(", ")}.` : "";
}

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

/** Every listed route was asked for and answered, and every answer belongs to a listed route. */
function routeFindings(state: AdoptionState, seen: ReadonlyArray<{ method: string; path: string; status: number }>, coverage: Coverage[]): Finding[] {
  const findings: Finding[] = [];
  const statuses = new Map(state.routes.map((route) => [route, new Set<number>()]));
  const unlisted = new Set<string>();
  for (const request of seen) {
    const route = routeOf(state.routes, request.method, request.path);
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

/* ------------------------------------------------- what the agent does next */

export function behaviourSteps(state: AdoptionState): FeatureStep[] {
  const { app } = state;
  const empty = Object.entries(state.environment).filter(([, value]) => value === "").map(([name]) => name);
  return [
    ...(state.folder ? [{ do: `This project is the folder ${state.folder}/ of its repository. Every path and command in these steps is inside it: work there, or give the praxiflow commands --project ${state.folder}. Commit only that folder. The other folders are other people's; merging the main branch into this one is fine at any time.` }] : []),
    { file: ADOPTION_FILE, do: `Complete the list of routes. These ${state.routes.length} were found by reading the code; add every one that is registered another way, then show the person the whole list and ask whether anything is missing.` },
    { file: ADOPTION_FILE, do: `Check "app": it builds with ${app.build ?? "no build command"}, starts with ${app.start}, listens on ${app.portVariable ? `the port in ${app.portVariable}` : `port ${app.port}`} and is tested with ${app.test ?? "no command"}.${empty.length ? ` Give a test value under "environment" to the variables it needs: ${empty.join(", ")}. Never a real secret: the file is committed.` : ""} The project's own tests get an empty PostgreSQL whose user may create more databases, such as one named *_test. No other service runs: for tests that need one (file storage, Redis), start it yourself and give its address here, or set app.test to a command that leaves them out by name. List those names under "testsLeftOut"; they go in the decision record.` },
    {
      file: `${BEHAVIOUR}/<topic>.behaviour.mjs`,
      do: "Write tests of what the application does today, over HTTP, for every route: the status, the body, the headers that matter, signing in, and the errors, even where that looks wrong. Use Node's own test runner and send every request to BASE_URL. Import nothing from the project: its files move later and the tests must not change. The database is empty at first; create what a test needs through the API. Files run one after another. The tests run twice, each time on an empty database, and adopt records the shape of every answer they get: fields, types, content type and headers, never values. The later stages compare every answer with it, so make each route give its full answer: a record with all its fields filled, a list with six or more items, which also shows its order.",
      code: [
        'import assert from "node:assert/strict";',
        'import { test } from "node:test";',
        "",
        "const url = process.env.BASE_URL;",
        "",
        'test("an unknown page is a 404", async () => {',
        "  const response = await fetch(`${url}/nowhere`);",
        "  assert.equal(response.status, 404);",
        "});",
      ].join("\n"),
    },
    { do: "Commit, then run praxiflow adopt --next. It copies the committed project to a temporary folder without any .env file, starts a PostgreSQL of its own in Docker, and runs the tests against the old code there." },
  ];
}

export function foundationSteps(state: AdoptionState, plan: FoundationPlan, packageManager: PackageManager): FeatureStep[] {
  const steps: FeatureStep[] = [];
  if (plan.dependencies.length) steps.push({ file: "package.json", do: `Install the packages that were added (${plan.dependencies.join(", ")}): run ${packageManager} install, and keep the lockfile it writes.` });
  if (plan.versions.length) steps.push({ file: "package.json", do: `The new files are written for another major version of ${plan.versions.join(", ")}. If the build fails because of it, upgrade the package first, as a change of its own.` });
  if (state.foundation!.includes("src/platform/idempotency.ts")) {
    steps.push(
      { file: "prisma/schema.prisma", do: "Add this at the end: the table the new migration creates, and a second client for the new files, until stage 3 joins the two.", code: plan.schema },
      { file: ".gitignore", do: "Add this line, if it is not covered.", code: "src/generated/" },
    );
  }
  const waiting = plan.later.filter((item) => item.reason.startsWith("it uses"));
  if (waiting.length) steps.push({ do: `Leave these for stage 3; they need a file the project has under the same name: ${waiting.map((item) => item.path).join(", ")}.` });
  steps.push({ do: "Change nothing the application runs: nothing uses the new files yet. Build, run the project's tests, commit everything, then run praxiflow adopt --next." });
  return steps;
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
