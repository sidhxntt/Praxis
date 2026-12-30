import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { readTomlSection, renderImportLinterConfig } from "../../../foundation/enforcement";
import { ARCHITECTURE_RECORD_FILE, parseArchitectureRecord } from "../../../foundation/record";
import { generateEndpoint } from "../../../generators/endpoint";
import { loadGeneratorProject } from "../../../generators/project";
import { generateResource } from "../../../generators/resource";
import type { Tree } from "../../../lifecycle/tree";
import type { Finding } from "../../../verify/types";
import { reason } from "../../behaviour";
import { compareFunctions } from "../../functions";
import type { LogicReport } from "../../logic";
import { git, readText } from "../../repository";
import type { Sandbox } from "../../sandbox";
import { ProjectStep, runServer, ServerCommands, startFindings, withServer } from "../../server";
import { coveredFindings } from "../../steps";
import { ADOPTION_FILE, ChangedCommand, finding, StageJob, StageRun } from "../../stack";
import { defaultSettings, DjangoDetected, hostingCommands, inTool } from "./detect";
import type { DjangoPlan } from "./foundation";
import { connectPython, readPython } from "./logic";
import { lockfileOf, MANIFEST } from "./manifest";
import { askingFor, compareFacts, Facts, modelsCheck, parseAnswer, Question, splitFacts, steady, unlistedRoutes, withFacts } from "./runtime";
import type { DjangoState } from "./state";
import { errorHandler } from "./steps";

/*
 * The checks of a Django adoption: what is read before anything runs, the
 * commands that run it, what the running project says about itself, the
 * comparison of its functions, and the generators.
 */

/* ------------------------------------------------ before anything runs */

/** Files Praxis's commands cannot do without, so no exclude pattern may cover them. */
const NEEDED = /^core\/(?!migrations\/)|^modules\/__init__\.py$|^openapi\/|^manage\.py$|^pyproject\.toml$|^config\/(settings\/base|urls|asgi|wsgi|runtime)\.py$|^tests\/(__init__|conftest|test_contract)\.py$/;

export const excludeFindings = (state: Pick<DjangoState, "exclude">, foundation: Iterable<string>): Finding[] => coveredFindings(state.exclude, foundation, NEEDED);

export async function inspectDjango(root: string, state: DjangoState, plan: DjangoPlan): Promise<Finding[]> {
  if (state.stage === "behaviour") return [];
  const findings: Finding[] = [];
  if (state.settingsModule && state.environment.DJANGO_SETTINGS_MODULE !== state.settingsModule) {
    findings.push(finding("start-changed", `The application was started with DJANGO_SETTINGS_MODULE ${state.settingsModule}, and "environment" has ${state.environment.DJANGO_SETTINGS_MODULE ?? "none"} now. A host may set the old name.`, `Put ${state.settingsModule} back. When the settings moved, its file stays and imports from the new place.`, ADOPTION_FILE));
  }
  if (state.stage === "foundation") {
    const { entry } = state.app;
    if (entry && !existsSync(path.join(root, entry))) findings.push(finding("entry-changed", "The application's entry file is gone. It moves in stage 3, not before.", "Restore it, so this stage changes nothing the application runs.", entry));
    return findings;
  }
  return [...findings, ...excludeFindings(state, plan.tree.keys()), ...startFindings(state)];
}

/* -------------------------------------------------------- running it */

/** The project's own commands. Its packages are installed once, so no later command changes them. */
export function djangoCommands({ databases }: Pick<Sandbox, "databases">, { app, stage, pythonTool, accounts }: Pick<DjangoState, "app" | "stage" | "pythonTool" | "accounts">): ServerCommands {
  const old = stage === "behaviour";
  const manage = (...args: string[]) => inTool(pythonTool, `python manage.py ${args.join(" ")}`);
  const step = (say: string, rule: string, display: string, fix: string, command: string | string[] = display): ProjectStep => ({ say, rule, display, command, fix, database: databases.tests });
  const install = pythonTool === "uv" ? "uv sync --locked" : "pdm install --check --frozen-lockfile";
  return {
    prepare: [
      step("Installing the dependencies", "install", install, `Run ${pythonTool} lock and commit ${lockfileOf(pythonTool)}. A package that is built here needs its tools on this computer, such as the headers of libpq for psycopg[c].`),
      step("Checking the project", "check", manage("check"), old ? "The project must pass Django's own check before anything changes." : "Correct what the message names."),
      step("Comparing the models with the migrations", "models-changed", manage("makemigrations", "--check", "--dry-run"), old
        ? "Create the missing migration first, as a change of its own, so that the adoption starts from models and migrations that agree."
        : "Moving a model changes nothing in the database: keep the app's label, the model's name, db_table and every field. Write no migration for the adoption.", [pythonTool, "run", ...modelsCheck()]),
      ...(app.build ? [step("Building", "build", app.build, old ? "The project must build before anything changes." : "Correct the file the message names.")] : []),
    ],
    migrate: (database) => {
      const commands = [manage("migrate", "--noinput"), ...accounts].join(" && ");
      return { ...step(`Applying the migrations to an empty database${accounts.length ? ", and making the account the tests sign in with" : ""}`, "migrate", commands, `The migration history must apply to an empty database. Never edit a migration that was applied. A migration that imports from the project needs that file at its old place.${accounts.length ? ` When only the last command failed, correct "accounts" in ${ADOPTION_FILE}, or the test values it reads.` : ""}`), database };
    },
    tests: app.test ? step("Running the project's own tests", "tests", app.test, old
      ? `The project's tests must pass before anything changes. Correct them. For those that need a service adopt does not start, set app.test in ${ADOPTION_FILE} to a command that leaves them out by name, and list them under testsLeftOut.`
      : "Correct the code; change a test only where it names a file that moved.") : undefined,
    matching: (what) => (what === "trailing slash" ? ": the slash at the end of every path() and router, and APPEND_SLASH in config/settings/base.py, must be what they were" : ": the expressions of re_path() must be what they were"),
  };
}

