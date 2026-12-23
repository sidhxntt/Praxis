// Where everything lives, resolved from this file so every entry point agrees.

import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const EVAL_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const REPOSITORY_ROOT = resolve(EVAL_ROOT, "..");
export const TASKS_ROOT = join(EVAL_ROOT, "tasks");
export const BASELINES_ROOT = join(EVAL_ROOT, "baselines");
export const ARMS_ROOT = join(EVAL_ROOT, "arms");
export const GRADER_ROOT = join(EVAL_ROOT, "grader");
export const RUNS_ROOT = join(EVAL_ROOT, "runs");
export const SHARED_ROOT = join(TASKS_ROOT, "_shared");
