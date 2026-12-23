import { EventEmitter } from "node:events";
import { afterEach, describe, expect, it, vi } from "vitest";
import { exitCodeFor, EXIT_CODES } from "../../src/cli/exitCodes";
import { loadVerifyProject } from "../../src/verify/project";
import { runVerify, verifyExitCode } from "../../src/verify/runner";
import { VerifyToolsMissingError } from "../../src/verify/tools";
import type { Phase, StepOutcome, VerifyStep } from "../../src/verify/types";
import { fakeProject, removeTemporaryRoots, steppingClock } from "./helpers";

afterEach(removeTemporaryRoots);

function step(id: string, outcome: StepOutcome | (() => Promise<StepOutcome>), extra: Partial<VerifyStep> = {}): VerifyStep {
  const phase = id.split(".")[0] as Phase;
  return {
    id,
    phase,
    title: id.split(".")[1],
    run: typeof outcome === "function" ? outcome : async () => outcome,
    ...extra,
  };
}

const pass: StepOutcome = { ok: true, findings: [] };
const fail: StepOutcome = {
  ok: false,
  findings: [{ file: "src/a.ts", line: 1, rule: "lint/x", message: "bad", fix: "fix it" }],
};

function project() {
  return loadVerifyProject(fakeProject());
}

const base = { praxisVersion: "2.0.0", findExecutable: () => "/usr/bin/tool", now: steppingClock(5) };

