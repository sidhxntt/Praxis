import { existsSync, realpathSync } from "node:fs";
import { chmod, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import type { FeatureStep } from "../cli/feature";
import { praxisVersion } from "../config/record";
import { PraxisConfig, validateConfig } from "../config/schema";
import { ARCHITECTURE_RECORD_FILE, DECISIONS_DIRECTORY } from "../foundation";
import { generationDate, recordedDecisions } from "../generator/foundation";
import { generateEndpoint } from "../generators/endpoint";
import { FEATURE_NAME, RESERVED_FEATURES } from "../generators/names";
import { loadGeneratorProject } from "../generators/project";
import { generateResource } from "../generators/resource";
import { FINGERPRINTS_FILE, fingerprintsDigest, fingerprintTree, serializeFingerprints, sha256 } from "../lifecycle/fingerprints";
import { CONFIG_FILE } from "../lifecycle/project";
import { createPathMatcher, Tree, TreeFile } from "../lifecycle/tree";
import { loadVerifyProject } from "../verify/project";
import { runVerify } from "../verify/runner";
import type { Finding } from "../verify/types";
import { ADOPTION_FILE, defaultBranch, Detected, git } from "./detect";
import { acceptedLine, ANSWERS_FILE } from "./answers";
import { composeServed, isRecordFile, MIGRATION } from "./foundation";
import { CodeUnit, compareLogic, logicMarkdown, LogicReport, logicSummary } from "./logic";
import { readTypescript } from "./logicTypescript";
import { findRoutes } from "./routes";
import type { AdoptionState } from "./stages";

/*
 * Stages 3 and 4: the project becomes a Praxis project. The records and the
 * agent files are first written to the copy the checks run in, so praxiflow
 * verify, doctor and the generators judge the project exactly as they will
 * once they are in place; they reach the project itself only when it passes.
 */

/** Files Praxis's commands cannot do without, so no exclude pattern may cover them. */
const NEEDED = /^src\/|^openapi\/|^prisma\/schema\.prisma$|^test\/support\/|^test\/integration\/support\.ts$|^\.dependency-cruiser\.cjs$/;

const problem = (rule: string, message: string, fix: string, file: string | null = ADOPTION_FILE): Finding => ({ file, line: null, rule: `adopt/${rule}`, message, fix });

/** A script of package.json that ran a built file when the adoption started, and does not run it the same way now. */
export interface ChangedCommand {
  name: string;
  before: string;
  /** Null when the script is gone. */
  after: string | null;
}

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
  const tree = await composeServed(configOf({ ...state, exclude: [] }), state, undefined, templatesRoot);
  await rm(target, { recursive: true, force: true });
  const served = matchingAsBefore(tree, state.matching);
  await writeTree(target, state.folder ? new Map([...served].filter(([file]) => !file.startsWith(".github/"))) : served);
  if (state.folder) await writeTree(target, repositoryFiles(tree, state.folder, defaultBranch(root) ?? "main"));
  // Its SQL needs the project's Prisma, and is not what the example is for.
  const prisma = { diff: async () => "", generate: async () => undefined };
  await generateResource("examples", { cwd: target, fields: "title:string", prisma });
  await generateEndpoint("examples", "GET", "/examples/count", { cwd: target });
  return target;
}

const REPOSITORY = "for-the-repository-root";
const slug = (folder: string) => folder.replace(/[^A-Za-z0-9]+/g, "-");
/** Where the reference folder has the CI workflow of a project in a folder. */
const workflowFor = (folder: string) => `.github/workflows/${slug(folder)}.yml`;

/**
 * Praxis's CI workflow and Dependabot settings for a project in a folder.
 * GitHub reads both at the repository's root only, so they are the same files
 * with the folder named. The secret scan is left out: it covers the whole
 * repository, which is not the project's to decide.
 */
