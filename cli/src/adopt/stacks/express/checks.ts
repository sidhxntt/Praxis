import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import type { PackageManager } from "../../../config/schema";
import { generateEndpoint } from "../../../generators/endpoint";
import { parsePrismaModels } from "../../../generators/prisma";
import { loadGeneratorProject } from "../../../generators/project";
import { generateResource, ResourceOptions } from "../../../generators/resource";
import type { Tree } from "../../../lifecycle/tree";
import { frozenInstall } from "../../../verify/commands";
import type { Finding } from "../../../verify/types";
import { compareFunctions } from "../../functions";
import type { CodeUnit, LogicFunction, LogicReport } from "../../logic";
import { readTypescript } from "../../logicTypescript";
import { git } from "../../repository";
import { withoutComments } from "../../routes";
import type { Sandbox } from "../../sandbox";
import { ServerCommands, ServerState, startFindings } from "../../server";
import { coveredFindings } from "../../steps";
import { finding } from "../../stack";
import type { ExpressPlan } from "./foundation";
import { findRoutes } from "./routes";
import { broughtAlong } from "./settings";

/*
 * The checks of an Express adoption: what is read before anything runs, the
 * commands that run it, the comparison of its functions by route, and the
 * generators.
 */

async function foundationFindings(root: string, state: ServerState, client: string): Promise<Finding[]> {
  const findings: Finding[] = [];
  const written = state.foundation ?? [];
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
    if (!new RegExp(`output\\s*=\\s*"${client.replace(/\./g, "\\.")}"`).test(schema)) findings.push(finding("schema", "No generator writes the Prisma client to src/generated/prisma, where src/platform/database.ts reads it.", "Add the generator block praxiflow adopt gave in this stage's steps, beside the one that is there.", "prisma/schema.prisma"));
  }
  return findings;
}

/** Files Praxis's commands cannot do without, so no exclude pattern may cover them. */
const NEEDED = /^src\/|^openapi\/|^prisma\/schema\.prisma$|^test\/support\/|^test\/integration\/support\.ts$|^\.dependency-cruiser\.cjs$/;

/** Patterns that would hide what the Praxis commands work on. */
export const excludeFindings = (state: Pick<ServerState, "exclude">, foundation: Iterable<string>): Finding[] => coveredFindings(state.exclude, foundation, NEEDED);

/** Stages 3 and 4: what must hold before the project is worth running. */
function movedFindings(root: string, state: ServerState, plan: ExpressPlan): Finding[] {
  const findings = excludeFindings(state, plan.tree.keys());
  const { entry } = state.app;
  if (entry && !plan.tree.has(entry) && existsSync(path.join(root, entry))) findings.push(finding("entry-left", "The old entry file is still there. Two entry points drift apart.", "Move what it does to src/server.ts and src/app.ts, delete it, and point the start script at the new one.", entry));
  return [...findings, ...startFindings(state)];
}

/** `client`: where the schema must write the Prisma client, from its folder. */
export async function inspectExpress(root: string, state: ServerState, plan: ExpressPlan, client = "../src/generated/prisma"): Promise<Finding[]> {
  if (state.stage === "behaviour") return [];
  return state.stage === "foundation" ? foundationFindings(root, state, client) : movedFindings(root, state, plan);
}

/** Installs, generates and builds with the project's own scripts, and migrates with its own Prisma. */
export function expressCommands({ directory, databases }: Pick<Sandbox, "directory" | "databases">, { app, stage }: ServerState, packageManager: PackageManager): ServerCommands {
  const prisma = (...args: string[]) => [path.join(directory, "node_modules", ".bin", process.platform === "win32" ? "prisma.cmd" : "prisma"), ...args];
  const old = stage === "behaviour";
  return {
    prepare: [
      { say: "Installing the dependencies", rule: "install", display: frozenInstall(packageManager), command: frozenInstall(packageManager), database: databases.tests, fix: `Run ${packageManager} install and commit the lockfile.` },
      { say: "Generating the Prisma client", rule: "prisma", display: "prisma generate", command: prisma("generate"), database: databases.tests, fix: "Correct prisma/schema.prisma." },
      ...(app.build ? [{ say: "Building", rule: "build", display: app.build, command: app.build, database: databases.tests, fix: old ? "The project must build before anything changes." : "Correct the file the message names." }] : []),
    ],
    migrate: (database) => ({ say: "Applying the migrations to an empty database", rule: "migrate", display: "prisma migrate deploy", command: prisma("migrate", "deploy"), database, fix: "The migration history must apply to an empty database. Never edit a migration that was applied; add a new one." }),
    tests: app.test ? { say: "Running the project's own tests", rule: "tests", display: app.test, command: app.test, database: databases.tests, fix: old ? "The project's tests must pass before anything changes. Correct them. For those that need a service adopt does not start, set app.test in praxis.adoption.json to a command that leaves them out by name, and list them under testsLeftOut." : "Correct the code; change a test only where it names a file that moved." } : undefined,
    matching: (what) => `: ${what === "trailing slash" ? "\"strict routing\" in src/app.ts, and { strict }" : "\"case sensitive routing\" in src/app.ts, and { caseSensitive }"} of every Router, must be what they were; Express's own default is off`,
  };
}

