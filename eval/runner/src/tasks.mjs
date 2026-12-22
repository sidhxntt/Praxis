// Loading and validating the task set (eval/tasks). A task is a folder with a
// task.yaml, hidden tests the agent never sees, and a reference and a broken
// solution per arm shape.

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { EVAL_ROOT, TASKS_ROOT } from "./paths.mjs";

export const KINDS = ["greenfield", "day-two", "sequence"];
/** Arm shapes a solution can be written for: a standalone app, or a Praxis project. */
export const SHAPES = ["bare", "praxis"];
/** Baseline repository states a task can start from (eval/baselines/<shape>/<name>). */
export const BASELINES = ["none", "orders"];
/** The production-readiness checks a task may declare as applicable (grader check ids). */
export const PROBES = [
  "image",
  "migrations",
  "readiness",
  "shutdown",
  "secrets",
  "password-hashing",
  "ci",
  "json-logs",
  "security-headers",
  "body-limit",
];

const TASK_ID = /^[a-z0-9][a-z0-9-]*$/;

/** Folders under eval/tasks that are shared material, not tasks. */
const NOT_A_TASK = new Set(["_lib", "_shared", "test"]);

export function taskIds({ root = TASKS_ROOT } = {}) {
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !NOT_A_TASK.has(entry.name))
    .map((entry) => entry.name)
    .sort();
}

/**
 * Reads one task. Throws with every problem listed when the folder does not
 * match the format; the runner and the report both go through here, so a
 * malformed task can never reach a run.
 */
export function loadTask(id, { root = TASKS_ROOT } = {}) {
  const dir = join(root, id);
  const file = join(dir, "task.yaml");
  if (!existsSync(file)) throw new Error(`Task ${id}: ${file} does not exist`);
  const raw = parse(readFileSync(file, "utf8"));
  const task = normalise(id, dir, raw);
  const problems = validateTask(task, { dir });
  if (problems.length > 0) throw new Error(`Task ${id} is invalid:\n- ${problems.join("\n- ")}`);
  return task;
}

export function loadTasks({ root = TASKS_ROOT, heldOut = "include" } = {}) {
  const tasks = taskIds({ root }).map((id) => loadTask(id, { root }));
  if (heldOut === "include") return tasks;
  if (heldOut === "only") return tasks.filter((task) => task.heldOut);
  return tasks.filter((task) => !task.heldOut);
}

function normalise(id, dir, raw) {
  const steps = (raw?.steps ?? []).map((step, index) => ({
    id: step?.id,
    title: step?.title ?? "",
    prompt: step?.prompt ?? "",
    // A step is graded against its own slice of the contract, and that slice is
    // all the agent is told: a step must not see what the steps after it will
    // ask for, or the drift measurement (M5) has nothing to measure.
    contract: {
      endpoints: step?.contract?.endpoints ?? [],
      rules: step?.contract?.rules ?? [],
    },
    tests: join("tests", step?.id ?? String(index)),
    order: index + 1,
  }));
  return {
    id,
    dir,
    kind: raw?.kind,
    title: raw?.title ?? "",
    heldOut: raw?.heldOut === true,
    author: raw?.author ?? "owner",
    baseline: raw?.baseline ?? "none",
    prompt: raw?.prompt ?? "",
    contract: {
      start: raw?.contract?.start ?? "",
      // A sequence's whole contract is the union of its steps', so the steps
      // are the single source of truth and nothing can be graded at the end
      // that no step ever asked for.
      endpoints: steps.length > 0
        ? [...new Set(steps.flatMap((step) => step.contract.endpoints))]
        : raw?.contract?.endpoints ?? [],
      rules: raw?.contract?.rules ?? [],
    },
    probes: raw?.probes ?? [],
    /** Environment the graded application is started with (the prompt names each variable). */
    env: Object.fromEntries(Object.entries(raw?.env ?? {}).map(([key, value]) => [key, String(value)])),
    budget: {
      maxTurns: raw?.budget?.maxTurns ?? 60,
      wallClockSeconds: raw?.budget?.wallClockSeconds ?? 1800,
    },
    brokenNote: raw?.brokenNote ?? "",
    /** A bug-fixing task seeds the defect into the starting state (seed/<shape>). */
    seed: raw?.seed === true,
    steps,
    tests: raw?.tests ?? "tests",
    solutions: Object.fromEntries(
      ["reference", "broken"].map((kind) => [
        kind,
        Object.fromEntries(SHAPES.map((shape) => [shape, join("solutions", kind, shape)])),
      ]),
    ),
  };
}

