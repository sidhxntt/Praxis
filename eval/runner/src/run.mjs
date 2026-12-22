// One run: set up the arm, give the task to the agent (or, with --dry-run,
// replay a stored solution), collect the repository and the transcript, and —
// with --grade — hand the result to the grader, which is a separate process
// and holds no Praxis code.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { arm as resolveArm, shapeOf } from "../../arms/index.mjs";
import { run as runCommand } from "../../arms/common.mjs";
import { CLAUDE_CODE_VERSION, agentCommand, allowedToolsFor, credentials, mcpConfig } from "./agent.mjs";
import { collectDiff, commitState, repositoryFiles, repositoryManifest, writeTranscript } from "./collect.mjs";
import { applyOverlay, baselineOverlay, seedOverlay, solutionOverlay } from "./overlay.mjs";
import { GRADER_ROOT, REPOSITORY_ROOT, RUNS_ROOT } from "./paths.mjs";
import { allTestFiles, loadTask, testFiles } from "./tasks.mjs";
import { buildImage, praxisMcpServer, runInSandbox, writeMcpConfig } from "./sandbox.mjs";
import { restoreArm } from "./snapshot.mjs";

const stamp = () => new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);

/**
 * The prompt an agent is given: the task, its contract, and how it is graded.
 *
 * A sequence step is given **only its own slice** of the contract. Telling step
 * 1 what steps 2 to 8 will ask for would let the agent build for changes it
 * could not have known were coming, which is exactly the accumulated decay the
 * drift metric measures (spec 12.2, M5). The whole contract is only ever used
 * for the grading at the end.
 */
export function promptFor(task, { step } = {}) {
  const endpoints = step ? step.contract.endpoints : task.contract.endpoints;
  // The general rules hold for every step; a step may add its own.
  const rules = step ? [...task.contract.rules, ...step.contract.rules] : task.contract.rules;
  const lines = [step ? step.prompt.trim() : task.prompt.trim(), "", "The API contract this is graded against:"];
  for (const endpoint of endpoints) lines.push(`- ${endpoint}`);
  for (const rule of rules) lines.push(`- ${rule}`);
  lines.push("", `How it is run: ${task.contract.start}`);
  // A step is told about a variable only when its own text names it: the
  // environment of a later step is part of what that step has to work out.
  const text = step ? [step.prompt, ...endpoints, ...rules].join("\n") : null;
  const env = Object.entries(task.env).filter(([key]) => text === null || text.includes(key));
  if (env.length > 0) {
    lines.push("", "Environment the graded run sets:");
    for (const [key, value] of env) lines.push(`- ${key}=${value}`);
  }
  lines.push("", "Hidden tests check the contract over HTTP. Do not change what the contract says.");
  return lines.join("\n");
}

function runName(options) {
  const version = options.armId === "c" || options.armId === "d" ? `-${options.praxisVersion}` : "";
  return `${stamp()}-${options.taskId}-${options.armId}${version}-r${options.repeat}`;
}

/**
 * @param {{
 *   taskId: string, armId: string, repeat?: number, dryRun?: boolean, solution?: "reference"|"broken",
 *   praxisVersion?: string, praxisCli?: string, sandbox?: "docker"|"host", model?: string,
 *   port?: number, grade?: boolean, outDir?: string, log?: (message: string) => void,
 * }} options
 */
