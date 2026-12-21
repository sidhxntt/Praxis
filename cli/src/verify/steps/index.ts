import type { VerifyStep } from "../types";
import { RUNTIME_STEPS } from "./runtime";
import { STATIC_STEPS } from "./static";
import { TEST_STEPS } from "./tests";

/** Every step, in run order: static, then tests, then runtime. */
export function defaultSteps(): VerifyStep[] {
  return [...STATIC_STEPS, ...TEST_STEPS, ...RUNTIME_STEPS];
}
