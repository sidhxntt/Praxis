import { existsSync } from "node:fs";
import path from "node:path";
import { frozenInstall } from "../../../verify/commands";
import type { Finding } from "../../../verify/types";
import { proveBehaviour, reason } from "../../behaviour";
import { LOCKFILES } from "../../node";
import { projectEnvironment, withWorkspace } from "../../sandbox";
import { finding, StageJob, StageRun } from "../../stack";
import { agreed, databaseFindings, DatabaseRecord, forDatabase, looksUnsafe } from "./database";
import { edgeFunctions, SupabaseDetected } from "./detect";
import { acceptable, filesBelow, settingsOf } from "./checks";
import { findCli, needDocker, withStack } from "./local";
import { parseRecorded, serializeRecorded, setNames, SupabaseState } from "./state";
import { textOf } from "./toml";

/*
 * Running a Supabase project in a copy: its own tests, the migrations on an
 * empty database, the whole database as the catalogs have it, and the
 * behaviour tests through the API gateway.
 */

export async function runSupabase(job: StageJob<SupabaseState, SupabaseDetected>, then: (copy: string) => Promise<Finding[]>): Promise<StageRun<SupabaseState>> {
  const { root, state, detected, tests, progress } = job;
  const recorded = job.recorded === undefined ? undefined : parseRecorded(job.recorded);
  const environment = Object.fromEntries(Object.entries(state.environment).filter(([, value]) => value !== ""));
  return withWorkspace(async (workspace) => {
    await needDocker(workspace);
    const copy = await workspace.copy(root);
    const env = projectEnvironment(environment);
    const perform = async (say: string, rule: string, command: string | string[], display: string, fix: string): Promise<Finding[]> => {
      progress(say);
      const result = await workspace.run(command, copy, env);
      return result.code === 0 ? [] : [finding(rule, `"${display}" failed: ${reason(result)}`, `${fix}${unset(state)}`)];
    };

    // From stage 3 on it has Praxis's, with the CLI and Deno in it. Before, one without a lockfile has nothing these runs need.
    const there = (file: string) => existsSync(path.join(copy, file));
    if (there("package.json") && (state.stage === "move" || state.stage === "handover" || LOCKFILES.some(([file]) => there(file)))) {
      const install = frozenInstall(detected.packageManager);
      const failed = await perform("Installing the packages", "install", install, install, `Run ${detected.packageManager} install and commit the lockfile.`);
      if (failed.length) return { findings: failed, coverage: [] };
    }
    if (state.tests.functions) {
      const failed = await perform("Running the functions' own tests", "tests", state.tests.functions, state.tests.functions, state.stage === "behaviour"
        ? "They must pass before anything changes. For those that need a service adopt does not start, set tests.functions in praxis.adoption.json to a command that leaves them out by name, and list them under testsLeftOut."
        : "Correct the code; change a test only where it names a file that moved. When the tests moved or need another configuration, correct tests.functions in praxis.adoption.json.");
      if (failed.length) return { findings: failed, coverage: [] };
    }

    const cli = await findCli(workspace, copy, state.cli);
    const outcome = await withStack(workspace, { copy, name: String(state.config.name), cli: cli.command, environment, progress }, async (stack): Promise<StageRun<SupabaseState>> => {
      const accepted = state.accepted ?? [];
      let database: DatabaseRecord = await stack.readDatabase();
      if (recorded) {
        progress("Comparing the whole database with what it was");
        const changed = databaseFindings(recorded.database, database, accepted, acceptable(root, state));
        if (changed.length) return { findings: changed, coverage: [] };
      }
      const failed = await stack.testDatabase(state.tests.database);
      if (failed.length) return { findings: failed, coverage: [] };

      const settings = settingsOf(copy);
      const functions = edgeFunctions(filesBelow(copy, "supabase"), settings).filter((item) => item.entry);
      const { record, ...proof } = await proveBehaviour({ state: { ...state, accepted: accepted.filter((item) => !forDatabase(item)) }, tests, progress }, {
        serve: (use) => stack.serve(functions, use),
        async again() {
          const problems = await stack.reset();
          if (!recorded && problems.length === 0) database = agreed(database, await stack.readDatabase());
          return problems;
        },
        test: (file, address) => stack.test(file, address),
      }, recorded?.answers);
      if (!record) return proof;
      return {
        ...proof,
        recorded: {
          text: serializeRecorded({ answers: record, database }),
          state: { cli: cli.version, started: { environment: setNames(state) }, unsafe: [...openFunctions(state), ...looksUnsafe(database, exposedSchemas(settings))] },
        },
      };
    });
    // praxiflow verify starts a Supabase of its own, so this one is gone by then: two would need twice the memory.
    if (outcome.findings.length) return { coverage: [], ...outcome };
    return { ...(outcome as StageRun<SupabaseState>), findings: await then(copy) };
  });
}

const exposedSchemas = (settings: ReadonlyMap<string, string>): string[] =>
  (settings.get("api.schemas") ?? '["public"]').replace(/^\[|\]$/g, "").split(",").map((item) => textOf(item) ?? item).filter(Boolean);

function openFunctions(state: SupabaseState): string[] {
  const open = Object.entries(state.adopted.functions).filter(([, { verifyJwt }]) => !verifyJwt).map(([name]) => name);
  return open.length ? [`Edge Functions the platform calls without checking a JWT (\`verify_jwt = false\`), so each must check its caller itself or be meant for everyone: ${open.join(", ")}`] : [];
}

/** The variables still without a test value: the usual cause when something does not start. */
function unset(state: SupabaseState): string {
  const names = Object.entries(state.environment).filter(([, value]) => value === "").map(([name]) => name);
  return names.length ? ` No .env file is read here: give a test value under "environment" in praxis.adoption.json to the ones it needs of ${names.join(", ")}.` : "";
}