export function repositoryFiles(tree: Tree, folder: string, branch: string): Tree {
  const text = (file: string) => tree.get(file)!.contents.toString("utf8");
  const change = (contents: string, pairs: Array<[string | RegExp, string]>) => pairs.reduce((result, [from, to]) => {
    if (result.split(from).length !== 2) throw new Error(`The Express template's CI files no longer have this once: ${String(from)}`);
    return result.replace(from, () => to);
  }, contents);
  const workflow = workflowFor(folder);
  const paths = `    paths: ["${folder}/**", "${workflow}"]\n`;
  return new Map([
    [`${REPOSITORY}/${workflow}`, change(text(".github/workflows/ci.yml"), [
      ["name: CI\n", `name: ${slug(folder)}\n`],
      ["    branches: [main]\n  pull_request:\n", `    branches: [${JSON.stringify(branch)}]\n${paths}  pull_request:\n${paths}`],
      ["\nconcurrency:\n  group: ci-", `\n# Every command below runs in the project's folder.\ndefaults:\n  run:\n    working-directory: ${folder}\n\nconcurrency:\n  group: ${slug(folder)}-`],
      [/ {2}secrets:\n(?: {4}.*\n|\n)*(?= {2}check:)/, ""],
      ["          directory: .\n", `          directory: ${folder}\n`],
      ["config_file: .checkov.yaml", `config_file: ${folder}/.checkov.yaml`],
    ])],
    [`${REPOSITORY}/.github/dependabot.yml`, text(".github/dependabot.yml").replace(/(package-ecosystem: (?!github-actions).*\n {4}directory: )\//g, `$1/${folder}`)],
  ].map(([file, contents]) => [file, { contents: Buffer.from(contents), executable: false }]));
}

/** The reference matches paths as the old application did: Praxis's own matches them exactly, and Express does not. */
function matchingAsBefore(tree: Tree, matching: AdoptionState["matching"]): Tree {
  const [slash, letters] = [matching?.trailingSlash === "same", matching?.letterCase === "same"];
  if (!slash && !letters) return tree;
  const changed = new Map(tree);
  const change = (file: string, edit: (text: string) => string) => {
    const written = tree.get(file)!;
    changed.set(file, { ...written, contents: Buffer.from(edit(written.contents.toString("utf8"))) });
  };
  const options = [...(slash ? [] : ["strict: true"]), ...(letters ? [] : ["caseSensitive: true"])].join(", ");
  change("src/http/router.ts", (text) => text.replace("Router({ strict: true, caseSensitive: true })", options ? `Router({ ${options} })` : "Router()"));
  change("src/app.ts", (text) => {
    const kept = [...(slash ? [] : ['  app.set("strict routing", true);\n']), ...(letters ? [] : ['  app.set("case sensitive routing", true);\n'])].join("");
    return text.replace(/ {2}\/\/ [^\n]*paths match exactly[^\n]*\n(?: {2}app\.set\("(?:strict|case sensitive) routing", true\);\n)+/, () => kept);
  });
  return changed;
}

/** What the project does without by default, because it has its own or because it would change more than its architecture. */
export function proposedExclude(detected: Detected, foundation: Tree): string[] {
  const exclude = [...foundation.keys()].filter((file) => MIGRATION.test(file)).map((file) => `${path.posix.dirname(file)}/`);
  // Read at the repository's root only, where the project's own go.
  if (detected.folder) exclude.push(".github/", ".gitleaks.toml");
  else if (detected.deployment.some((file) => file.startsWith(".github/workflows/"))) exclude.push(...[...foundation.keys()].filter((file) => file.startsWith(".github/workflows/")));
  // engine-strict makes an install fail on a machine or host with another npm.
  return [...exclude, ".npmrc"];
}

/** The prefix the project's API is under: what every route but the probes shares. */
export function apiPrefixFor(routes: ReadonlyArray<{ path: string }>): string {
  const paths = routes.map((route) => route.path.split("/").slice(1)).filter((parts) => !/^(health\w*|live\w*|ready\w*|ping|status|metrics|favicon\.ico|)$/.test(parts[0]));
  const shared: string[] = [];
  for (let index = 0; paths.length > 0 && paths.every((parts) => parts.length > index + 1 && parts[index] === paths[0][index]); index += 1) {
    if (!/^(api|rest|v\d+)$/.test(paths[0][index])) break;
    shared.push(paths[0][index]);
  }
  return shared.length ? `/${shared.join("/")}` : "";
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
  const text = (contents: string): TreeFile => ({ contents: Buffer.from(contents), executable: false });
  for (const file of [ADOPTION_FILE, ANSWERS_FILE]) await rm(path.join(copy, file), { force: true });
  const numbers = Object.keys(await recordedDecisions(copy)).map((file) => Number(/(\d{4})-[^/]*$/.exec(file)?.[1] ?? 0));
  const decision = `${DECISIONS_DIRECTORY}/${String(Math.max(1, ...numbers) + 1).padStart(4, "0")}-adopt-praxis.md`;
  written.set(decision, text(decisionRecord(decision, state, commands, logic)));
  await writeTree(copy, written);

  const tree = await composeServed(configOf(state), state, copy, templatesRoot);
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

/* ------------------------------------------------------ business logic */

/** The application's own TypeScript: no tests, settings or generated clients. */
const isApplicationCode = (file: string) => /\.[cm]?ts$/.test(file) && !/\.d\.[cm]?ts$|(^|\/)(tests?|__tests__|__mocks__|generated)\/|\.(test|spec|config)\./.test(file);
/** Both words: someone may also ask not to edit the order of some rules. */
const GENERATED = /@generated|(file|code) (is|was) (auto-?|automatically )?generated|generated[^]{0,200}do not (edit|modify)|do not (edit|modify)[^]{0,200}generated/i;

/** Compares the code the adoption started from with the committed code now (logic.ts). `foundation` is what Praxis writes itself. */
export async function movedLogic(root: string, state: Pick<AdoptionState, "startCommit" | "apiPrefix">, foundation: Tree): Promise<LogicReport> {
  const names = (output: string) => output.split("\0").filter(isApplicationCode).sort();
  const before = new Map(names(git(root, "ls-tree", "-r", "-z", "--name-only", state.startCommit).output).map((file) => [file, git(root, "show", `${state.startCommit}:./${file}`).output]));
  const after = new Map(await Promise.all(names(git(root, "ls-files", "-z").output).map(async (file): Promise<[string, string]> => [file, await readFile(path.join(root, file), "utf8").catch(() => "")])));
  const known = new Map([...foundation].filter(([file]) => isApplicationCode(file)).map(([file, { contents }]) => [file, contents.toString("utf8")]));
  const unread = new Set<string>();
  const read = (files: ReadonlyMap<string, string>): CodeUnit[] => [...files].flatMap(([file, text]) => {
    if (GENERATED.test(text.slice(0, 600))) return [];
    try {
      return readTypescript(file, text);
    } catch {
      unread.add(file);
      return [];
    }
  });
  const old = read(before);
  const now = read(after);
  nameRoutes(old, now, findRoutes(before).routes, state.apiPrefix);
  return compareLogic({ before: old, after: now, known: read(known), unread: [...unread] });
}

/** Gives the handler of a route the route's address, in the old code and in the new, where modules write their paths below the prefix. */
function nameRoutes(old: readonly CodeUnit[], now: readonly CodeUnit[], routes: ReadonlyArray<{ method: string; path: string; source: string }>, prefix: string): void {
  // The name of a parameter may change, and Express does not mind a slash at the end.
  const address = (method: string, route: string) => `${method} ${route.replace(/:[A-Za-z_]\w*/g, ":").replace(/(.)\/$/, "$1")}`;
  const known = new Map(routes.map((route) => [address(route.method, route.path), `${route.method} ${route.path}`]));
  for (const unit of old) {
    const route = unit.name ? undefined : routes.find((item) => item.source === `${unit.file}:${unit.line}`);
    if (route) unit.route = `${route.method} ${route.path}`;
  }
  for (const unit of now) {
    const [, method, route] = (!unit.name && /^(\w+) (\/.*)$/.exec(unit.label)) || [];
    if (method) unit.route = known.get(address(method.toUpperCase(), `${prefix}${route}`)) ?? known.get(address(method.toUpperCase(), route));
  }
}

/** Patterns that would hide what the Praxis commands work on. */
export function excludeFindings(state: AdoptionState, foundation: Iterable<string>): Finding[] {
  const covers = createPathMatcher(state.exclude);
  return [...foundation].filter((file) => NEEDED.test(file) && covers(file)).map((file) =>
    problem("exclude", `"exclude" covers ${file}, which the Praxis commands work on.`, "Take the pattern out, and give the project that file; it may differ from Praxis's."));
}

/** praxiflow verify on the copy. Everything it says must be dealt with, notes included: an adoption ends without exceptions. */
export async function verifyCopy(copy: string, fast: boolean, progress: (text: string) => void): Promise<Finding[]> {
  const { report } = await runVerify({
    project: loadVerifyProject(copy),
    fast,
    praxisVersion: praxisVersion(),
    // In CI, and with this variable, verify uses a database it was given. An adoption gives it none.
    env: { ...process.env, CI: undefined, PRAXIS_VERIFY_DATABASE_URL: undefined },
    listener: { stepFinished: (step, result) => progress(`  verify: ${step.title}${result.ok ? "" : ": failed"}`) },
  });
  return report.steps.flatMap((step) => step.findings);
}

/** The endpoint generator can add a route to every module the project had. */
export async function anchorFindings(copy: string): Promise<Finding[]> {
  const { features } = await loadGeneratorProject(copy, "endpoint");
  if (features.length === 0) return [problem("no-module", "There is no feature module in src/modules.", "Move the application's features there, one folder each.", "src/modules")];
  const findings: Finding[] = [];
  for (const feature of features) {
    try {
      await generateEndpoint(feature, "GET", "/praxis-adoption-trial", { cwd: copy, dryRun: true });
    } catch (error) {
      findings.push(problem("generators", `praxiflow add endpoint cannot work on ${feature}: ${(error as Error).message}`, "Give the module the files and the @praxis: anchor comments of src/modules/examples in the reference folder.", `src/modules/${feature}`));
    }
  }
  return findings;
}

/** A new feature and a new route on every old one, in the copy, and everything still passes. */
export async function tryGenerators(copy: string, progress: (text: string) => void): Promise<Finding[]> {
  const { features } = await loadGeneratorProject(copy, "endpoint");
  progress("Trying the generators");
  try {
    await generateResource("praxis_trials", { cwd: copy, fields: "title:string,price:int" });
    // Every module: what one lacks, such as an import, shows only when its new code is compiled.
    for (const [index, feature] of features.entries()) await generateEndpoint(feature, "POST", `/praxis-adoption-trial-${index}/{id}`, { cwd: copy });
  } catch (error) {
    return [problem("generators", `A generator failed on the adopted project: ${(error as Error).message}`, "Correct what it names.", null)];
  }
  return (await verifyCopy(copy, true, progress)).map((item) => ({ ...item, message: `After praxiflow add resource and add endpoint, in the copy: ${item.message}` }));
}

const commandLine = ({ name, before, after }: ChangedCommand) => `\`${name}\` ran \`${before}\`${after === null ? ", and is gone" : ` and runs \`${after}\``}.`;

function decisionRecord(file: string, state: AdoptionState, commands: readonly ChangedCommand[], logic?: LogicReport): string {
  const list = (items: readonly string[]) => items.map((item) => `- ${item}`).join("\n");
  const section = (title: string, text: string, items: readonly string[]) => (items.length ? `## ${title}\n\n${text}\n\n${list(items)}\n\n` : "");
  return `# ${Number(path.basename(file).slice(0, 4))}. Adopt the Praxis architecture

${list(["Status: accepted", `Date: ${generationDate()}`, `Recorded by: Praxis ${praxisVersion()}, \`praxiflow adopt\``])}

