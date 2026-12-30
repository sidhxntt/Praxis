import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { frozenInstall, resolveFrontendCommand, type FrontendPurpose } from "../../../verify/commands";
import type { VerifyProject } from "../../../verify/project";
import type { Finding } from "../../../verify/types";
import { reason } from "../../behaviour";
import { LOCKFILES } from "../../node";
import { projectEnvironment, type Sandbox } from "../../sandbox";
import { ProjectStep, runServer, ServerCommands, withServer } from "../../server";
import { finding, StageJob, StageRun } from "../../stack";
import { expressCommands } from "../express/checks";
import type { ExpressPlan } from "../express/foundation";
import { buildFindings, BuildRecord, builtFiles, buildSchema, clear, outputFolders, recordBuild, underAnotherName } from "./build";
import { placesOf } from "./checks";
import type { ExpressWebDetected } from "./detect";
import { BACKEND, FRONTEND } from "./project";
import type { ExpressWebState } from "./state";

/*
 * Running the two: the frontend is installed, built and compared, then the
 * backend is run as for Express alone, in its folder. The behaviour tests are
 * at the project's root and reach the backend over HTTP.
 */

export type ExpressWebJob = StageJob<ExpressWebState, ExpressWebDetected, ExpressPlan>;

/** What stage 1 recorded: the answers of the backend, and the build of the frontend beside them. */
function readRecord(text: string): { answers: string; build?: BuildRecord } {
  const { frontend, ...answers } = JSON.parse(text) as Record<string, unknown>;
  return { answers: JSON.stringify(answers), ...(frontend ? { build: buildSchema.parse(frontend) } : {}) };
}
const withBuild = (answers: string, build: BuildRecord | undefined): string => `${JSON.stringify({ ...JSON.parse(answers) as object, ...(build ? { frontend: build } : {}) }, null, 1)}\n`;

export function run(job: ExpressWebJob, then: (copy: string) => Promise<Finding[]>): Promise<StageRun<ExpressWebState>> {
  const { state, detected } = job;
  const places = placesOf(job.root, state);
  const split = state.layout.install === "one-package";
  // One package keeps its scripts at the root, where its host runs them.
  const folder = split ? "" : places.backend;
  return withServer(job, job.plan.postgresImage, async (made) => {
    const sandbox = withBinaries(made, [places.backend, places.frontend, ""]);
    const known = job.recorded === undefined ? undefined : readRecord(job.recorded);
    const front = await runFrontend(sandbox, job, places.frontend, known?.build);
    if (front.findings.length) return { findings: front.findings, coverage: [] };
    const outcome = await runServer(sandbox, { ...job, recorded: known?.answers }, commandsFor(sandbox, job, places.backend));
    if (outcome.findings.length) return outcome as StageRun<ExpressWebState>;
    const recorded = outcome.recorded && { state: { ...outcome.recorded.state as Partial<ExpressWebState>, ...(front.built ? { frontend: { ...state.frontend, built: front.built } } : {}) }, text: withBuild(outcome.recorded.text, front.build) };
    return { findings: await then(sandbox.copy), coverage: outcome.coverage, ...(recorded ? { recorded } : {}) };
  }, { folder });

  /** Express's commands, where the dependencies may be installed at the root and prisma/ be in another folder than the scripts. */
  function commandsFor(sandbox: Sandbox, { plan: _plan }: ExpressWebJob, backend: string): ServerCommands {
    const own = expressCommands(sandbox, state, detected.packageManager);
    const at = `${enter(sandbox, path.join(sandbox.copy, backend))}prisma`;
    const prisma = (step: ProjectStep): ProjectStep => ({ ...step, command: `${at} ${(step.command as string[]).slice(1).join(" ")}` });
    return {
      ...own,
      prepare: own.prepare.flatMap((step) => (step.rule === "install" ? (detected.install === "apart" ? [step] : []) : [step.rule === "prisma" ? prisma(step) : step])),
      migrate: (database) => prisma(own.migrate(database)),
      matching: own.matching && ((what) => own.matching(what).replace(/src\/app\.ts/g, `${BACKEND}/src/app.ts`)),
    };
  }
}

/** The start of a command line that runs in another folder than the sandbox's. */
const enter = (sandbox: Sandbox, folder: string): string => (path.relative(sandbox.directory, folder) ? `cd ${JSON.stringify(folder)} && ` : "");

/** Tools a workspace installs at its root are found in its folders too, as the package managers' own scripts find them. */
function withBinaries(sandbox: Sandbox, folders: readonly string[]): Sandbox {
  return { ...sandbox, env: (database, extra) => withPath(sandbox.env(database, extra), binaries(sandbox, folders)) };
}

const binaries = (sandbox: Sandbox, folders: readonly string[]) => [...new Set(folders)].map((folder) => path.join(sandbox.copy, folder, "node_modules", ".bin"));

function withPath(env: Record<string, string>, folders: readonly string[]): Record<string, string> {
  const name = Object.keys(env).find((key) => key.toUpperCase() === "PATH") ?? "PATH";
  return { ...env, [name]: [...folders, env[name]].filter(Boolean).join(path.delimiter) };
}

const CHECKS: readonly FrontendPurpose[] = ["lint", "typecheck", "test"];

