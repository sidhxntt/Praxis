#!/usr/bin/env node
// The task set: what is there, and whether every task matches the format.
//
// Usage:
//   node runner/bin/tasks.mjs [--json] [--held-out include|exclude|only] [--check]
//
// --check validates every task and exits 1 when one is malformed; it is what
// the harness's own test suite and the workflow run.

import { parseArgs } from "node:util";
import { loadTasks, taskIds } from "../src/tasks.mjs";

const { values } = parseArgs({
  options: {
    json: { type: "boolean", default: false },
    "held-out": { type: "string", default: "include" },
    check: { type: "boolean", default: false },
  },
});

const problems = [];
let tasks = [];
try {
  tasks = loadTasks({ heldOut: values["held-out"] });
} catch (error) {
  problems.push(error.message);
}

if (problems.length > 0) {
  process.stderr.write(`${problems.join("\n")}\n`);
  process.exit(1);
}

if (values.json) {
  process.stdout.write(`${JSON.stringify(tasks.map(({ dir, ...task }) => task), null, 2)}\n`);
} else {
  const counts = { greenfield: 0, "day-two": 0, sequence: 0 };
  for (const task of tasks) counts[task.kind] += 1;
  for (const task of tasks) {
    const flags = [task.kind, task.heldOut ? "held out" : "open", `baseline ${task.baseline}`, task.kind === "sequence" ? `${task.steps.length} steps` : ""].filter(Boolean);
    process.stdout.write(`${task.id.padEnd(22)} ${task.title}\n${" ".repeat(22)} ${flags.join(" · ")}\n`);
  }
  const heldOut = tasks.filter((task) => task.heldOut).length;
  process.stdout.write(`\n${tasks.length} of ${taskIds().length} tasks: ${counts.greenfield} greenfield, ${counts["day-two"]} day-two, ${counts.sequence} sequences; ${heldOut} held out\n`);
}

if (values.check) {
  const all = loadTasks();
  const heldOut = all.filter((task) => task.heldOut).length;
  if (heldOut * 4 < all.length) {
    process.stderr.write(`only ${heldOut} of ${all.length} tasks are held out; at least a quarter must be (spec 12.2)\n`);
    process.exit(1);
  }
}