## Context

This API was not generated by Praxis. It was moved to the Praxis architecture in place, starting from commit ${state.startCommit.slice(0, 12)}.

## Decision

${list([
    "The code is in the layers of ARCHITECTURE.md. The URLs, the answers, the environment variables and the database tables are what they were; `test/behaviour` was written against the old code and passes unchanged on the new.",
    `The API stays under ${state.apiPrefix || "the root"}.`,
    ...(state.folder ? [`The project is the folder \`${state.folder}/\` of its repository. Praxis works on nothing outside it.`] : []),
    `Praxis leaves these files to the project: ${state.exclude.map((item) => `\`${item}\``).join(", ") || "none"}.`,
  ])}

## Kept as it was

A new Praxis project has the following. Adoption changes no behaviour, so this API does not have what it lacked before. Correct this list, then decide on each one as a change of its own:

${list([
    "Rate limits, a global one and a stricter one for sign-in (`src/http/middleware/rate-limit.ts`)",
    "Security headers (`src/http/middleware/security-headers.ts`)",
    "An allow-list of CORS origins (`src/http/middleware/cors.ts`, `CORS_ORIGIN`)",
    "A body limit set by `HTTP_BODY_LIMIT_BYTES` (`src/http/middleware/body-limit.ts`)",
    "The error envelope of `src/http/errors.ts` on the routes that were there before; new modules use it",
  ])}

${section("Answers that changed", "The person accepted these when the project was adopted. Every other answer has the shape it had: \`praxiflow adopt\` recorded the fields, types and headers of the old code's answers and compared them.", (state.accepted ?? []).map(acceptedLine))}${section("Commands that changed", "A host that has one of the old lines itself, instead of the name of the script, must get the new one before this is deployed.", commands.map(commandLine))}${section("Tests that were left out", "These need a service that did not run during the adoption, so nothing here says whether they pass on the new code. Run them before this is merged.", (state.testsLeftOut ?? []).map((name) => `\`${name}\``))}${logicSection(logic)}## Reasons