async function runFrontend(sandbox: Sandbox, { state, detected, progress }: ExpressWebJob, folder: string, before: BuildRecord | undefined): Promise<{ findings: Finding[]; build?: BuildRecord; built?: ExpressWebState["frontend"]["built"] }> {
  const { frontend, stage } = state;
  const old = stage === "behaviour";
  // One package builds it with a command of its own until it is a package itself.
  const parted = state.layout.install === "one-package" && folder === FRONTEND;
  const command = (parted ? detected.frontend.build : null) ?? frontend.build;
  // Read from its settings now, else the one the person named.
  const written = parted ? [detected.frontend.output, frontend.output] : [frontend.output];
  const values = Object.fromEntries(Object.entries(frontend.environment).filter(([, value]) => value !== ""));
  // Its own values only: a NODE_ENV meant for the backend would build another site.
  const env = withPath(projectEnvironment(values), binaries(sandbox, [folder, ""]));
  const unset = Object.entries(frontend.environment).filter(([, value]) => value === "").map(([name]) => name);
  const missing = unset.length ? ` No .env file is read here: give a test value under "environment" of "frontend" in praxis.adoption.json to the ones it needs of ${unset.join(", ")}.` : "";
  const perform = async (rule: string, shown: string, command: string, fix: string, copy = sandbox.copy, own = env): Promise<Finding[]> => {
    // Under another name, the tools are there too.
    const result = await sandbox.run(command, copy === sandbox.copy ? own : Object.fromEntries(Object.entries(own).map(([name, value]) => [name, value.split(`${sandbox.copy}${path.sep}`).join(`${copy}${path.sep}`)])));
    return result.code === 0 ? [] : [finding(rule, `"${shown}" failed: ${reason(result)}`, `${fix}${missing}`)];
  };
  const place = (copy = sandbox.copy) => path.join(copy, folder);
  const shownIn = folder ? `cd ${folder} && ` : "";

  const install = frozenInstall(detected.packageManager);
  const apart = detected.install === "apart";
  const locked = LOCKFILES.some(([file]) => existsSync(path.join(sandbox.copy, file)));
  progress(apart ? "Installing the frontend's dependencies" : "Installing the dependencies");
  for (const at of [...(apart ? [folder] : []), ...(!apart || locked ? [""] : [])]) {
    const failed = await perform("install", `${at ? `cd ${at} && ` : ""}${install}`, `${enter(sandbox, path.join(sandbox.copy, at))}${install}`, `Run ${detected.packageManager} install there and commit the lockfile.`, undefined, at ? env : sandbox.env(sandbox.databases.tests));
    if (failed.length) return { findings: failed };
  }

  let build: BuildRecord | undefined;
  let built: ExpressWebState["frontend"]["built"];
  if (command) {
    const once = async (copy = sandbox.copy): Promise<{ findings: Finding[]; files?: Map<string, string> }> => {
      const outputs = outputFolders(copy, folder, written);
      await clear(outputs);
      const failed = await perform("frontend-build", `${shownIn}${command}`, `${enter(sandbox, place(copy))}${command}`, old ? "The frontend must build before anything changes. When another command builds it, correct \"build\" of \"frontend\" in praxis.adoption.json; when it cannot be built here, set it to null and tell the person." : "Correct what the message names.", copy);
      if (failed.length) return { findings: failed };
      let files: Map<string, string> | undefined;
      for (const output of outputs) files ??= await builtFiles(output);
      return files ? { findings: [], files } : { findings: [finding("frontend-output", `"${shownIn}${command}" wrote nothing in ${[...new Set(written)].join(" or ")}.`, "Name the folder it writes to, from the frontend's folder, as \"output\" of \"frontend\" in praxis.adoption.json.")] };
    };
    if (old) {
      // Again first, so that the build which stays is the one where the backend may look for it.
      progress("Building the frontend, twice: what differs by itself is not compared");
      const again = await underAnotherName(sandbox.copy, sandbox.directory, once);
      if (again.findings.length) return again;
      const first = await once();
      if (first.findings.length) return first;
      build = recordBuild(first.files!, again.files!);
      built = { files: first.files!.size, compared: Object.keys(build.files).length };
    } else {
      progress("Building the frontend and comparing what it writes");
      const now = await once();
      if (now.findings.length) return now;
      // An accepted change of the code is a change of the build.
      const compared = before && frontend.accepted.length === 0 ? buildFindings(before, now.files!) : [];
      if (compared.length) return { findings: compared };
    }
  }

  // praxiflow verify runs these from stage 3 on. Better to hear of them before anything moves.
  if (old && folder) {
    const scripts = scriptsOf(place());
    const project = { root: sandbox.copy, frontendDir: place(), frontendScripts: scripts, packageManager: detected.packageManager } as unknown as VerifyProject;
    for (const purpose of CHECKS) {
      const own = resolveFrontendCommand(project, purpose)?.spec;
      if (!own) continue;
      progress(`Running the frontend's own ${purpose === "typecheck" ? "type check" : purpose}`);
      const line = own.shell ? own.command : [own.command, ...own.args].map((part) => (/^[\w./:-]+$/.test(part) ? part : JSON.stringify(part))).join(" ");
      const failed = await perform("frontend-check", own.display ?? line, `${enter(sandbox, own.cwd)}${line}`, "praxiflow verify runs it once the project is adopted, so it must pass. Correct it as a change of its own, before anything else, commit that alone, and set startCommit in praxis.adoption.json to that commit.");
      if (failed.length) return { findings: failed };
    }
  }
  return { findings: [], ...(build ? { build, built } : {}) };
}

function scriptsOf(folder: string): Record<string, string> {
  try {
    return (JSON.parse(readFileSync(path.join(folder, "package.json"), "utf8")) as { scripts?: Record<string, string> }).scripts ?? {};
  } catch {
    return {};
  }
}