/** Asks the installed project about itself. */
async function ask(sandbox: Pick<Sandbox, "run" | "env">, state: DjangoState, question: Question, database: string): Promise<{ facts: Facts } | { findings: Finding[] }> {
  const result = await sandbox.run([state.pythonTool, "run", ...askingFor(question)], sandbox.env(database));
  const facts = result.code === 0 ? parseAnswer(result.output) : undefined;
  const unset = Object.entries(state.environment).filter(([, value]) => value === "").map(([name]) => name);
  return facts ? { facts } : { findings: [finding("start", `The project could not be asked about its ${question === "urls" ? "URL patterns" : "database and settings"}: ${reason(result)}`, `Correct what the message names.${unset.length ? ` No .env file is read here: give a test value under "environment" in ${ADOPTION_FILE} to the ones it needs of ${unset.join(", ")}.` : ""}`)] };
}

/** Everything of a stage that needs the project to run. */
export function runDjango(job: StageJob<DjangoState, DjangoDetected, DjangoPlan>, then: (copy: string) => Promise<Finding[]>): Promise<StageRun<DjangoState>> {
  const { state, progress } = job;
  const failed = (findings: Finding[]): StageRun<DjangoState> => ({ findings, coverage: [] });
  return withServer(job, job.plan.postgresImage, async (sandbox) => {
    const commands = djangoCommands(sandbox, state);
    const before = job.recorded === undefined ? undefined : splitFacts(job.recorded);
    if (!before) {
      // The list of routes first: a test for one more is worth nothing after ten minutes.
      const [install] = commands.prepare;
      progress(install.say);
      const installed = await sandbox.run(install.command, sandbox.env(install.database));
      if (installed.code !== 0) return failed([finding(install.rule, `"${install.display}" failed: ${reason(installed)}`, install.fix)]);
      progress("Asking the project for its URL patterns");
      const asked = await ask(sandbox, state, "urls", sandbox.databases.tests);
      if ("findings" in asked) return failed(asked.findings);
      const unlisted = unlistedRoutes(asked.facts, state.routes);
      if (unlisted.length) return failed(unlisted);
    }
    const { recorded, ...outcome } = await runServer(sandbox, { ...job, recorded: before?.answers }, commands);
    // Without a test that ran, the project did not get far enough to be asked.
    if (outcome.findings.length && outcome.coverage.length === 0) return outcome as StageRun<DjangoState>;
    progress("Comparing the tables, URL patterns and settings");
    const now = await ask(sandbox, state, "facts", sandbox.databases.behaviour);
    if ("findings" in now) return { ...outcome, findings: [...outcome.findings, ...now.findings] };
    if (!before) {
      if (outcome.findings.length || !recorded) return outcome as StageRun<DjangoState>;
      const again = await ask(sandbox, state, "facts", sandbox.databases.again);
      if ("findings" in again) return { ...outcome, findings: again.findings };
      return { ...outcome, findings: await then(sandbox.copy), recorded: { ...recorded, text: withFacts(recorded.text, steady(now.facts, again.facts)) } } as StageRun<DjangoState>;
    }
    const findings = [...outcome.findings, ...compareFacts(before.facts, now.facts, { moved: state.stage !== "foundation", accepted: state.settingsChanged })];
    return { ...outcome, findings: findings.length ? findings : await then(sandbox.copy) } as StageRun<DjangoState>;
  });
}

/* ------------------------------------------------------ business logic */

/** The application's own Python: no tests, migrations or scripts. Settings and URLs are compared exactly, while it runs. */
const isApplicationCode = (file: string) => file.endsWith(".py") && !/(^|\/)(tests?|migrations|\.venv|venv|settings)\/|(^|\/)(test_[^/]*|[^/]*_test|tests|conftest|factories|manage|asgi|wsgi|urls|settings\w*)\.py$/.test(file);