Write why the project adopts Praxis now, and what was left for later.
`;
}

const LOGIC_SECTION = "Code to read";

function logicSection(logic: LogicReport | undefined): string {
  if (!logic?.functions.length) return "";
  return `## ${LOGIC_SECTION}

The adoption moves and splits code and does not change what it decides. \`praxiflow adopt\` compared the functions of the old code with the new. ${logicSummary(logic)} Splitting code changes it a little by necessity, so an entry is something to look at, not a mistake. Read each one, put back what nobody asked for, and write the reason beside what stays.

${logicMarkdown(logic.functions)}

`;
}

/* ------------------------------------------------- what the agent does next */

/** The owner's rule for the whole adoption. */
export const LOGIC_RULE = "Move files, split them, and correct imports and wiring as much as the layers need. Do not change business logic: no condition, calculation, query or message, and not the order in which things happen. When something looks like a bug or unsafe, leave it as it is and tell the person.";

/** Which routes belong together: by the first part of their path under the prefix. */
function features(state: AdoptionState): string {
  const groups = new Map<string, string[]>();
  for (const route of state.routes) {
    if (state.apiPrefix && !route.path.startsWith(`${state.apiPrefix}/`)) continue;
    const parts = route.path.slice(state.apiPrefix.length).split("/").filter((part) => part && !/^(api|v\d+)$/.test(part) && !/^[:*{]/.test(part));
    const name = featureName(parts[0] ?? "root");
    groups.set(name, [...(groups.get(name) ?? []), `${route.method} ${route.path}`]);
  }
  return [...groups].map(([name, routes]) => `${name} (${routes.join(", ")})`).join("; ");
}

/** A folder name the generators accept. */
function featureName(part: string): string {
  const name = part.toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^[^a-z]+|_+$/g, "") || "root";
  return RESERVED_FEATURES.has(name) ? `${name}_status` : name;
}

