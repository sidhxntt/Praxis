// An arm, prepared once and reused.
//
// Setting up arm C means generating a project and installing its dependencies,
// which takes minutes. A scored run always does that itself — every run starts
// from its own clean arm — but calibration replays stored solutions dozens of
// times, where the starting state is identical by construction. Preparing the
// arm once and cloning it keeps calibration minutes instead of hours.

import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { arm as resolveArm } from "../../arms/index.mjs";
import { run } from "../../arms/common.mjs";

const MANIFEST = "arm.json";

/** Prepares an arm into `dir`, or reuses what is already there. */
export async function prepareArm({ armId, praxisVersion = "2.0", praxisCli, dir, log = () => {}, refresh = false }) {
  const manifest = join(dir, MANIFEST);
  if (!refresh && existsSync(manifest) && existsSync(join(dir, "repo"))) {
    log(`reusing the prepared arm in ${dir}`);
    return JSON.parse(readFileSync(manifest, "utf8"));
  }
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const repo = join(dir, "repo");
  const setup = await resolveArm(armId).setup({ repo, workDir: dir, log, options: { praxisVersion, praxisCli } });
  const record = { armId, praxisVersion, shape: setup.shape, launch: setup.launch, agent: setup.agent, provenance: setup.provenance, preparedAt: new Date().toISOString() };
  writeFileSync(manifest, `${JSON.stringify(record, null, 2)}\n`);
  return record;
}

/**
 * Copies a prepared arm into a run's repository.
 *
 * Everything but `node_modules` is copied (cloned where the file system has
 * copy-on-write), and `node_modules` is a symbolic link to the prepared arm's.
 * Copying 30 000 installed files per run is the slow part, and in a dry run
 * every replay installs the same dependency tree, so sharing it changes
 * nothing it measures. A scored run never shares: it sets its own arm up.
 */
export async function restoreArm(dir, repo) {
  const from = join(dir, "repo");
  if (!existsSync(from)) throw new Error(`${from} does not exist: prepare the arm first`);
  mkdirSync(repo, { recursive: true });
  const entries = readdirSync(from).filter((entry) => entry !== "node_modules");
  const cloned = await run("cp", ["-Rc", ...entries.map((entry) => join(from, entry)), repo], { timeoutMs: 10 * 60_000 });
  if (cloned.code !== 0) {
    for (const entry of entries) cpSync(join(from, entry), join(repo, entry), { recursive: true, dereference: false });
  }
  const modules = join(from, "node_modules");
  if (existsSync(modules) && !existsSync(join(repo, "node_modules"))) symlinkSync(modules, join(repo, "node_modules"), "dir");
  return { cloned: cloned.code === 0, sharedModules: existsSync(modules) };
}
