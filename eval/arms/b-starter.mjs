// Arm B: the pinned generic Express + TypeScript starter. The same commit and
// tarball digest the phase 1 probes recorded, so the two studies compare.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { initRepository, mustRun, nodeLaunch, run } from "./common.mjs";

export const id = "b";
export const title = "generic starter: edwinhern/express-typescript at 983fa041";
export const shape = "bare";

export const STARTER = {
  repository: "https://github.com/edwinhern/express-typescript",
  commit: "983fa0413659cd921c5754b00f7817903eb91364",
  tarball: "https://codeload.github.com/edwinhern/express-typescript/tar.gz/983fa0413659cd921c5754b00f7817903eb91364",
  sha256: "af950c088d77452f5d0c87da7ed82b4700494a684e05c0e0ceb5a4496f583a6d",
  packageManager: "pnpm",
};

/** Downloads the tarball unless EVAL_STARTER_TARBALL names a local copy. */
async function tarball(workDir, log) {
  const cached = process.env.EVAL_STARTER_TARBALL;
  const path = cached && existsSync(cached) ? cached : join(workDir, "starter.tar.gz");
  if (path !== cached) {
    log?.(`downloading ${STARTER.tarball}`);
    const response = await fetch(STARTER.tarball);
    if (!response.ok) throw new Error(`downloading the starter failed: ${response.status}`);
    writeFileSync(path, Buffer.from(await response.arrayBuffer()));
  }
  const digest = createHash("sha256").update(readFileSync(path)).digest("hex");
  if (digest !== STARTER.sha256) throw new Error(`the starter tarball is ${digest}, not ${STARTER.sha256}`);
  return path;
}

export async function setup({ repo, workDir, log }) {
  const archive = await tarball(workDir, log);
  mkdirSync(repo, { recursive: true });
  await mustRun("tar", ["-xzf", archive, "-C", repo, "--strip-components", "1"]);
  // Corepack provides the pnpm version the starter pins in packageManager.
  const corepack = await run("corepack", ["enable"], { cwd: repo });
  if (corepack.code !== 0) log?.(`corepack enable: ${corepack.stderr.trim().slice(0, 200)}`);
  const head = await initRepository(repo, `edwinhern/express-typescript at ${STARTER.commit}`);
  return {
    shape,
    repo,
    launch: nodeLaunch({ packageManager: STARTER.packageManager, healthPath: "/health-check" }),
    agent: { mcp: false, instructionFiles: [] },
    provenance: { arm: id, ...STARTER, commit: head, starterCommit: STARTER.commit },
  };
}