/** How the routers of the project must match paths. */
function matchingStep({ matching }: AdoptionState): string {
  const said = (what: string, how: string | undefined) => (how === undefined ? undefined : how === "same" ? `does not mind ${what}` : `minds ${what}`);
  const known = [said("a trailing slash", matching?.trailingSlash), said("the letter case of a path", matching?.letterCase)].filter(Boolean);
  return known.length === 2 || matching?.trailingSlash === matching?.letterCase && known.length
    ? `Match paths as today: the application ${known.join(" and ")}, and the reference is written that way. Give your own routers the same options as src/http/router.ts; the generators read them there. The probes of src/http/health.ts are new and stay exact.`
    : `Match paths as today${known.length ? ` (the application ${known[0]})` : ""}: Express's Router() minds neither a trailing slash nor the letter case, and Router({ strict: true, caseSensitive: true }), which Praxis writes, minds both. Give each router the options it had; the probes of src/http/health.ts are new and stay exact.`;
}

export function moveSteps(state: AdoptionState, reference: string, detected?: Pick<Detected, "deployment">): FeatureStep[] {
  const elsewhere = (detected?.deployment ?? []).filter((file) => file.startsWith("../"));
  const outside = state.routes.filter((route) => state.apiPrefix && !route.path.startsWith(`${state.apiPrefix}/`)).map((route) => `${route.method} ${route.path}`);
  return [
    { do: `The rule for this stage: ${LOGIC_RULE} When the stage passes, adopt compares every function with the old code and lists the conditions, calculations, queries, numbers and texts that are gone, changed or new.` },
    { file: reference, do: "This folder has what Praxis writes for a new project with this configuration, to read and copy from; nothing in it belongs to the project. Read AGENTS.md and ARCHITECTURE.md there first. src/modules/examples is a generated module: the shape every feature takes, with the @praxis: comments the generators need." },
    { file: "src/modules/<feature>/", do: `Move one feature at a time, and commit each: index.ts with its router factory, routes.ts (HTTP only), service.ts (rules), repository.ts (the only file that uses the database), schemas.ts, errors.ts and a test beside them. Keep every @praxis: comment of the example. By their paths, the features could be: ${features(state)}. Join or split them where the code says otherwise. A folder's name is made of lowercase letters, digits and underscores (${FEATURE_NAME.source}); ${[...RESERVED_FEATURES].slice(0, 4).join(", ")} are taken.` },
    { file: "src/modules/<feature>/routes.ts, src/http/router.ts", do: `Write each path in full below ${state.apiPrefix || "the root"}, router.get("/orders/:id", ...), and mount every module without a path of its own: router.use(createOrdersRouter(deps)). The generators add routes that way, and a module mounted under a path would serve them somewhere else. ${matchingStep(state)}` },
    { file: "src/lib, src/middleware, src/services, src/worker and the like", do: "Praxis has no such folders. What talks to another system goes to src/platform; middleware to src/http/middleware; a service to the module that owns its data, exported from that module's index.ts when others use it; a helper of one module into that module. A background worker goes to src/jobs, with its handlers in the modules' jobs.ts. Keep the names of the npm scripts that start things: a host may have the line itself, so adopt lists every command that changed, in the decision record and at the end." },
    { file: "src/config/index.ts", do: "Add the variables the application reads, under the names they have now, and pass the values on. Nothing outside src/config and src/server.ts reads process.env. No variable may become required, or be refused in production, that was not." },
    { file: "src/platform/", do: "Move what talks to other systems here, one adapter each. Use the database of src/platform/database.ts, then remove the old Prisma client and its generator; repositories keep the same models and queries." },
    { file: "src/app.ts, src/http/router.ts, src/server.ts", do: `Copy the three from the reference and merge the application in: the router mounts each module under ${state.apiPrefix || "the root"}. Keep today's behaviour: do not turn on Praxis's rate limits, security headers, CORS rules or body limit where the application has none, keep its own values where it has some, and keep its error format on its own routes. AppError, which new modules throw, gets Praxis's error handler.${outside.length ? ` Routes outside the prefix (${outside.join(", ")}) go in a router in src/http that src/app.ts mounts.` : ""} Then delete the old entry file and point the start script at the new one.` },
    { file: "src/config/index.ts", do: "Keep the server's own timeouts, which no test sees: a long answer or a load balancer may depend on them. Set the defaults of HTTP_REQUEST_TIMEOUT_MS, HTTP_HEADERS_TIMEOUT_MS and HTTP_KEEP_ALIVE_TIMEOUT_MS to what the old entry file gives requestTimeout, headersTimeout and keepAliveTimeout. Where it sets none, use Node's own: 300000, 60000 and 5000." },
    { file: "openapi/openapi.yaml", do: "Describe every route, with the answers it gives today." },
    { file: "package.json, test/, and the tool settings", do: "Copy the missing scripts, packages, tests and settings from the reference: test/, vitest.config.ts, eslint.config.js, .prettierrc.json, .prettierignore, .dependency-cruiser.cjs, tsconfig.json and tsconfig.build.json. Merge where the project has its own. Bring its tests to Vitest, or run both from the test script. test/support/app.ts builds your own createApp with test doubles, so every copied and generated test runs against the real application: give buildApp whatever createApp needs. Change a copied test where it expects a limit, a header or an error format this API does not have, and no other way. test/behaviour stays as it is, so add it to .prettierignore, and keep that file's other rules: they leave the files Praxis writes to Praxis." },
    { file: "Dockerfile, docker-compose.yml, .dockerignore, .env.example", do: "Merge these with the reference's, so docker compose up starts PostgreSQL, applies the migrations and starts the API. How the image is started and which port it uses must suit the present hosting." },
    ...(state.folder ? [{ file: "docker-compose.yml, Dockerfile", do: `Both are for ${state.folder}/ alone: the image is built with that folder as its context. If docker-compose.yml is new here, begin it with "name: ${String(state.config.name)}"; otherwise Compose names the containers and the data after the folder, and a ${path.posix.basename(state.folder)}/ of another repository on the same computer would share them.` }] : []),
    ...(elsewhere.length ? [{ file: elsewhere.join(", "), do: `These files outside the project name its folder. Correct what builds, starts or deploys it from an old path, and nothing else in them. Tell the person which you changed.` }] : []),
    { file: ADOPTION_FILE, do: `Under "exclude", list the files of the reference the project keeps as its own or does without (now: ${state.exclude.join(", ")}). If Compose names the API's service or port differently, set "runtime". Tell the person what you exclude.` },
    { do: `Run praxiflow adopt --next whenever you like: until everything passes it lists what is left, and changes nothing. Commit first. It runs the behaviour tests, compares every answer with what the old code gave (${ANSWERS_FILE}), then runs praxiflow verify --fast on a copy that has the Praxis records.` },
  ];
}

