import { existsSync, realpathSync } from "node:fs";
import { cp, mkdir, readdir, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { declaredEnv } from "../../../generators/convex/codegen";
import { generateFunction, generateInternal } from "../../../generators/function";
import { hasOwn } from "../../../generators/convex/source";
import { loadGeneratorProject } from "../../../generators/project";
import { generateResource } from "../../../generators/resource";
import { sha256 } from "../../../lifecycle/fingerprints";
import type { Tree } from "../../../lifecycle/tree";
import { frozenInstall } from "../../../verify/commands";
import type { Finding } from "../../../verify/types";
import { parseAnswers } from "../../answers";
import { proveBehaviour, reason, testCommand, TEST_TIMEOUT_MS } from "../../behaviour";
import { compareFunctions } from "../../functions";
import type { CodeUnit, LogicReport } from "../../logic";
import { readTypescript } from "../../logicTypescript";
import { git, readProject } from "../../repository";
import { projectEnvironment, withWorkspace } from "../../sandbox";
import { ADOPTION_FILE, ChangedCommand, finding, StageJob, StageRun } from "../../stack";
import { coveredFindings } from "../../steps";
import { LocalBackend, readFacts, withOneAddress } from "./backend";
import { BackendFacts, contractFindings, listFindings, uncheckedFunctions } from "./contract";
import { ConvexDetected, FOUNDATION_TABLES } from "./detect";
import type { ConvexPlan } from "./foundation";
import { functionFiles, functionRoute, readFunctions } from "./functions";
import { withStatements } from "./statements";
import { commandWithScripts, ConvexState, deployedValues, deploymentFindings, isHostScript, startedWith, startFindings } from "./state";

/*
 * The checks of a Convex adoption: what is read before anything runs, the
 * project on a local backend, the comparison of its functions by their paths,
 * and the generators.
 */

const readManifest = async (root: string): Promise<Record<string, string>> => ((JSON.parse(await readFile(path.join(root, "package.json"), "utf8")) as { scripts?: Record<string, string> }).scripts ?? {});

/** Files Praxis's commands cannot do without, so no exclude pattern may cover them. */
const NEEDED = /^convex\/(?!auth\.config\.ts$)|^eslint-rules\/|^eslint\.(architecture|config)\.mjs$/;

/** What stage 2 asks the agent to merge by hand. */
async function foundationFindings(root: string, state: ConvexState, plan: ConvexPlan): Promise<Finding[]> {
  if (!state.foundation?.some((file) => file.startsWith("convex/_shared/"))) return [];
  const findings: Finding[] = [];
  const { files } = await readProject(root);
  const code = [...files].filter(([file]) => /^convex\/(?!_generated\/|_shared\/).+\.ts$/.test(file)).map(([, text]) => text).join("\n");
  const missing = FOUNDATION_TABLES.filter((table) => !new RegExp(`\\b${table}\\s*:\\s*defineTable`).test(code));
  if (missing.length) findings.push(finding("schema", `The schema has no ${missing.join(" and no ")} table, which the new files in convex/_shared use.`, `Add inside defineSchema({ ... }):\n${plan.schema}`, "convex/schema.ts"));
  try {
    const declared = declaredEnv(files.get("convex/convex.config.ts") ?? "").map((item) => item.name);
    if (!["RATE_LIMIT_SECRET", "CORS_ALLOWED_ORIGINS"].every((name) => declared.includes(name))) {
      findings.push(finding("variables", "convex.config.ts does not declare the variables the new files in convex/_shared read.", `Add to defineApp({ env: { ... } }):\n${plan.variables}`, "convex/convex.config.ts"));
    }
  } catch (error) {
    findings.push(finding("variables", (error as Error).message, "Write the variable with the validators the message names.", "convex/convex.config.ts"));
  }
  return findings;
}

/** ESLint rules about the layers. The others judge how the old code works, and may be put on ESLint's list of what was there. */
const LAYER_RULE = /^praxis\/no-|^no-restricted-(imports|syntax)$|^@convex-dev\/no-process-env$/;
const SUPPRESSIONS = "eslint-suppressions.json";

/** Stages 3 and 4: what must hold before the project is worth running. */
async function movedFindings(root: string, state: ConvexState, plan: ConvexPlan, scripts: Readonly<Record<string, string>>): Promise<Finding[]> {
  const findings = coveredFindings(state.exclude, plan.tree.keys(), NEEDED);
  // praxiflow verify runs the lint script, and the layer rules are ESLint's.
  if (!/\beslint\b/.test(commandWithScripts(scripts.lint ?? "", scripts, ["lint"]))) findings.push(finding("lint", 'The "lint" script does not run ESLint, which has the layer rules of convex/.', 'Let it run "eslint convex tests" as well, after the project\'s own linter.', "package.json"));
  const text = await readFile(path.join(root, SUPPRESSIONS), "utf8").catch(() => undefined);
  if (text !== undefined) {
    let listed: Record<string, Record<string, unknown>> = {};
    try {
      listed = JSON.parse(text) as typeof listed;
    } catch (error) {
      findings.push(finding("suppressed", `The file is not valid JSON: ${(error as Error).message}`, "Let ESLint write it: npx eslint convex tests --suppress-all.", SUPPRESSIONS));
    }
    for (const [file, rules] of Object.entries(listed)) {
      const layers = Object.keys(rules).filter((rule) => LAYER_RULE.test(rule));
      if (layers.length) findings.push(finding("suppressed", `ESLint is told to accept a breach of the layers in ${file}: ${layers.join(", ")}.`, "Move the code to where the rule allows it, then take the entry out. Only rules about how the old code works may be on this list.", SUPPRESSIONS));
    }
  }
  return findings;
}

/** What a colleague's branch brought is old code too: the record lists it, or the checks would ask for edits of it. */
async function mergedFindings(root: string, state: ConvexState): Promise<Finding[]> {
  if (!state.merged?.length) return [];
  const { files } = await readProject(root);
  const { made } = readFunctions(files);
  return state.merged.flatMap((entry) => {
    const [kind, name] = [entry.slice(0, entry.indexOf(" ")), entry.slice(entry.indexOf(" ") + 1)];
    const [module, item] = kind === "function" ? name.split(":") : [undefined, name.replace(/\*path$/, "*")];
    const file = kind === "function" ? functionFiles(files).get(module!) : kind === "route" ? Object.keys(made).find((one) => made[one][item]) : undefined;
    // Gone, or in the record already.
    if (!file || state.adopted?.functions[file]?.[item]) return [];
    const test = kind === "function" ? `, and ${JSON.stringify(`${file.replace(/^convex\//, "")}:${item}`)} to ADOPTED in tests/foundation.test.ts when that file is there` : "";
    return [finding("merged-adopted", `"merged" has the ${kind} ${name} and "adopted" does not, so it would be held to the rules for new code.`, `Add to "functions" under "adopted": ${JSON.stringify({ [file]: { [item]: made[file]?.[item] ?? "a library" } })}${test}.`, ADOPTION_FILE)];
  });
}

export async function inspectConvex(root: string, state: ConvexState, plan: ConvexPlan): Promise<Finding[]> {
  const scripts = await readManifest(root);
  const deploys = deploymentFindings(state, scripts);
  if (state.stage === "behaviour") return deploys;
  return [...deploys, ...startFindings(state, scripts), ...(await mergedFindings(root, state)), ...(state.stage === "foundation" ? await foundationFindings(root, state, plan) : await movedFindings(root, state, plan, scripts))];
}

/* --------------------------------------------------- running the project */

/** Where the generated code Convex wrote for the project is, when the committed is another. */
export const generatedFolder = (root: string): string => path.join(os.tmpdir(), `praxis-adopt-generated-${sha256(realpathSync(root)).slice(0, 10)}`);

async function generatedFindings(root: string, copy: string, backend: string): Promise<Finding[]> {
  const folder = (base: string) => path.join(base, "convex", "_generated");
  const read = (base: string, file: string) => readFile(path.join(folder(base), file), "utf8").catch(() => undefined);
  const stale: string[] = [];
  for (const file of (await readdir(folder(backend))).filter((name) => /\.(js|d\.ts|ts)$/.test(name))) if ((await read(backend, file)) !== (await read(copy, file))) stale.push(file);
  const target = generatedFolder(root);
  await rm(target, { recursive: true, force: true });
  if (stale.length === 0) return [];
  await mkdir(target, { recursive: true });
  for (const file of stale) await cp(path.join(folder(backend), file), path.join(target, file));
  return [finding("generated-code", `convex/_generated is not what Convex generates from the code: ${stale.join(", ")}.`, `Copy what Convex wrote on the local backend, and commit it: cp ${target}/* convex/_generated/`, "convex/_generated")];
}

/** The functions and HTTP routes as one list of routes, for the behaviour tests. */
export const allRoutes = (state: Pick<ConvexState, "functions" | "routes">) => [...state.functions.map(({ path: name, ...rest }) => ({ method: "POST", path: functionRoute(name), ...rest })), ...state.routes];

const unset = (state: ConvexState): string => {
  const names = Object.entries(state.environment).filter(([, value]) => value === "").map(([name]) => name);
  return names.length ? ` No .env file is read here: give a test value under "environment" in ${ADOPTION_FILE} to the ones it needs of ${names.join(", ")}.` : "";
};

/** What the old functions were made with, by file: also those a library made, which the code does not show. */
async function adoptedFunctions(root: string, facts: BackendFacts): Promise<Record<string, Record<string, string>>> {
  const { files } = await readProject(root);
  const made = readFunctions(files).made;
  const modules = functionFiles(files);
  for (const name of Object.keys(facts.functions)) {
    const [module, item] = name.split(":");
    const file = modules.get(module);
    if (file && !made[file]?.[item]) (made[file] ??= {})[item] = "a library";
  }
  return Object.fromEntries(Object.entries(made).sort(([left], [right]) => (left < right ? -1 : 1)));
}

/** Installs the copy, gives it to a local backend, builds and tests it, and runs the behaviour tests. Stops at the first step that fails. */
export function runConvex(job: StageJob<ConvexState, ConvexDetected, ConvexPlan>, then: (copy: string) => Promise<Finding[]>): Promise<StageRun<ConvexState>> {
  const { root, state, detected, tests, recorded, progress } = job;
  const old = state.stage === "behaviour";
  const failed = (findings: Finding[]): StageRun<ConvexState> => ({ findings, coverage: [] });
  return withWorkspace(async (workspace) => {
    const copy = await workspace.copy(root);
    // As in a script of package.json: "tsc" is the project's.
    const tools = { PATH: [path.join(copy, "node_modules", ".bin"), process.env.PATH ?? ""].join(path.delimiter) };
    const env = (more: Record<string, string> = {}) => projectEnvironment({ ...tools, CONVEX_AGENT_MODE: "anonymous", ...Object.fromEntries(Object.entries(state.environment).filter(([, value]) => value !== "")), ...more });
    const perform = async (say: string, rule: string, command: string, fix: string): Promise<Finding[]> => {
      progress(say);
      const result = await workspace.run(command, copy, env());
      return result.code === 0 ? [] : [finding(rule, `"${command}" failed: ${reason(result)}`, `${fix}${unset(state)}`)];
    };
    const install = await perform("Installing the dependencies", "install", frozenInstall(detected.packageManager), `Run ${detected.packageManager} install and commit the lockfile.`);
    if (install.length) return failed(install);

    let count = 0;
    const fresh = () => LocalBackend.create(workspace, copy, `praxis-backend-${count += 1}`, deployedValues(state), unset(state));
    progress("Starting a local Convex backend (the first time, Convex downloads it) and pushing the project to it");
    let current = await fresh();
    if ("findings" in current) return failed(current.findings);
    const read = await current.backend.serve(readFacts);
    if ("findings" in read) return failed(read.findings);
    const facts = read.value;
    const before = recorded === undefined ? undefined : JSON.parse(recorded) as { backend: BackendFacts };
    const contract = before ? contractFindings(before.backend, facts, state.merged) : listFindings(facts, state);
    if (before && contract.length === 0) contract.push(...await generatedFindings(root, copy, current.backend.folder));
    if (contract.length) return failed(contract);

    if (state.app.build) {
      const built = await perform("Building", "build", state.app.build, old ? "The project must build before anything changes." : "Correct the file the message names.");
      if (built.length) return failed(built);
    }
    if (state.app.test) {
      const tested = await perform("Running the project's own tests", "tests", state.app.test, old ? "The project's tests must pass before anything changes. Correct them. For those that need a service adopt does not start, set app.test in praxis.adoption.json to a command that leaves them out by name, and list them under testsLeftOut." : "Correct the code; change a test only where it names a file that moved.");
      if (tested.length) return failed(tested);
    }

    const { record, ...proof } = await proveBehaviour({ state: { accepted: state.accepted, routes: allRoutes(state) }, tests, progress }, {
      async serve(use) {
        if ("findings" in current) return current;
        return current.backend.serve((addresses) => withOneAddress(addresses, use));
      },
      async again() {
        current = await fresh();
        return "findings" in current ? current.findings : [];
      },
      test: (file, address) => workspace.run(testCommand(file), copy, env({ BASE_URL: address }), TEST_TIMEOUT_MS),
    }, before && parseAnswers(JSON.stringify({ ...before, backend: undefined })));
    if (proof.findings.length) return proof;
    const findings = await then(copy);
    if (!record) return { ...proof, findings };
    return {
      ...proof,
      findings,
      recorded: {
        text: `${JSON.stringify({ ...record, backend: facts }, null, 1)}\n`,
        state: { adopted: { functions: await adoptedFunctions(root, facts) }, unchecked: uncheckedFunctions(facts), started: startedWith(state, await readManifest(root)) },
      },
    };
  });
}

/* ------------------------------------------------------ business logic */

/** TypeScript of the project, the frontend's too: no tests, settings or generated code. */
const isApplicationCode = (file: string) => /\.[cm]?tsx?$/.test(file) && !/\.d\.[cm]?ts$|(^|\/)(tests?|__tests__|__mocks__|_generated|generated)\/|\.(test|spec|config|helpers|setup)\./.test(file);

/** The functions there were are known by their paths, and each handler with its function, wherever the code went. */
function nameFunctions(known: ReadonlySet<string>, ...sides: Array<readonly CodeUnit[]>): void {
  for (const units of sides) {
    for (const unit of units) {
      const registered = unit.kind === "value" ? unit : unit.name === "handler" && unit.parent?.kind === "value" ? unit.parent : undefined;
      const module = registered && /^convex\/(.+)\.[cm]?tsx?$/.exec(registered.file)?.[1];
      const name = `${module}:${registered?.name}`;
      if (known.has(name)) unit.route = unit === registered ? `${name} (its registration)` : name;
    }
  }
}

/** Compares the code the adoption started from with the committed code now. */
export const movedLogic = (root: string, state: Pick<ConvexState, "startCommit">, foundation: Tree): Promise<LogicReport> =>
  compareFunctions(root, state.startCommit, foundation, {
    isCode: isApplicationCode,
    read: readTypescript,
    connect: (old, now, before) => nameFunctions(new Set(readFunctions(before).functions.map((item) => item.path)), old, now),
    also: (report, before, after) => withStatements(report, before, after, foundation, isApplicationCode),
  });

/** Scripts that are not what they were, but for those the steps ask to change and those a host runs, which may not change. */
export async function changedScripts(root: string, state: Pick<ConvexState, "startCommit">): Promise<ChangedCommand[]> {
  const before = git(root, "show", `${state.startCommit}:./package.json`);
  if (!before.ok) return [];
  const now = await readManifest(root);
  return Object.entries((JSON.parse(before.output) as { scripts?: Record<string, string> }).scripts ?? {})
    .filter(([name, command]) => now[name] !== command && !isHostScript(name, command) && !/^(pre|post)?(test|lint|format|check|type|verify)/.test(name))
    .map(([name, command]) => ({ name, before: command, after: now[name] ?? null }));
}

/* -------------------------------------------------------- the generators */

/** The function generator can work on every feature the project has. */
export async function anchorFindings(copy: string): Promise<Finding[]> {
  const { features } = await loadGeneratorProject(copy, "function");
  if (features.length === 0) return [finding("no-module", "There is no feature folder in convex/.", "Move what the functions do there: one folder each, with a handler.ts.", "convex")];
  const findings: Finding[] = [];
  for (const feature of features) {
    if (!existsSync(path.join(copy, "convex", feature, "handler.ts"))) continue; // The architecture check says so.
    try {
      await generateFunction(feature, "praxisAdoptionTrial", { cwd: copy, auth: "user", kind: "query", dryRun: true });
      const tests = await readFile(path.join(copy, "convex", feature, "handler.test.ts"), "utf8");
      const own = ["convexTest", "schema", "modules"].filter((name) => hasOwn(tests, name));
      if (own.length) findings.push(finding("generators", `The tests praxiflow add writes into this file use convexTest, schema and modules as convex/examples/handler.test.ts imports them, and the file has ${own.join(" and ")} of its own.`, `Import ${own.join(" and ")} as that file does. import.meta.glob in a feature folder names the files of that folder in another way, and convex-test does not find them.`, `convex/${feature}/handler.test.ts`));
    } catch (error) {
      findings.push(finding("generators", `praxiflow add function cannot work on ${feature}: ${(error as Error).message}`, "Give the feature the files of convex/examples in the reference folder: handler.ts and handler.test.ts.", `convex/${feature}`));
    }
  }
  return findings;
}

/** A new feature, and a new function and an internal one in every old one. */
export async function generateAll(copy: string): Promise<{ named: string; findings: Finding[] }> {
  const named = "praxiflow add resource, add function and add internal";
  const { features } = await loadGeneratorProject(copy, "function");
  try {
    await generateResource("praxis_trials", { cwd: copy, fields: "title:string,price:int" });
    for (const feature of features) {
      await generateFunction(feature, "praxisAdoptionTrial", { cwd: copy, auth: "user", kind: "mutation" });
      await generateInternal(feature, "praxisAdoptionTask", { cwd: copy });
    }
  } catch (error) {
    return { named, findings: [finding("generators", `A generator failed on the adopted project: ${(error as Error).message}`, "Correct what it names.")] };
  }
  return { named, findings: [] };
}
