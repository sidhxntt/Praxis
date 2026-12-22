// Arm A: an empty git repository. The prompt is the only thing the agent has.

import { initRepository, nodeLaunch } from "./common.mjs";

export const id = "a";
export const title = "bare: an empty folder";
export const shape = "bare";

export async function setup({ repo, log }) {
  const head = await initRepository(repo, "Empty repository for the Praxis evaluation");
  log?.("empty repository ready");
  return {
    shape,
    repo,
    launch: nodeLaunch(),
    agent: { mcp: false, instructionFiles: [] },
    provenance: { arm: id, start: "empty git repository", commit: head },
  };
}