/** What the agent does with the list of changed code. */
export const logicStep = (file: string): FeatureStep => ({ file, do: `Show the person the whole list of code to read, under "${LOGIC_SECTION}": for each entry, say in a few words what differs and why. Put back every change that the move did not need, and take its entry out. Write the reason beside each one that stays. Do not decide for the person that one does not matter.` });

export function handoverSteps(state: AdoptionState, commands: readonly ChangedCommand[] = [], place?: { reference: string; detected: Pick<Detected, "deployment">; foundation: Tree }, logic?: LogicReport): FeatureStep[] {
  return [
    ...(logic?.functions.length ? [logicStep(`${DECISIONS_DIRECTORY}/`)] : []),
    { file: `${DECISIONS_DIRECTORY}/`, do: "Complete the adoption's decision record: correct what was kept as it was, and write the reasons with the person." },
    { file: "AGENTS.md, CLAUDE.md, README.md", do: "Where the project had its own, join in what the reference folder's say about the layers, the generators and praxiflow verify. Correct the README where it names an old path or command." },
    ...(state.exclude.some((item) => item.startsWith(".github/workflows/")) ? [{ file: ".github/workflows/", do: "Add this step to the project's own CI, after its install step. It needs a PostgreSQL service and DATABASE_URL, as in the reference's ci.yml. Correct every step, and every file of your hosting, that names an old path.", code: `- run: npx --yes praxiflow@${praxisVersion()} verify --fast` }] : []),
    ...(state.folder && place ? repositorySteps(state.folder, place.reference, place.detected, place.foundation) : []),
    ...(commands.length ? [{ do: `Tell the person that these commands changed. A host that has the old line itself must get the new one before this is deployed:\n${commands.map((command) => `- ${commandLine(command)}`).join("\n")}` }] : []),
    ...(state.testsLeftOut?.length ? [{ do: `Tell the person which of the project's tests did not run during the adoption, and run them where their services are: ${state.testsLeftOut.join(", ")}.` }] : []),
    { do: "Commit, then run praxiflow adopt --next. In a copy, it runs praxiflow verify in full (Docker builds and starts the API), then adds a resource and an endpoint and verifies again. When all of it passes, the adoption is finished." },
  ];
}

