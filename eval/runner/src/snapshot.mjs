// An arm, prepared once and reused.
//
// Setting up arm C means generating a project and installing its dependencies,
// which takes minutes. A scored run always does that itself — every run starts
// from its own clean arm — but calibration replays stored solutions dozens of
// times, where the starting state is identical by construction. Preparing the
// arm once and cloning it keeps calibration minutes instead of hours.

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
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
 * Copies a prepared arm into a run's repository. On a file system with
 * copy-on-write (APFS, Btrfs, XFS) `cp -Rc` clones, which is nearly free and
 * matters because node_modules is hundreds of megabytes.
 */
export async function restoreArm(dir, repo) {
  const from = join(dir, "repo");
  if (!existsSync(from)) throw new Error(`${from} does not exist: prepare the arm first`);
  mkdirSync(repo, { recursive: true });
  const cloned = await run("cp", ["-Rc", `${from}/.`, repo], { timeoutMs: 10 * 60_000 });
  if (cloned.code !== 0) {
    // No copy-on-write here: a plain copy is slower but correct.
    cpSync(from, repo, { recursive: true, dereference: false, preserveTimestamps: true });
  }
  return { cloned: cloned.code === 0 };
}