/** Compares the code the adoption started from with the committed code now. `foundation` is what Praxis writes itself. */
export function movedLogic(root: string, { startCommit }: Pick<DjangoState, "startCommit">, foundation: Tree): Promise<LogicReport> {
  const after = new Set(git(root, "ls-files", "-z").output.split("\0").filter((file) => file.endsWith(".py")));
  // The step gives the text of config/errors.py, so its conditions are Praxis's too.
  const given = new Map([...foundation, ["config/errors.py", { contents: Buffer.from(errorHandler(["feature"])), executable: false }]]) as Tree;
  return compareFunctions(root, startCommit, given, {
    isCode: isApplicationCode,
    // A URLconf by another name: its functions count, its addresses are compared elsewhere.
    read: (file, text) => (/^urlpatterns\s*\+?=/m.test(text) ? readPython(file, text).filter((unit) => unit.kind === "function" || unit.kind === "class") : readPython(file, text)),
    connect: (old, now, before) => connectPython(old, now, before, after),
  });
}

/* --------------------------------------------------- the start commands */

/** Lines of the hosting files that start something, and are not what they were: a host may have them itself. */
export async function changedHosting(root: string, { startCommit }: Pick<DjangoState, "startCommit">): Promise<ChangedCommand[]> {
  const read = (names: readonly string[], text: (file: string) => string) => new Map(names.filter((file) => file && !/\.(py|png|jpe?g|gif|svg|ico|woff2?|lock)$/.test(file)).map((file): [string, string] => [file, text(file)]));
  const before = hostingCommands(read(git(root, "ls-tree", "-r", "-z", "--name-only", startCommit).output.split("\0"), (file) => git(root, "show", `${startCommit}:./${file}`).output));
  const now = hostingCommands(read(git(root, "ls-files", "-z").output.split("\0"), (file) => (existsSync(path.join(root, file)) ? readFileSync(path.join(root, file), "utf8") : "")));
  const changed: ChangedCommand[] = [];
  // python manage.py migrate, where a host sets no DJANGO_SETTINGS_MODULE.
  const manage = (text: string | undefined) => { const name = defaultSettings(text); return name && `manage.py with ${name}, unless DJANGO_SETTINGS_MODULE is set`; };
  const [was, is] = [manage(git(root, "show", `${startCommit}:./manage.py`).output), manage(readText(path.join(root, "manage.py")))];
  if (was && was !== is) changed.push({ name: "manage.py", before: was, after: is ?? null });
  const used = new Set<{ line: string }>();
  for (const { file, line } of before) {
    const same = now.find((item) => item.file === file && item.line === line && !used.has(item));
    if (same) used.add(same);
    else {
      const other = now.find((item) => item.file === file && !used.has(item) && !before.some((old) => old.file === file && old.line === item.line));
      if (other) used.add(other);
      changed.push({ name: file, before: line, after: other?.line ?? null });
    }
  }
  return changed;
}

/* -------------------------------------------------------- the generators */

/** import-linter's rules name every feature, so they are written once the features are there. */
function importRules(copy: string): Finding[] {
  const record = parseArchitectureRecord(JSON.parse(readFileSync(path.join(copy, ARCHITECTURE_RECORD_FILE), "utf8")));
  const wanted = renderImportLinterConfig(record);
  const current = readTomlSection(readFileSync(path.join(copy, MANIFEST), "utf8"), "tool.importlinter");
  if (current?.trim() === wanted.trim()) return [];
  return [finding("import-rules", `The rules for imports are ${current === undefined ? "missing" : "not those for the features the project has"} (${record.features.join(", ")}).`, `${current === undefined ? `Add this at the end of ${MANIFEST}` : `Write this in the place of everything about [tool.importlinter] in ${MANIFEST}`}:\n${wanted}`, MANIFEST)];
}

/** The endpoint generator can add a route to every module the project had. */
export async function anchorFindings(copy: string): Promise<Finding[]> {
  const { features } = await loadGeneratorProject(copy, "endpoint");
  if (features.length === 0) return [finding("no-module", "There is no feature module in modules.", "Move the application's features there, one Django app each.", "modules")];
  const findings = importRules(copy);
  for (const feature of features) {
    try {
      await generateEndpoint(feature, "GET", "/praxis-adoption-trial", { cwd: copy, dryRun: true });
    } catch (error) {
      findings.push(finding("generators", `praxiflow add endpoint cannot work on ${feature}: ${(error as Error).message}`, "Give the module the files and the @praxis: anchor comments of modules/examples in the reference folder.", `modules/${feature}`));
    }
  }
  return findings;
}

/** A new feature, and a new route on every old one. */
export async function generateAll(copy: string): Promise<{ named: string; findings: Finding[] }> {
  const named = "praxiflow add resource and add endpoint";
  const { features } = await loadGeneratorProject(copy, "endpoint");
  try {
    await generateResource("praxis_trials", { cwd: copy, fields: "title:string,price:int" });
    for (const [index, feature] of features.entries()) await generateEndpoint(feature, "POST", `/praxis-adoption-trial-${index}/{id}`, { cwd: copy });
  } catch (error) {
    return { named, findings: [finding("generators", `A generator failed on the adopted project: ${(error as Error).message}`, "Correct what it names.")] };
  }
  return { named, findings: [] };
}
