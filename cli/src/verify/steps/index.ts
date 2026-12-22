import type { VerifyStep } from "../types";
import { convexCodegenStep, convexRuntimeStep } from "./convex";
import { RUNTIME_STEPS } from "./runtime";
import { STATIC_STEPS } from "./static";
import { TEST_STEPS } from "./tests";

/** Every step, in run order: static, then tests, then runtime. */
export function defaultSteps(): VerifyStep[] {
  return [...STATIC_STEPS, convexCodegenStep, ...TEST_STEPS, ...RUNTIME_STEPS, convexRuntimeStep];
}
