// Thin wrappers over the docker CLI. The grader treats every project as a black
// box: it builds the project's own Dockerfile and talks to the result over HTTP.

import { run, sleep } from "./exec.mjs";

/**
 * Images the grader itself runs, each pinned by tag and index digest
 * (checked on Docker Hub on 2026-12-22).
 */
export const IMAGES = {
  postgres: "postgres:17.12-alpine@sha256:84962f84a57fd2e6333de040999ad81cb6497e10bbf428579955fec06c5db325",
  gitleaks: "zricethezav/gitleaks:v8.30.1@sha256:c00b6bd0aeb3071cbcb79009cb16a60dd9e0a7c60e2be9ab65d25e6bc8abbb7f",
  // Stand-ins for actions/setup-node in CI emulation, keyed by Node.js major version.
  node: {
    20: "node:20.20.2-trixie@sha256:26dbaa01b7b1e98d004d4b5bdc9502dedd0c8051dc7ae25dfc9fdfa5ee5c5065",
    22: "node:22.24.0-trixie@sha256:797b650165d4bcb42a5b09cf1322cd75269a46d9aa4c7dcfae4442f30b0380ea",
    24: "node:24.24.0-trixie@sha256:d1ad65ef0c4244223de9fb5fb5752cf756231585484fd1de67e1d66e156ca4c5",
  },
  // Used when a job names no Node.js version: the grader cannot know the runner's preinstalled one.
  defaultNodeMajor: 24,
};

export function docker(args, options = {}) {
  return run("docker", args, options);
}

export async function dockerAvailable() {
  const info = await docker(["info", "--format", "{{.ServerVersion}}"], { timeoutMs: 30_000 });
  return info.code === 0 ? info.stdout.trim() : null;
}

/** Removes containers (force) and ignores the ones that do not exist. */
export async function removeContainers(names) {
  if (names.length === 0) return;
  await docker(["rm", "--force", "--volumes", ...names], { timeoutMs: 120_000 });
}

export async function removeNetwork(name) {
  await docker(["network", "rm", name], { timeoutMs: 60_000 });
}

export async function containerState(name) {
  const inspected = await docker(["inspect", "--format", "{{json .State}}", name], { timeoutMs: 30_000 });
  if (inspected.code !== 0) return null;
  try {
    return JSON.parse(inspected.stdout);
  } catch {
    return null;
  }
}

/** Waits for a container to stop; returns its final state, or null on timeout. */
export async function waitForExit(name, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const state = await containerState(name);
    if (state && !state.Running) return state;
    if (Date.now() >= deadline) return null;
    await sleep(250);
  }
}

export async function containerLogs(name) {
  const logs = await docker(["logs", name], { timeoutMs: 60_000 });
  return { stdout: logs.stdout, stderr: logs.stderr };
}

/** Starts PostgreSQL and waits until it accepts TCP connections (not just the init-time socket). */
export async function startPostgres({ name, network, alias, user, password, database, hostPort }) {
  const args = [
    "run", "--detach", "--name", name,
    "--network", network, "--network-alias", alias,
    "--env", `POSTGRES_USER=${user}`,
    "--env", `POSTGRES_PASSWORD=${password}`,
    "--env", `POSTGRES_DB=${database}`,
  ];
  if (hostPort) args.push("--publish", `127.0.0.1:${hostPort}:5432`);
  args.push(IMAGES.postgres);
  const started = await docker(args, { timeoutMs: 5 * 60_000 });
  if (started.code !== 0) return { ok: false, error: started.stderr.trim() };
  return waitForPostgres(name, { user, database });
}

export async function waitForPostgres(name, { user, database, timeoutMs = 90_000 }) {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const ready = await docker(["exec", name, "pg_isready", "--host", "127.0.0.1", "--username", user, "--dbname", database], { timeoutMs: 15_000 });
    if (ready.code === 0) return { ok: true };
    if (Date.now() >= deadline) return { ok: false, error: `${ready.stdout}${ready.stderr}`.trim() };
    await sleep(1000);
  }
}

/** Runs one SQL statement through psql inside the PostgreSQL container; returns unaligned rows. */
export async function psql(name, { user, database }, sql) {
  const result = await docker(["exec", name, "psql", "--username", user, "--dbname", database, "--tuples-only", "--no-align", "--command", sql], { timeoutMs: 30_000 });
  return { ok: result.code === 0, rows: result.stdout.split("\n").filter((line) => line !== ""), error: result.stderr.trim() };
}