/** What only the repository's root can hold, for a project in a folder: four files, which the agent changes. */
function repositorySteps(folder: string, reference: string, { deployment }: Pick<Detected, "deployment">, foundation: Tree): FeatureStep[] {
  const up = path.posix.relative(folder, "");
  const has = deployment.filter((file) => file.startsWith(`${up}/.github/workflows/`));
  const workflow = workflowFor(folder);
  return [
    has.length
      ? { file: has.join(", "), do: `Add this step to the job that tests ${folder}/, after its install step. The job needs a PostgreSQL service and DATABASE_URL, as in ${path.join(reference, REPOSITORY, workflow)}, which is Praxis's own workflow for this folder: use that instead if the present one does less.`, code: `- run: npx --yes praxiflow@${praxisVersion()} verify --fast\n  working-directory: ${folder}` }
      : { file: `${up}/${workflow}`, do: `Copy ${path.join(reference, REPOSITORY, workflow)} here: GitHub reads workflows at the repository's root only. It runs when ${folder}/ changes; take its two "paths" lines out if the check must pass on every pull request.` },
    { file: `${up}/.github/dependabot.yml`, do: `Add the entries for ${folder}/ from ${path.join(reference, REPOSITORY, ".github/dependabot.yml")}, if the repository uses Dependabot.` },
    {
      file: `${up}/AGENTS.md and ${up}/CLAUDE.md`,
      do: "Add this to the ones that exist, so an agent that is opened at the repository's root finds the project. If neither exists, ask the person before you create one.",
      code: `## ${folder}/\n\n\`${folder}/\` is a Praxis project: an Express backend with layers, generators and checks of its own. Read \`${folder}/AGENTS.md\` before you change anything in it, and run its commands in that folder. With the \`praxiflow\` MCP tools, pass \`"project": "${folder}"\`.`,
    },
    { file: `${up}/.mcp.json`, do: "Agents read this file from the folder they are opened in. If people open the repository's root, add these two servers there; ask the person first.", code: foundation.get(".mcp.json")!.contents.toString("utf8").trimEnd() },
  ];
}

export function finishedSteps(undecided: LogicReport["functions"] = []): FeatureStep[] {
  return [
    ...(undecided.length ? [{ file: `${DECISIONS_DIRECTORY}/`, do: `The adoption's decision record does not have these entries of the list of code to read. Show them to the person, and add under "${LOGIC_SECTION}" the ones that stay, each with the reason.`, code: logicMarkdown(undecided) }] : []),
    { do: `Commit. ${ADOPTION_FILE} and ${ANSWERS_FILE} are gone and this is a Praxis project: use praxiflow status, verify, add and explain, as AGENTS.md says.` },
    { do: "Open the pull request. Say in it which routes only errors were recorded for, what background work and outside calls no test reaches, what is on the exclude list, and what the decision record says: code to read, answers and commands that changed, tests that were left out, and what it leaves for later. Reverting it undoes the adoption." },
    { do: "The new migration for the idempotency_keys table runs with your next deployment, the way your migrations always do." },
  ];
}
