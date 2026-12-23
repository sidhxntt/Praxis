#!/usr/bin/env node
// Grader calibration (spec 12.4): for every task, the reference solution must
// pass and the deliberately broken one must fail, on every arm it is run on.
// Everything happens through the runner in --dry-run mode, so no agent and no
// model API is involved.
//
// Usage:
//   node runner/bin/calibrate.mjs [--arms a,c] [--tasks id,id] [--praxis-version 2.0]
//                                 [--port 41800] [--out <results.json>] [--keep]
//
// Exit code: 0 when every expectation held, 1 when one did not.

import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { parseArgs } from "node:util";
import { runOnce } from "../src/run.mjs";
import { prepareArm } from "../src/snapshot.mjs";
import { loadTasks } from "../src/tasks.mjs";
import { RUNS_ROOT } from "../src/paths.mjs";

const { values } = parseArgs({
  options: {
    arms: { type: "string", default: "a,c" },
    tasks: { type: "string" },
    "praxis-version": { type: "string", default: "2.0" },
    "praxis-cli": { type: "string" },
    port: { type: "string", default: "41800" },
    out: { type: "string" },
    keep: { type: "boolean", default: false },
    "no-cache": { type: "boolean", default: false },
    help: { type: "boolean", short: "h", default: false },
  },
});

if (values.help) {
  process.stdout.write("node runner/bin/calibrate.mjs [--arms a,c] [--tasks id,id] [--praxis-version 2.0] [--port 41800] [--out results.json] [--keep]\n");
  process.exit(0);
}

const wanted = values.tasks ? values.tasks.split(",").map((id) => id.trim()) : null;
const tasks = loadTasks().filter((task) => !wanted || wanted.includes(task.id));
const arms = values.arms.split(",").map((id) => id.trim());
const port = Number(values.port);
const results = [];
const log = (message) => process.stderr.write(`[calibrate] ${message}\n`);

// Every calibration run of one arm starts from the same state, so the arm is
// prepared once and cloned, unless --no-cache asks for a fresh setup each time.
const prepared = {};
if (!values["no-cache"]) {
  for (const armId of arms) {
    const dir = join(RUNS_ROOT, ".arms", `${armId}-${values["praxis-version"]}`);
    await prepareArm({ armId, praxisVersion: values["praxis-version"], praxisCli: values["praxis-cli"], dir, log: (message) => log(`arm ${armId}: ${message}`) });
    prepared[armId] = dir;
  }
}

for (const task of tasks) {
  for (const armId of arms) {
    for (const solution of ["reference", "broken"]) {
      const expected = solution === "reference" ? "pass" : "fail";
      const started = Date.now();
      let verdict = "error";
      let detail = "";
      let runDir = null;
      let attempts = 0;
      // A run that could not start because the Docker daemon was busy is
      // retried once; a shared machine is not evidence about a solution.
      while (attempts < 2) {
        attempts += 1;
        try {
          const run = await runOnce({
            taskId: task.id,
            armId,
            dryRun: true,
            solution,
            praxisVersion: values["praxis-version"],
            praxisCli: values["praxis-cli"],
            port,
            armSnapshot: prepared[armId] ?? null,
            log: (message) => process.stderr.write(`  ${task.id}/${armId}/${solution}: ${message}\n`),
          });
          if (runDir && !values.keep) rmSync(`${runDir}/repo`, { recursive: true, force: true });
          runDir = run.runDir;
          verdict = run.record.verdict ?? "error";
          detail = run.record.grading?.log?.split("\n").filter((line) => line.includes("grade-task")).slice(-1)[0] ?? "";
        } catch (error) {
          verdict = "error";
          detail = error?.message ?? String(error);
        }
        if (verdict !== "not-run") break;
        log(`${task.id} ${armId} ${solution}: could not start, retrying once`);
      }
      const ok = verdict === expected;
      results.push({
        task: task.id,
        arm: armId,
        praxisVersion: armId === "c" || armId === "d" ? values["praxis-version"] : null,
        solution,
        expected,
        verdict,
        ok,
        detail: detail.slice(0, 400),
        durationMs: Date.now() - started,
        attempts,
        runDir,
      });
      log(`${ok ? "ok  " : "FAIL"} ${task.id} ${armId} ${solution}: ${verdict} (expected ${expected}) in ${Math.round((Date.now() - started) / 1000)} s`);
      if (runDir && !values.keep) rmSync(`${runDir}/repo`, { recursive: true, force: true });
    }
  }
}

const failures = results.filter((entry) => !entry.ok);
const notRun = results.filter((entry) => entry.verdict === "not-run");
const summary = {
  calibratedAt: new Date().toISOString(),
  arms,
  praxisVersion: values["praxis-version"],
  tasks: tasks.map((task) => task.id),
  total: results.length,
  failures: failures.length,
  notRun: notRun.length,
  results,
};
if (values.out) {
  mkdirSync(dirname(values.out), { recursive: true });
  writeFileSync(values.out, `${JSON.stringify(summary, null, 2)}\n`);
}
process.stdout.write(`${results.length - failures.length} of ${results.length} expectations held${notRun.length > 0 ? `; ${notRun.length} could not run` : ""}\n`);
for (const failure of failures) process.stdout.write(`- ${failure.task} ${failure.arm} ${failure.solution}: ${failure.verdict} (expected ${failure.expected}) ${failure.detail}\n`);
process.exit(failures.length === 0 ? 0 : 1);
