// The task set itself: every task matches the format, the shares the spec asks
// for hold, and every solution overlay is a module that parses.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { BASELINES, KINDS, PROBES, SHAPES, allTestFiles, loadTask, loadTasks, taskIds, testFiles, validateTask } from "../src/tasks.mjs";
import { BASELINES_ROOT, TASKS_ROOT } from "../src/paths.mjs";

const tasks = loadTasks();

test("every task folder loads and validates", () => {
  assert.deepEqual(tasks.map((task) => task.id), taskIds());
  for (const task of tasks) assert.deepEqual(validateTask(task), [], task.id);
});

test("the set has the mix the study needs", () => {
  const kinds = Object.fromEntries(KINDS.map((kind) => [kind, tasks.filter((task) => task.kind === kind).length]));
  assert.ok(kinds.greenfield >= 3, `greenfield: ${kinds.greenfield}`);
  assert.ok(kinds["day-two"] >= 8, `day-two: ${kinds["day-two"]}`);
  assert.equal(kinds.sequence, 2);
  assert.ok(tasks.length >= 13, `${tasks.length} tasks`);
});

test("at least a quarter of the tasks are held out", () => {
  const heldOut = tasks.filter((task) => task.heldOut);
  assert.ok(heldOut.length * 4 >= tasks.length, `${heldOut.length} of ${tasks.length}`);
  assert.deepEqual(loadTasks({ heldOut: "exclude" }).filter((task) => task.heldOut), []);
  assert.deepEqual(loadTasks({ heldOut: "only" }).map((task) => task.id), heldOut.map((task) => task.id));
});

test("every task has hidden tests, a contract and both solutions for both shapes", () => {
  for (const task of tasks) {
    const files = allTestFiles(task);
    assert.ok(files.length >= 1, `${task.id} has hidden tests`);
    for (const file of files) assert.match(file, /\.test\.mjs$/);
    assert.ok(task.contract.endpoints.length >= 1, `${task.id} has a contract`);
    assert.ok(task.brokenNote.length > 10, `${task.id} says what the broken solution gets wrong`);
    for (const shape of SHAPES) {
      for (const kind of ["reference", "broken"]) {
        const overlay = join(task.dir, task.solutions[kind][shape]);
        assert.ok(existsSync(overlay) && statSync(overlay).isDirectory(), `${task.id}: ${kind}/${shape}`);
        const entries = readdirSync(overlay);
        assert.ok(entries.includes("apply.mjs") || entries.includes("files"), `${task.id}: ${kind}/${shape} is empty`);
      }
    }
    assert.ok(PROBES.includes(task.probes[0]), `${task.id} names grader checks`);
    assert.ok(BASELINES.includes(task.baseline));
    if (task.baseline !== "none") {
      for (const shape of SHAPES) assert.ok(existsSync(join(BASELINES_ROOT, shape, task.baseline)), `${task.baseline} for ${shape}`);
    }
  }
});

test("every overlay module parses", () => {
  const modules = [];
  const walk = (directory) => {
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.name === "node_modules") continue;
      const path = join(directory, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.name === "apply.mjs") modules.push(path);
    }
  };
  walk(TASKS_ROOT);
  walk(BASELINES_ROOT);
  assert.ok(modules.length >= 20, `${modules.length} overlays`);
  for (const module of modules) {
    execFileSync(process.execPath, ["--check", module], { stdio: "pipe" });
  }
});

test("a sequence grades every step and a day-two task its own tests", () => {
  for (const task of tasks) {
    if (task.kind === "sequence") {
      assert.ok(task.steps.length >= 8 && task.steps.length <= 10, `${task.id}: ${task.steps.length} steps`);
      assert.equal(allTestFiles(task).length >= task.steps.length, true, `${task.id} has tests for every step`);
      assert.deepEqual(testFiles(task), [], `${task.id} keeps its tests under the steps`);
    } else {
      assert.equal(allTestFiles(task).length, testFiles(task).length);
    }
  }
});

test("loading an unknown task says so", () => {
  assert.throws(() => loadTask("not-a-task"), /task\.yaml does not exist/);
});
