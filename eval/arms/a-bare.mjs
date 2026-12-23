// Arm A: an empty git repository. The prompt is the only thing the agent has.

import { initRepository, nodeLaunch } from "./common.mjs";

export const id = "a";
export const title = "bare: an empty folder";
export const shape = "bare";

/** What the ten production-readiness probes need to know about the result. */
export const adapter = () => ({
  name: "arm-a-bare",
  description: "Arm A: whatever the agent built in an empty folder.",
  image: { dockerfile: "Dockerfile", context: "." },
  app: { port: 4000, env: { NODE_ENV: "production", PORT: "4000", JWT_SIGNING_KEY: "{{secret}}" } },
  database: null,
  migrate: null,
  http: { live: "/api/v1/health/live", ready: "/api/v1/health/ready", post: "/api/v1/auth/login" },
  passwords: null,
  ci: { emulate: {} },
});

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
