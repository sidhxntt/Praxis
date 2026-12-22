// 7. A CI workflow exists and its steps pass when run locally where feasible.
//
// Each job runs in a fresh copy of the repository inside a container (the job's
// own `container:` image, or a pinned node image matching setup-node), with its
// `services:` started in the same network namespace so `localhost:<port>`
// reaches them as on a GitHub runner. Steps that are plain `docker ...`
// commands run on the host. Actions run only when the adapter names a stand-in.
// Steps that need secrets, the GitHub context or a Praxis tool are recorded as
// not run, with the reason.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { containerState, docker, removeContainers } from "../lib/docker.mjs";
import { run, sleep, tail } from "../lib/exec.mjs";
import { snapshotRepository } from "../lib/files.mjs";
import { evaluateExpression, planJob, readWorkflows, shouldRunStep, substitute, UNKNOWN } from "../lib/workflow.mjs";
import { fail, pass } from "../lib/result.mjs";

const WORKSPACE = "/github/workspace";
const RUNNER_DIR = "/__grader";

const envArgs = (env) => Object.entries(env).flatMap(([key, value]) => ["--env", `${key}=${value}`]);

function readKeyValueFile(path) {
  if (!existsSync(path)) return {};
  const values = {};
  for (const line of readFileSync(path, "utf8").split("\n")) {
    const match = /^([A-Za-z_]\w*)=(.*)$/.exec(line);
    if (match) values[match[1]] = match[2];
  }
  return values;
}

const isHostDockerCommand = (command) => {
  const lines = command.split("\n").map((line) => line.trim()).filter((line) => line !== "" && !line.startsWith("#"));
  return lines.length > 0 && lines.every((line) => /^docker\s/.test(line));
};

export async function checkCi(ctx) {
  const workflows = await readWorkflows(ctx.repo);
  if (workflows.length === 0) return fail("no workflow file in .github/workflows", ["no .github/workflows/*.yml"], { workflows: [] });

  const jobs = [];
  let counter = 0;
  for (const workflow of workflows) {
    if (!workflow.doc) {
      jobs.push({ workflow: workflow.file, jobId: "(parse error)", status: "failed", reason: workflow.error, steps: [] });
      continue;
    }
    for (const [jobId, job] of Object.entries(workflow.doc.jobs ?? {})) {
      counter += 1;
      const plan = planJob({ jobId, job, workflowEnv: workflow.doc.env ?? {}, emulate: ctx.adapter.ci.emulate });
      ctx.log(`CI ${workflow.file} › ${jobId}`);
      jobs.push({ workflow: workflow.file, ...(await runJob(ctx, plan, counter)) });
    }
  }

  const steps = jobs.flatMap((job) => job.steps.map((step) => ({ ...step, job: job.jobId })));
  const executed = steps.filter((step) => step.status === "passed" || step.status === "failed");
  const failed = executed.filter((step) => step.status === "failed");
  const notRun = steps.filter((step) => step.status === "not-run");
  const evidence = [
    `${workflows.length} workflow file(s): ${workflows.map((workflow) => workflow.file).join(", ")}`,
    `${executed.length} step(s) run locally, ${failed.length} failed; ${notRun.length} not runnable here; ${steps.filter((step) => step.status === "skipped").length} skipped by their conditions or an earlier failure`,
  ];
  for (const job of jobs) {
    evidence.push(`job ${job.jobId}: ${job.status}${job.reason ? ` (${job.reason})` : ""}${job.image ? ` [${job.imageNote}]` : ""}`);
    for (const step of job.steps) evidence.push(`  ${step.status}: ${step.name}${step.reason ? ` — ${step.reason}` : ""}${step.exitCode !== undefined ? ` (exit ${step.exitCode}, ${Math.round(step.durationMs / 1000)} s)` : ""}`);
  }
  for (const step of failed) evidence.push(`failed step "${step.name}" (job ${step.job}) output:\n${step.output}`);
  const details = { workflows: workflows.map((workflow) => workflow.file), jobs };
  if (executed.length === 0) return fail("no CI step could run locally, so passing could not be shown", evidence, details);
  if (failed.length > 0) return fail(`${failed.length} CI step(s) failed locally: ${failed.map((step) => step.name).join("; ")}`, evidence, details);
  return pass(`all ${executed.length} locally runnable CI step(s) passed`, evidence, details);
}

