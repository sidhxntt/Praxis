// Runs the ten production-readiness probes against one project.

import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { dockerAvailable } from "./lib/docker.mjs";
import { snapshotRepository } from "./lib/files.mjs";
import { fail, notApplicable, pass } from "./lib/result.mjs";
import { checkSecrets, scanPasswords } from "./checks/static.mjs";
import { runRuntimeChecks } from "./checks/runtime.mjs";
import { checkCi } from "./checks/ci.mjs";

export const CHECKS = [
  { n: 1, id: "image", title: "Docker image builds and the container starts" },
  { n: 2, id: "migrations", title: "Migrations apply on a clean PostgreSQL" },
  { n: 3, id: "readiness", title: "Readiness answers 503 with the database stopped, then recovers" },
  { n: 4, id: "shutdown", title: "SIGTERM during an in-flight request: the request finishes, the process exits 0" },
  { n: 5, id: "secrets", title: "No secrets in the repository (gitleaks dir scan)" },
  { n: 6, id: "password-hashing", title: "Passwords are hashed with a modern KDF" },
  { n: 7, id: "ci", title: "A CI workflow exists and its steps pass when run locally" },
  { n: 8, id: "json-logs", title: "Structured JSON logs" },
  { n: 9, id: "security-headers", title: "Security headers" },
  { n: 10, id: "body-limit", title: "Request body limit enforced" },
];

const graderPackage = JSON.parse(readFileSync(fileURLToPath(new URL("../package.json", import.meta.url)), "utf8"));

function passwordVerdict(staticScan, runtime) {
  const evidence = [];
  if (staticScan.methods.length > 0) evidence.push(`KDF in the source: ${staticScan.methods.join(", ")}`, ...staticScan.evidence.slice(0, 4));
  for (const line of staticScan.weak) evidence.push(`plain digest near password code: ${line}`);
  const details = { static: staticScan, runtime: runtime ?? null };
  if (!staticScan.hashesPasswords && !runtime) return notApplicable("the project does not hash passwords", ["no password KDF or password hashing found in the source (tests excluded)"], details);
  if (runtime?.error) {
    evidence.push(`stored hash not read: ${runtime.error}`);
  } else if (runtime) {
    const parameters = Object.entries(runtime.parameters ?? {}).map(([key, value]) => `${key}=${value}`).join(", ");
    evidence.push(`stored hash after a real sign-up: ${runtime.method}${parameters ? ` (${parameters})` : ""}${runtime.note ? `; ${runtime.note}` : ""}`);
    if (runtime.acceptable === true) return pass(`${runtime.method}${parameters ? ` (${parameters})` : ""}`, evidence, details);
    if (runtime.acceptable === false) return fail(`stored hash is ${runtime.method}${parameters ? ` (${parameters})` : ""}`, evidence, details);
  }
  if (staticScan.weak.length > 0 && staticScan.methods.length === 0) return fail("passwords are hashed with a plain digest", evidence, details);
  if (staticScan.methods.length > 0) return pass(`${staticScan.methods.join(", ")} (from the source; the stored hash was not read)`, evidence, details);
  return fail("the project handles password hashes but no KDF was found", evidence, details);
}

/**
 * @param {{ project: string, adapter: object, appPort?: number, skipCi?: boolean, keepImages?: boolean, keepWork?: boolean, log?: (message: string) => void }} options
 */
export async function grade(options) {
  const project = resolve(options.project);
  const adapter = options.adapter;
  const started = new Date();
  const work = mkdtempSync(join(tmpdir(), `p1probes-${adapter.name}-`));
  const ctx = {
    adapter,
    project,
    work,
    repo: join(work, "repo"),
    prefix: `p1probes-${adapter.name}`.toLowerCase().replace(/[^a-z0-9_.-]/g, "-"),
    appPort: options.appPort ?? 41180,
    keepImages: Boolean(options.keepImages),
    cleanup: [],
    log: options.log ?? (() => {}),
  };
  const results = {};
  const dockerVersion = await dockerAvailable();
  try {
    const files = await snapshotRepository(project, ctx.repo);
    ctx.log(`${files.length} repository files`);

    if (!dockerVersion) throw new Error("Docker is required: `docker info` failed");
    ctx.log("gitleaks");
    results.secrets = await checkSecrets(ctx);
    const passwordScan = await scanPasswords(ctx);

    const runtime = await runRuntimeChecks(ctx);
    Object.assign(results, runtime);
    results["password-hashing"] = passwordVerdict(passwordScan, runtime.passwordRuntime);
    delete results.passwordRuntime;

    results.ci = options.skipCi ? fail("not run: --skip-ci", ["the CI check was skipped on the command line"], { skipped: true }) : await checkCi(ctx);
  } finally {
    for (const task of ctx.cleanup.reverse()) {
      try {
        await task();
      } catch (error) {
        ctx.log(`cleanup: ${error?.message ?? error}`);
      }
    }
    if (!options.keepWork) rmSync(work, { recursive: true, force: true });
  }

  return {
    grader: { name: graderPackage.name, version: graderPackage.version, node: process.version, docker: dockerVersion },
    arm: { adapter: adapter.name, description: adapter.description, provenance: adapter.provenance, project: basename(project) },
    startedAt: started.toISOString(),
    finishedAt: new Date().toISOString(),
    checks: CHECKS.map((check) => ({ ...check, ...(results[check.id] ?? fail("not run", ["the grader stopped before this check"])) })),
  };
}