export async function runOnce(options) {
  const log = options.log ?? (() => {});
  const task = loadTask(options.taskId);
  const armId = options.armId;
  const armModule = resolveArm(armId);
  const praxisVersion = options.praxisVersion ?? "2.0";
  const repeat = options.repeat ?? 1;
  const dryRun = options.dryRun === true;
  const solution = options.solution ?? "reference";
  const sandbox = options.sandbox ?? (dryRun ? "host" : "docker");
  if (!dryRun && sandbox === "host") throw new Error("an agent run always uses the container sandbox; --sandbox host is for --dry-run only");

  const shape = shapeOf(armId, { praxisVersion });
  const runDir = join(options.outDir ?? RUNS_ROOT, runName({ ...options, taskId: task.id, armId, repeat, praxisVersion }));
  const repo = join(runDir, "repo");
  mkdirSync(runDir, { recursive: true });

  const record = {
    runner: { claudeCode: CLAUDE_CODE_VERSION, node: process.version, sandbox },
    task: { id: task.id, kind: task.kind, heldOut: task.heldOut, baseline: task.baseline, steps: task.steps.map((step) => step.id) },
    arm: { id: armId, title: armModule.title, shape, praxisVersion: armId === "c" || armId === "d" ? praxisVersion : null },
    repeat,
    mode: dryRun ? `dry-run:${solution}` : "agent",
    startedAt: new Date().toISOString(),
  };

  // 1. The arm's starting point. A prepared arm (calibration) is cloned; a
  // scored run always sets its own up.
  let setup;
  if (options.armSnapshot) {
    log(`arm ${armId} (${shape}): cloning the prepared arm`);
    const prepared = JSON.parse(readFileSync(join(options.armSnapshot, "arm.json"), "utf8"));
    const restored = await restoreArm(options.armSnapshot, repo);
    setup = { shape: prepared.shape, repo, launch: prepared.launch, agent: prepared.agent, provenance: { ...prepared.provenance, prepared: true, cloned: restored.cloned } };
  } else {
    log(`arm ${armId} (${shape}): setting up`);
    setup = await armModule.setup({ repo, workDir: runDir, log, options: { praxisVersion, praxisCli: options.praxisCli } });
  }
  record.arm.provenance = setup.provenance;

  // 2. The baseline the task starts from, and a seeded defect when it has one.
  for (const overlay of [baselineOverlay(task, shape), seedOverlay(task, shape)]) {
    if (!overlay) continue;
    if (!existsSync(overlay)) {
      throw new Error(`task ${task.id} has no ${shape} overlay (${overlay}). Tasks that start from a baseline run on the shapes that have one; see eval/arms/README.md.`);
    }
    log(`applying ${overlay.replace(REPOSITORY_ROOT, ".")}`);
    await applyOverlay(overlay, { repo, shape, task, arm: armId, log });
  }
  const start = await commitState(repo, `Starting state for ${task.id} on arm ${armId}`);
  record.startingCommit = start.commit;

  // 3. The work itself.
  const transcript = [];
  if (dryRun) {
    const reference = solutionOverlay(task, shape, "reference");
    if (!existsSync(reference)) throw new Error(`task ${task.id} has no reference solution for the ${shape} shape`);
    log(`replaying the reference solution (${shape})`);
    const applied = [await applyOverlay(reference, { repo, shape, task, arm: armId, log })];
    if (solution === "broken") {
      const broken = solutionOverlay(task, shape, "broken");
      log("applying the broken overlay on top of the reference");
      applied.push(await applyOverlay(broken, { repo, shape, task, arm: armId, log }));
    }
    record.replay = { solution, overlays: applied.map((entry) => entry.overlay.replace(REPOSITORY_ROOT, ".")), note: solution === "broken" ? task.brokenNote : "" };
  } else {
    const access = credentials();
    if (access.kind === "none") throw new Error("no model access: set ANTHROPIC_API_KEY, or CLAUDE_CODE_OAUTH_TOKEN for a Claude subscription");
    // The agent runs in the pinned image, so it has to exist before the first
    // session. The build is cached by tag, so this costs nothing after the
    // first run on a machine.
    if (sandbox === "docker") await buildImage({ log });
    // Only a Praxis arm has MCP tools, and they are the version's own. The
    // server has to be reachable *inside* the container, so the 2.0 build is
    // mounted there and the configuration is mounted as a file of its own.
    const mounts = [];
    let mcp = null;
    if (setup.agent?.mcp) {
      const server = praxisMcpServer({ praxisVersion, cliEntry: options.praxisCli });
      const written = writeMcpConfig(runDir, mcpConfig(server.command));
      mcp = written.containerPath;
      mounts.push(written.mount, ...server.mounts);
      record.arm.mcp = { command: server.command, config: mcp, mounts: server.mounts.map((entry) => entry.target) };
    }
    // Headless mode denies what is not allowed, so the MCP tools are only on
    // the list for an arm that is configured with the server.
    const allowedTools = allowedToolsFor({ mcp: Boolean(mcp) });
    // A sequence is one session per step, each on the repository the step
    // before it left behind; everything else is a single session.
    const sessions = task.kind === "sequence" ? task.steps.map((step) => ({ step, prompt: promptFor(task, { step }) })) : [{ step: null, prompt: promptFor(task) }];
    record.agent = {
      credentials: access.kind,
      model: options.model,
      maxTurns: task.budget.maxTurns,
      wallClockSeconds: task.budget.wallClockSeconds,
      allowedTools,
      sessions: [],
      durationMs: 0,
    };
    for (const session of sessions) {
      const label = session.step ? `${task.id}-${session.step.id}` : task.id;
      const command = agentCommand({ prompt: session.prompt, model: options.model, maxTurns: task.budget.maxTurns, mcpConfig: mcp, allowedTools });
      log(`agent session ${label}`);
      const result = await runInSandbox({
        sandbox,
        command,
        repo,
        mounts,
        env: { [access.variable]: process.env[access.variable], CI: "true" },
        timeoutSeconds: task.budget.wallClockSeconds,
        name: `praxis-eval-${label}-${armId}-r${repeat}`,
        onLine: (line) => transcript.push(line),
        log,
      });
      const committed = session.step ? await commitState(repo, `Step ${session.step.order} (${session.step.id}) of ${task.id}`) : null;
      record.agent.sessions.push({
        step: session.step?.id ?? null,
        exitCode: result.code,
        durationMs: result.durationMs,
        commit: committed?.commit ?? null,
        stderrTail: result.stderr.split("\n").slice(-20).join("\n"),
      });
      record.agent.durationMs += result.durationMs;
      writeFileSync(join(runDir, session.step ? `prompt-${session.step.order}-${session.step.id}.txt` : "prompt.txt"), `${session.prompt}\n`);
    }
    record.agent.exitCode = record.agent.sessions.at(-1)?.exitCode ?? null;
  }
  writeTranscript(runDir, transcript);

  // 4. What the run produced.
  const end = await commitState(repo, `Result of ${task.id} on arm ${armId}`);
  record.resultCommit = end.commit;
  record.diff = await collectDiff(repo, start.commit, runDir);
  record.files = await repositoryFiles(repo);
  record.manifest = repositoryManifest(repo);

  // 5. The launch descriptor the grader starts the result with.
  const launch = { ...setup.launch, env: { ...setup.launch.env, ...task.env } };
  writeFileSync(join(runDir, "launch.json"), `${JSON.stringify(launch, null, 2)}\n`);

  record.finishedAt = new Date().toISOString();
  writeFileSync(join(runDir, "run.json"), `${JSON.stringify(record, null, 2)}\n`);

  // 6. The ten production-readiness probes, with the arm's adapter, through the
  // grader's own command line. Off by default: it builds an image per run.
  if (options.readiness && typeof armModule.adapter === "function") {
    const adapter = armModule.adapter({ praxisVersion });
    writeFileSync(join(runDir, "adapter.json"), `${JSON.stringify(adapter, null, 2)}\n`);
    log("production-readiness probes");
    const probed = await runCommand(process.execPath, [
      join(GRADER_ROOT, "bin", "grade.mjs"),
      "--project", repo,
      "--adapter", join(runDir, "adapter.json"),
      "--port", String((options.port ?? 41790) + 5),
      "--out", join(runDir, "readiness.json"),
    ], { timeoutMs: 60 * 60_000 });
    record.readiness = { exitCode: probed.code, log: probed.stderr.split("\n").slice(-12).join("\n") };
  }

  // 7. Grading, in a separate process: the grader imports nothing from here.
  if (options.grade !== false) {
    const port = options.port ?? 41790;
    const tests = task.kind === "sequence" ? allTestFiles(task) : testFiles(task);
    const args = [
      join(GRADER_ROOT, "bin", "grade-task.mjs"),
      "--repo", repo,
      "--launch", join(runDir, "launch.json"),
      "--port", String(port),
      "--prefix", `p7eval-${task.id}-${armId}`.slice(0, 40),
      "--work", runDir,
      "--out", join(runDir, "grading.json"),
      "--metrics", join(runDir, "metrics.json"),
      "--transcript", join(runDir, "transcript.jsonl"),
      "--numstat", join(runDir, "changes.numstat"),
    ];
    if (options.security) args.push("--security");
    for (const file of tests) args.push("--test", file);
    for (const [key, value] of Object.entries(task.env)) args.push("--env", `EVAL_${key}=${value}`);
    log(`grading (${tests.length} hidden test file(s))`);
    const graded = await runCommand(process.execPath, args, { timeoutMs: 45 * 60_000 });
    record.grading = { exitCode: graded.code, log: graded.stderr.split("\n").slice(-25).join("\n") };
    if (existsSync(join(runDir, "grading.json"))) {
      record.verdict = JSON.parse(readFileSync(join(runDir, "grading.json"), "utf8")).verdict;
    }
    writeFileSync(join(runDir, "run.json"), `${JSON.stringify(record, null, 2)}\n`);
  }

  return { runDir, record };
}
