import { createTheme, decorationsAllowed } from "../ui/theme";
import { formatDuration } from "../cli/text";
import { describeStack, VerifyProject } from "./project";
import type { SkippedStep, VerifyListener, VerifyRun } from "./runner";
import { Finding, Phase, PHASES, StepResult, VerifyReport, VerifyStep } from "./types";

/**
 * Verify's output. People get a calm summary: one line per step, colour only
 * for meaning (passed, failed, note), nothing animated, and it ends with the
 * fix for every finding. Agents get `--json`: exactly `{ ok, steps }`.
 */

export interface HumanOptions {
  /** ANSI colour; off for NO_COLOR, TERM=dumb and anything that is not a terminal. */
  color: boolean;
  /** The praxiflow version running verify. */
  praxisVersion: string;
}

/** Colour only at a terminal that has not asked for none (and not in CI); see ui/theme. */
export function useColor(stream: { isTTY?: boolean } = process.stdout, env: NodeJS.ProcessEnv = process.env): boolean {
  return decorationsAllowed(stream, env);
}

export function formatJson(report: VerifyReport): string {
  return JSON.stringify({ ok: report.ok, steps: report.steps.map(({ id, ok, durationMs, findings }) => ({
    id,
    ok,
    durationMs,
    findings: findings.map(({ file, line, rule, message, fix }) => ({ file, line, rule, message, fix })),
  })) }, null, 2);
}

const PHASE_TITLES: Readonly<Record<Phase, string>> = { static: "Static", tests: "Tests", runtime: "Runtime" };
const TITLE_WIDTH = 30;

const plural = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

function location(finding: Finding): string {
  if (!finding.file) return "";
  return finding.line === null ? finding.file : `${finding.file}:${finding.line}`;
}

/** Indents every line after the first of a multi-line text. */
function indentRest(text: string, indent: string): string {
  return text.split("\n").join(`\n${indent}`);
}

export interface HumanRenderer {
  /** The first line, before any step runs. */
  header(project: VerifyProject): void;
  /** Feeds the runner's events; prints each step as it finishes. */
  listener: VerifyListener;
  /** The summary, the notes and the fixes. */
  summary(run: VerifyRun): void;
}

export function createHumanRenderer(write: (text: string) => void, options: HumanOptions): HumanRenderer {
  const colors = createTheme(options.color);
  const passed = (text: string) => colors.ok(text);
  const failed = (text: string) => colors.fail(text);
  const noted = (text: string) => colors.note(text);

  const stepLine = (mark: string, title: string, detail: string) =>
    `  ${mark} ${title.padEnd(TITLE_WIDTH)}${detail}`;

  return {
    header(project) {
      const written = project.praxisVersion;
      const versions = !written || written === options.praxisVersion
        ? `praxiflow ${options.praxisVersion}`
        : `written by praxiflow ${written}, checked with ${options.praxisVersion}`;
      write(`Verifying ${project.name} (${describeStack(project)}, ${versions})`);
    },
    listener: {
      phaseStarted(phase) {
        write(`\n${colors.heading(PHASE_TITLES[phase])}`);
      },
      phaseSkipped(phase, reason) {
        write(`\n${colors.heading(PHASE_TITLES[phase])}\n  skipped: ${reason === "--fast" ? "--fast" : reason}`);
      },
      stepFinished(step: VerifyStep, result: StepResult) {
        const duration = formatDuration(result.durationMs);
        const count = result.findings.length;
        const detail = count === 0
          ? duration
          : `${duration}  ${result.ok ? noted(plural(count, "note")) : failed(plural(count, "problem"))}`;
        write(stepLine(result.ok ? passed("✓") : failed("✗"), step.title, detail));
      },
      stepSkipped(skipped: SkippedStep) {
        write(stepLine("-", skipped.title, `skipped: ${skipped.reason}`));
      },
    },
    summary(run) {
      const results = run.report.steps;
      const failing = results.filter((result) => !result.ok);
      const notes = results.filter((result) => result.ok).flatMap((result) => result.findings);
      const problems = failing.flatMap((result) => result.findings);
      const title = (id: string) => run.steps.get(id)?.title ?? id;
      const lines: string[] = [""];
      if (failing.length === 0) {
        lines.push(passed(`✓ ${results.length === 1 ? "The step" : `All ${results.length} steps`} passed${notes.length ? `, with ${plural(notes.length, "note")}` : ""}.`));
      } else {
        lines.push(failed(`✗ ${failing.length} of ${plural(results.length, "step")} found problems: ${failing.map((result) => title(result.id)).join(", ")}.`));
      }
      if (run.skipped.length > 0) {
        lines.push(`${plural(run.skipped.length, "step")} did not run because a step they need failed.`);
      }
      if (notes.length > 0) {
        lines.push("", colors.heading("Notes"));
        for (const finding of notes) {
          const where = location(finding);
          lines.push(`  ${noted("·")} ${where ? `${where}  ` : ""}${indentRest(finding.message, "    ")}`);
          lines.push(`    ${indentRest(finding.fix, "    ")}`);
        }
      }
      if (problems.length > 0) {
        lines.push("", colors.heading("How to fix"));
        problems.forEach((finding, index) => {
          const number = `${index + 1}.`;
          const pad = " ".repeat(number.length + 3);
          const where = location(finding);
          lines.push(`  ${number} ${where ? `${where} ` : ""}(${finding.rule})`);
          lines.push(`${pad}${indentRest(finding.message, pad)}`);
          lines.push(`${pad}${colors.bold("Fix:")} ${indentRest(finding.fix, `${pad}     `)}`);
        });
      }
      write(lines.join("\n"));
    },
  };
}

/** The whole human output of a finished run, as the renderer prints it step by step. */
export function formatHuman(run: VerifyRun, options: HumanOptions): string {
  const chunks: string[] = [];
  const renderer = createHumanRenderer((text) => chunks.push(text), options);
  renderer.header(run.project);
  const results = new Map(run.report.steps.map((result) => [result.id, result]));
  for (const phase of PHASES) {
    const skippedPhase = run.skippedPhases.find((item) => item.phase === phase);
    if (skippedPhase) {
      renderer.listener.phaseSkipped?.(phase, skippedPhase.reason);
      continue;
    }
    const steps = [...run.steps.values()].filter((step) => step.phase === phase);
    const ran = steps.filter((step) => results.has(step.id) || run.skipped.some((item) => item.id === step.id));
    if (ran.length === 0) continue;
    renderer.listener.phaseStarted?.(phase);
    for (const step of ran) {
      const result = results.get(step.id);
      if (result) renderer.listener.stepFinished?.(step, result);
      else renderer.listener.stepSkipped?.(run.skipped.find((item) => item.id === step.id)!);
    }
  }
  renderer.summary(run);
  return chunks.join("\n");
}
