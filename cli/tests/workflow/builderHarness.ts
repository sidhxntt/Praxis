import { BuilderContext, BuilderIO, StepId } from "../../src/workflow/builder";
import { Screen } from "../../src/workflow/prompts";
import { templateAvailability } from "../../src/workflow/builder";
import { answersToRecord } from "../../src/workflow/answers";
import { normalizeConfig } from "../../src/config/normalize";

/**
 * A scripted person for the builder: each question gets the next queued
 * answer meant for it, or Enter (the question's starting answer). Everything
 * the builder shows is recorded in order.
 */
export interface ScriptedIO extends BuilderIO {
  events: string[];
  screens: Array<{ step: StepId | "action"; screen: Screen }>;
  plans: string[][];
  /** Everything shown, in order, with each answer: what a transcript of the run needs. */
  log: LogEntry[];
}

export type LogEntry =
  | { type: "ask"; step: StepId | "action"; screen: Screen; answer: unknown }
  | { type: "warn"; message: string }
  | { type: "fixed"; title: string; value: string }
  | { type: "show"; title: string; lines: string[] };

export type Reply = [step: StepId | "action", answer: unknown];

/** What pressing Enter gives on a screen. */
export function enter(screen: Screen): unknown {
  switch (screen.kind) {
    case "select":
      return screen.initial;
    case "checklist":
      return [
        ...screen.choices.filter((choice) => choice.locked).map((choice) => choice.value),
        ...screen.initial,
      ].filter((value, index, all) => all.indexOf(value) === index);
    case "confirm":
      return screen.initial;
    case "text":
      return screen.initial ?? "";
  }
}

export function scriptedIO(replies: Reply[] = []): ScriptedIO {
  const queue = [...replies];
  const io: ScriptedIO = {
    events: [],
    screens: [],
    plans: [],
    log: [],
    async ask(screen, step) {
      if (io.screens.length > 200) throw new Error(`the builder keeps asking: ${io.events.slice(-6).join(" | ")}`);
      io.screens.push({ step, screen });
      const index = queue.findIndex(([target]) => target === step);
      // Only the first queued reply may answer: a reply meant for a later
      // question must not be used by an earlier one asked again.
      const answer = index === 0 ? queue.shift()![1] : enter(screen);
      io.events.push(`ask ${step} -> ${JSON.stringify(answer)}`);
      io.log.push({ type: "ask", step, screen, answer });
      return answer;
    },
    fixed(title, value) {
      io.events.push(`fixed ${title}: ${value}`);
      io.log.push({ type: "fixed", title, value });
    },
    warn(message) {
      io.events.push(`warn ${message}`);
      io.log.push({ type: "warn", message });
    },
    show(title, lines) {
      io.plans.push([...lines]);
      io.events.push(`show ${title}`);
      io.log.push({ type: "show", title, lines: [...lines] });
    },
    cancel(message) {
      io.events.push(`cancel ${message}`);
    },
  };
  return io;
}

/** A context with every tool installed and this build's real availability. */
export function testContext(overrides: Partial<BuilderContext> = {}): BuilderContext {
  return {
    cwd: "/nonexistent-praxis-builder-test",
    run: { installDependencies: false, initializeGit: false },
    insideRepository: false,
    hasTool: () => true,
    unavailable: templateAvailability(),
    chooseUiStyle: async () => "omni",
    ...overrides,
  };
}

/** Availability as it will be once every module ships: nothing is pending. */
export const everythingAvailable: BuilderContext["unavailable"] = () => undefined;

/**
 * A context for flows this build cannot compose yet (Clerk, social sign-in and
 * capabilities on a serverless platform): nothing is pending, and the answers
 * are checked as a version 4 record only, since the engine view refuses what
 * it cannot compose.
 */
export function futureContext(overrides: Partial<BuilderContext> = {}): BuilderContext {
  return testContext({
    unavailable: everythingAvailable,
    toConfig: (answers, run) => {
      normalizeConfig(answersToRecord(answers, run));
      return { name: answers.name } as never;
    },
    ...overrides,
  });
}