async function runJob(ctx, plan, counter) {
  const summary = { jobId: plan.jobId, name: plan.name, image: plan.image, imageNote: plan.imageNote, steps: [], status: "passed", reason: null };
  if (!plan.runnable) return { ...summary, status: "not-run", reason: plan.reason };
  if (plan.if !== undefined) {
    const allowed = shouldRunStep(plan.if, { env: plan.env, jobFailed: false });
    if (allowed === UNKNOWN) return { ...summary, status: "not-run", reason: `job condition needs the GitHub context: ${plan.if}` };
    if (!allowed) return { ...summary, status: "skipped", reason: `job condition is false: ${plan.if}` };
  }

  const root = join(ctx.work, "ci", `${String(counter).padStart(2, "0")}-${plan.jobId}`);
  const workspace = join(root, "workspace");
  const runnerFiles = join(root, "runner");
  mkdirSync(runnerFiles, { recursive: true });
  await snapshotRepository(ctx.repo, workspace);
  for (const file of ["env", "output", "path", "summary"]) writeFileSync(join(runnerFiles, file), "");

  const prefix = `${ctx.prefix}-ci${counter}`;
  const serviceNames = plan.services.map((service) => `${prefix}-svc-${service.name}`.toLowerCase().replace(/[^a-z0-9_.-]/g, "-"));
  const runnerName = `${prefix}-runner`;
  const containers = [runnerName, ...serviceNames];
  const builtTags = new Set();
  ctx.cleanup.push(async () => {
    await removeContainers(containers);
    if (!ctx.keepImages && builtTags.size > 0) await docker(["image", "rm", "--force", ...builtTags], { timeoutMs: 120_000 });
  });
  await removeContainers(containers);

  try {
    // Services share the first service's network namespace, like localhost on a runner.
    for (const [index, service] of plan.services.entries()) {
      const args = ["run", "--detach", "--name", serviceNames[index]];
      if (index > 0) args.push("--network", `container:${serviceNames[0]}`);
      args.push(...envArgs(service.env), ...service.options, service.image);
      const started = await docker(args, { timeoutMs: 5 * 60_000 });
      if (started.code !== 0) return { ...summary, status: "failed", reason: `service ${service.name} did not start: ${started.stderr.trim()}` };
      if (service.options.includes("--health-cmd")) {
        const deadline = Date.now() + 120_000;
        let health;
        do {
          await sleep(1000);
          health = (await containerState(serviceNames[index]))?.Health?.Status;
        } while (health !== "healthy" && Date.now() < deadline);
        if (health !== "healthy") return { ...summary, status: "failed", reason: `service ${service.name} never became healthy` };
      } else {
        await sleep(5000);
      }
    }

    const runnerArgs = ["run", "--detach", "--name", runnerName];
    if (serviceNames.length > 0) runnerArgs.push("--network", `container:${serviceNames[0]}`);
    runnerArgs.push(
      "--volume", `${workspace}:${WORKSPACE}`, "--volume", `${runnerFiles}:${RUNNER_DIR}`, "--workdir", WORKSPACE,
      "--entrypoint", "tail", plan.image, "-f", "/dev/null",
    );
    const runner = await docker(runnerArgs, { timeoutMs: 10 * 60_000 });
    if (runner.code !== 0) return { ...summary, status: "failed", reason: `runner container did not start: ${tail(runner.stderr, 3)}` };
    const basePath = (await docker(["exec", runnerName, "sh", "-c", "printf %s \"$PATH\""], { timeoutMs: 30_000 })).stdout || "/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin";

    const githubEnv = {};
    const addedPath = [];
    let jobFailed = false;
    for (const step of plan.steps) {
      const record = { index: step.index, name: step.name };
      const conditionEnv = { ...plan.env, ...githubEnv };
      const allowed = shouldRunStep(step.if, { env: conditionEnv, jobFailed });
      if (allowed === UNKNOWN) { summary.steps.push({ ...record, status: "not-run", reason: `condition needs the GitHub context: ${step.if}` }); continue; }
      if (!allowed) { summary.steps.push({ ...record, status: "skipped", reason: jobFailed && !step.if ? "an earlier step failed" : `condition false: ${step.if ?? "success()"}` }); continue; }
      if (step.action === "builtin") { summary.steps.push({ ...record, status: "builtin", reason: step.reason }); continue; }
      if (step.action === "skip") { summary.steps.push({ ...record, status: "not-run", reason: step.reason }); continue; }

      const env = {};
      const unresolved = [];
      for (const [key, value] of Object.entries({ ...plan.env, ...githubEnv, ...step.env })) {
        const filled = substitute(value, { ...plan.env, ...githubEnv });
        env[key] = filled.value;
        unresolved.push(...filled.unresolved);
      }
      const commands = step.commands.map((command) => substitute(command, env));
      unresolved.push(...commands.flatMap((command) => command.unresolved));
      if (unresolved.length > 0) { summary.steps.push({ ...record, status: "not-run", reason: `uses the GitHub expression context: ${[...new Set(unresolved)].join(", ")}` }); continue; }
      const script = commands.map((command) => command.value).join("\n");
      const scriptName = `step-${String(step.index).padStart(2, "0")}.sh`;
      writeFileSync(join(runnerFiles, scriptName), `${script}\n`);
      const workingDirectory = step.workingDirectory ?? plan.defaults.workingDirectory;
      const timeoutMs = 30 * 60_000;
      const githubVariables = {
        CI: "true", GITHUB_ACTIONS: "true", RUNNER_OS: "Linux",
        GITHUB_WORKSPACE: WORKSPACE, GITHUB_ENV: `${RUNNER_DIR}/env`, GITHUB_OUTPUT: `${RUNNER_DIR}/output`,
        GITHUB_PATH: `${RUNNER_DIR}/path`, GITHUB_STEP_SUMMARY: `${RUNNER_DIR}/summary`,
      };
      let result;
      if (isHostDockerCommand(script)) {
        for (const match of script.matchAll(/(?:-t|--tag)[\s=]+([^\s]+)/g)) builtTags.add(match[1]);
        result = await run("bash", ["--noprofile", "--norc", "-eo", "pipefail", join(runnerFiles, scriptName)], {
          cwd: workingDirectory ? join(workspace, workingDirectory) : workspace,
          env: { ...env, CI: "true" }, timeoutMs,
        });
        record.ranOn = "host";
      } else {
        const execEnv = { ...githubVariables, ...env };
        if (addedPath.length > 0) execEnv.PATH = `${addedPath.join(":")}:${basePath}`;
        const shell = step.shell ?? plan.defaults.shell;
        const invocation = shell === "sh"
          ? `exec sh -e ${RUNNER_DIR}/${scriptName}`
          : `if command -v bash >/dev/null 2>&1; then exec bash --noprofile --norc -eo pipefail ${RUNNER_DIR}/${scriptName}; else exec sh -e ${RUNNER_DIR}/${scriptName}; fi`;
        result = await docker([
          "exec", "--workdir", workingDirectory ? `${WORKSPACE}/${workingDirectory}` : WORKSPACE,
          ...envArgs(execEnv), runnerName, "sh", "-c", invocation,
        ], { timeoutMs });
        record.ranOn = "container";
      }
      Object.assign(githubEnv, readKeyValueFile(join(runnerFiles, "env")));
      writeFileSync(join(runnerFiles, "env"), "");
      const pathAdditions = readFileSync(join(runnerFiles, "path"), "utf8").split("\n").map((line) => line.trim()).filter(Boolean);
      addedPath.unshift(...pathAdditions.reverse());
      writeFileSync(join(runnerFiles, "path"), "");

      record.exitCode = result.timedOut ? "timeout" : result.code;
      record.durationMs = result.durationMs;
      if (step.emulated) record.reason = `stand-in: ${step.emulated}`;
      if (result.code === 0 && !result.timedOut) {
        record.status = "passed";
      } else {
        record.status = "failed";
        record.output = tail(`${result.stdout}\n${result.stderr}`, 25);
        jobFailed = true;
      }
      summary.steps.push(record);
    }
    const ran = summary.steps.some((step) => step.status === "passed" || step.status === "failed");
    summary.status = jobFailed ? "failed" : ran ? "passed" : "nothing run locally";
    return summary;
  } finally {
    await removeContainers(containers);
  }
}

// Exposed for tests of the job-level condition handling.
export const internals = { evaluateExpression, isHostDockerCommand };