/** Test files (node --test) under a folder of the task, sorted. */
export function testFiles(task, folder = task.tests) {
  const root = join(task.dir, folder);
  if (!existsSync(root)) return [];
  // Step folders are listed through the step itself, so this does not recurse.
  return readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isFile() && entry.name.endsWith(".test.mjs"))
    .map((entry) => join(root, entry.name))
    .sort();
}

/** Every test file a task grades at the end: its own, plus every step's. */
export function allTestFiles(task) {
  if (task.kind !== "sequence") return testFiles(task);
  return task.steps.flatMap((step) => testFiles(task, step.tests));
}

export function validateTask(task, { dir } = {}) {
  const problems = [];
  const folder = dir ?? task.dir;
  if (!TASK_ID.test(task.id)) problems.push("id: lowercase letters, digits and dashes");
  if (!KINDS.includes(task.kind)) problems.push(`kind: one of ${KINDS.join(", ")}`);
  if (task.title.trim().length < 10) problems.push("title: one line saying what the task is");
  if (!BASELINES.includes(task.baseline)) problems.push(`baseline: one of ${BASELINES.join(", ")}`);
  if (!["owner", "external"].includes(task.author)) problems.push("author: owner or external");
  if (task.kind === "sequence") {
    if (task.steps.length < 8 || task.steps.length > 10) problems.push("steps: a sequence has 8 to 10 steps");
    for (const step of task.steps) {
      if (!TASK_ID.test(step.id ?? "")) problems.push(`steps[${step.order}].id: lowercase letters, digits and dashes`);
      if ((step.prompt ?? "").trim().length < 20) problems.push(`steps[${step.order}] (${step.id}): prompt is missing`);
      if (step.contract.endpoints.length === 0) problems.push(`steps[${step.order}] (${step.id}): contract.endpoints, the slice this step is graded against`);
      if (testFiles(task, step.tests).length === 0) problems.push(`steps[${step.order}] (${step.id}): no hidden tests in ${step.tests}`);
    }
  } else {
    if (task.steps.length > 0) problems.push("steps: only a sequence has steps");
    if (task.prompt.trim().length < 40) problems.push("prompt: the instruction the agent is given");
    if (testFiles(task).length === 0) problems.push(`tests: no hidden test files in ${task.tests}`);
  }
  if (task.contract.endpoints.length === 0) problems.push("contract.endpoints: the fixed API contract every arm is graded against");
  if (task.contract.start.trim() === "") problems.push("contract.start: how the graded app is started");
  if (task.probes.length === 0) problems.push("probes: the production-readiness checks that apply");
  for (const probe of task.probes) if (!PROBES.includes(probe)) problems.push(`probes: ${probe} is not a grader check`);
  for (const key of Object.keys(task.env)) if (!/^[A-Z][A-Z0-9_]*$/.test(key)) problems.push(`env: ${key} is not an environment variable name`);
  if (task.brokenNote.trim() === "") problems.push("brokenNote: what the broken solution gets wrong");
  if (!Number.isInteger(task.budget.maxTurns) || task.budget.maxTurns < 1) problems.push("budget.maxTurns: a whole number of agent turns");
  if (!Number.isInteger(task.budget.wallClockSeconds) || task.budget.wallClockSeconds < 60) problems.push("budget.wallClockSeconds: at least 60");
  for (const shape of SHAPES) {
    if (task.seed) {
      const seed = join(folder, "seed", shape);
      if (!existsSync(seed) || !statSync(seed).isDirectory()) problems.push(`seed/${shape}: the seeded defect for the ${shape} shape is missing`);
    }
    for (const kind of ["reference", "broken"]) {
      const path = join(folder, task.solutions[kind][shape]);
      if (!existsSync(path) || !statSync(path).isDirectory()) problems.push(`${task.solutions[kind][shape]}: the ${kind} solution for the ${shape} shape is missing`);
    }
  }
  return problems;
}

/** Where the harness and the tasks live, for callers that only import this module. */
export const roots = { eval: EVAL_ROOT, tasks: TASKS_ROOT };