describe("runVerify", () => {
  it("runs the phases in order whatever order the steps are listed in, and times each step", async () => {
    const order: string[] = [];
    const record = (id: string) => async () => (order.push(id), pass);
    const run = await runVerify({
      ...base,
      project: project(),
      signals: { on: vi.fn(), off: vi.fn(), exit: vi.fn() },
      steps: [step("runtime.up", record("runtime.up")), step("tests.unit", record("tests.unit")), step("static.lint", record("static.lint"))],
    });
    expect(order).toEqual(["static.lint", "tests.unit", "runtime.up"]);
    expect(run.report).toEqual({
      ok: true,
      steps: [
        { id: "static.lint", ok: true, durationMs: 5, findings: [] },
        { id: "tests.unit", ok: true, durationMs: 5, findings: [] },
        { id: "runtime.up", ok: true, durationMs: 5, findings: [] },
      ],
    });
    expect(verifyExitCode(run.report)).toBe(EXIT_CODES.success);
  });

  it("leaves out the runtime phase with --fast, and steps that do not apply", async () => {
    const runtime = vi.fn(async () => pass);
    const run = await runVerify({
      ...base,
      project: project(),
      signals: { on: vi.fn(), off: vi.fn(), exit: vi.fn() },
      fast: true,
      steps: [step("static.lint", pass), step("static.other", pass, { applies: () => false }), step("runtime.up", runtime)],
    });
    expect(runtime).not.toHaveBeenCalled();
    expect(run.report.steps.map((item) => item.id)).toEqual(["static.lint"]);
    expect(run.skippedPhases).toEqual([{ phase: "runtime", reason: "--fast" }]);
  });

  it("fails the run (exit code 1) on findings, skips what needs a failed step, and skips runtime after a failure", async () => {
    const runtime = vi.fn(async () => pass);
    const run = await runVerify({
      ...base,
      project: project(),
      signals: { on: vi.fn(), off: vi.fn(), exit: vi.fn() },
      steps: [
        step("static.dependencies", fail),
        step("static.lint", pass, { needs: ["static.dependencies"] }),
        step("static.doctor", pass, { needs: ["static.not-applicable"] }),
        step("tests.unit", pass, { needs: ["static.lint"] }),
        step("runtime.up", runtime),
      ],
    });
    expect(run.report.ok).toBe(false);
    expect(run.report.steps.map((item) => item.id)).toEqual(["static.dependencies", "static.doctor"]);
    expect(run.skipped.map((item) => [item.id, item.reason])).toEqual([
      ["static.lint", "needs static.dependencies"],
      ["tests.unit", "needs static.lint"],
    ]);
    expect(run.skippedPhases).toEqual([{ phase: "runtime", reason: "earlier steps failed" }]);
    expect(runtime).not.toHaveBeenCalled();
    expect(verifyExitCode(run.report)).toBe(EXIT_CODES.findings);
  });

  it("passes with notes: findings in a step that passed do not fail the run", async () => {
    const note: StepOutcome = { ok: true, findings: [{ file: null, line: null, rule: "verify/not-available", message: "later", fix: "none" }] };
    const run = await runVerify({ ...base, project: project(), signals: { on: vi.fn(), off: vi.fn(), exit: vi.fn() }, steps: [step("static.platform", note)] });
    expect(run.report.ok).toBe(true);
    expect(verifyExitCode(run.report)).toBe(0);
  });

  it("checks every required tool before running anything (exit code 3)", async () => {
    const lint = vi.fn(async () => pass);
    const steps = [
      step("static.lint", lint, { requires: () => [{ name: "pdm", purpose: "to lint", install: "https://pdm" }] }),
      step("runtime.up", pass, { requires: () => [{ name: "docker", purpose: "to start", install: "https://docker", skipWith: "--fast" as const }] }),
    ];
    const failure = await runVerify({
      ...base,
      project: project(),
      signals: { on: vi.fn(), off: vi.fn(), exit: vi.fn() },
      steps,
      findExecutable: () => undefined,
    }).catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(VerifyToolsMissingError);
    expect((failure as VerifyToolsMissingError).missing.map((tool) => tool.name)).toEqual(["pdm", "docker"]);
    expect((failure as Error).message).toContain("required tools are missing");
    expect((failure as Error).message).toContain("docker, needed to start: https://docker; or pass --fast to skip those checks");
    expect(exitCodeFor(failure)).toBe(EXIT_CODES.environment);
    expect(lint).not.toHaveBeenCalled();

    // --fast drops the runtime steps, and with them the need for docker.
    const fast = await runVerify({
      ...base,
      project: project(),
      signals: { on: vi.fn(), off: vi.fn(), exit: vi.fn() },
      fast: true,
      steps,
      findExecutable: (name) => (name === "pdm" ? "/usr/bin/pdm" : undefined),
    });
    expect(fast.report.ok).toBe(true);
  });

  it("checks npx convex as npx plus the project's own convex package", async () => {
    const steps = [step("static.platform", pass, { requires: () => [{ name: "npx convex", purpose: "to check", install: "npm install" }] })];
    const root = fakeProject();
    await expect(runVerify({ ...base, project: loadVerifyProject(root), signals: { on: vi.fn(), off: vi.fn(), exit: vi.fn() }, steps }))
      .rejects.toBeInstanceOf(VerifyToolsMissingError);
    const installed = fakeProject({ files: { "node_modules/.bin/convex": "" } });
    await expect(runVerify({ ...base, project: loadVerifyProject(installed), signals: { on: vi.fn(), off: vi.fn(), exit: vi.fn() }, steps }))
      .resolves.toMatchObject({ report: { ok: true } });
  });

  it("turns a step that throws into a failing finding and keeps going; teardown always runs", async () => {
    const down = vi.fn(async () => pass);
    const run = await runVerify({
      ...base,
      project: project(),
      signals: { on: vi.fn(), off: vi.fn(), exit: vi.fn() },
      steps: [
        step("runtime.up", async () => {
          throw new Error("boom");
        }),
        step("runtime.health", pass, { needs: ["runtime.up"] }),
        step("runtime.down", down, { always: true, needs: ["runtime.up"] }),
      ],
    });
    expect(run.report.steps[0]).toMatchObject({ id: "runtime.up", ok: false, findings: [{ rule: "verify/step-crashed" }] });
    expect(run.skipped.map((item) => item.id)).toEqual(["runtime.health"]);
    expect(down).toHaveBeenCalledOnce();
  });

  it("on Ctrl-C runs the registered cleanups and exits 130", async () => {
    const signals = new EventEmitter();
    const exit = vi.fn();
    const cleanup = vi.fn();
    const target = { on: signals.on.bind(signals), off: signals.off.bind(signals), exit };
    await runVerify({
      ...base,
      project: project(),
      signals: target,
      steps: [step("runtime.up", pass, {
        run: async (context) => {
          // The step starts something that needs cleaning up, then the person presses Ctrl-C.
          context.onInterrupt(cleanup);
          signals.emit("SIGINT");
          return pass;
        },
      })],
    });
    expect(cleanup).toHaveBeenCalledOnce();
    expect(exit).toHaveBeenCalledWith(EXIT_CODES.interrupted);
    expect(signals.listenerCount("SIGINT")).toBe(0);
  });
});