/* ------------------------------------------------------ business logic */

/** The application's own TypeScript: no tests, settings or generated clients. */
const isApplicationCode = (file: string) => /\.[cm]?ts$/.test(file) && !/\.d\.[cm]?ts$|(^|\/)(tests?|__tests__|__mocks__|generated)\/|\.(test|spec|config)\./.test(file);

/** Compares the code the adoption started from with the committed code now. `foundation` is what Praxis writes itself, `own` says which files are the backend's. */
export async function movedLogic(root: string, state: Pick<ServerState, "startCommit" | "apiPrefix">, foundation: Tree, own: (file: string) => boolean = () => true): Promise<LogicReport> {
  const isCode = (file: string) => isApplicationCode(file) && own(file);
  let old: ReadonlyMap<string, string> = new Map();
  const report = await compareFunctions(root, state.startCommit, foundation, {
    isCode,
    read: readTypescript,
    connect: (then, now, before) => {
      old = before;
      nameRoutes(then, now, findRoutes(before).routes, state.apiPrefix);
    },
  });
  const files = git(root, "ls-files", "-z").output.split("\0").filter(isCode);
  const code = await Promise.all(files.map(async (file): Promise<[string, string]> => [file, await readFile(path.join(root, file), "utf8").catch(() => "")]));
  return { ...report, functions: [...broughtAlong(old, new Map(code)), ...newMigrations(root, state.startCommit, own), ...report.functions] };
}

/** The one migration Praxis brings, whatever its date. */
export const PRAXIS_MIGRATION = /^\d+_idempotency_keys$/;

/** Migrations that came with the adoption and are not Praxis's. Others may have merged one meanwhile; the adoption itself needs none. */
function newMigrations(root: string, startCommit: string, own: (file: string) => boolean): LogicFunction[] {
  const folders = (files: string) => files.split("\0").filter(own).flatMap((file): Array<[string, string]> => {
    const name = /(?:^|\/)prisma\/migrations\/([^/]+)\/migration\.sql$/.exec(file)?.[1];
    return name ? [[name, file]] : [];
  });
  const old = new Map(folders(git(root, "ls-tree", "-r", "-z", "--name-only", startCommit).output));
  return folders(git(root, "ls-files", "-z").output).filter(([name]) => !old.has(name) && !PRAXIS_MIGRATION.test(name)).map(([name, file]) => {
    const place = { file, line: 1 };
    return { name: "a migration of the project's own", before: null, after: place, differences: [{ kind: "query", before: null, after: name, ...place, elsewhere: null }] };
  });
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

/* -------------------------------------------------------- the generators */

/** The modules that answer requests. One with only jobs, such as a daily cleanup, has no routes for the generators to add to. */
async function modulesWithRoutes(copy: string): Promise<string[]> {
  const project = await loadGeneratorProject(copy, "endpoint");
  const answers = await Promise.all(project.features.map(async (feature) => {
    const folder = path.join(project.backendDir, "src/modules", feature);
    const files = (await readdir(folder, { recursive: true }).catch(() => [])).filter((file) => /\.[cm]?ts$/.test(file) && !/\.(?:test|spec)\./.test(file));
    const texts = await Promise.all(files.map((file) => readFile(path.join(folder, file), "utf8").catch(() => "")));
    // A folder with no code of its own is not one that does without routes.
    return files.length === 0 || files.includes("routes.ts") || texts.some((text) => /\bRouter\b/.test(withoutComments(text)));
  }));
  return project.features.filter((_feature, index) => answers[index]);
}

/** The endpoint generator can add a route to every module that has routes. */
export async function anchorFindings(copy: string): Promise<Finding[]> {
  const features = await modulesWithRoutes(copy);
  if (features.length === 0) return [finding("no-module", "There is no feature module in src/modules.", "Move the application's features there, one folder each.", "src/modules")];
  const findings: Finding[] = [];
  for (const feature of features) {
    try {
      await generateEndpoint(feature, "GET", "/praxis-adoption-trial", { cwd: copy, dryRun: true });
    } catch (error) {
      findings.push(finding("generators", `praxiflow add endpoint cannot work on ${feature}: ${(error as Error).message}`, "Give the module the files and the @praxis: anchor comments of src/modules/examples in the reference folder.", `src/modules/${feature}`));
    }
  }
  return findings;
}

/** A new feature, and a new route on every old one. */
export async function generateAll(copy: string, prisma?: ResourceOptions["prisma"]): Promise<{ named: string; findings: Finding[] }> {
  const named = "praxiflow add resource and add endpoint";
  const features = await modulesWithRoutes(copy);
  try {
    await generateResource("praxis_trials", { cwd: copy, fields: "title:string,price:int", ...(prisma ? { prisma } : {}) });
    // Every one with routes: what one lacks, such as an import, shows only when its new code is compiled.
    for (const [index, feature] of features.entries()) await generateEndpoint(feature, "POST", `/praxis-adoption-trial-${index}/{id}`, { cwd: copy });
  } catch (error) {
    return { named, findings: [finding("generators", `A generator failed on the adopted project: ${(error as Error).message}`, "Correct what it names.")] };
  }
  return { named, findings: [] };
}
