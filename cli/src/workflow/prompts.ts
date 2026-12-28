import { ConfirmPrompt, isCancel, Prompt, TextPrompt } from "@clack/core";
import type { Readable, Writable } from "node:stream";
import pc from "picocolors";
import { wrapWords } from "../cli/text";

/*
 * The builder's prompts (spec 11.2). They are drawn in the @clack/prompts
 * style, on @clack/core, because the builder needs what @clack/prompts 0.11
 * does not have: options shown disabled with the reason, the recommended
 * option marked, a one-line hint under each option, grouped checklists with
 * locked entries, and streams that tests can replace. The frame renderers are
 * pure functions of the prompt state, so every screen can be snapshotted.
 */

/** One option of a question. */
export interface Choice {
  value: string;
  label: string;
  /** One line on what the option is or does. */
  hint?: string;
  /** Why the option cannot be chosen with the current answers. */
  disabled?: string;
  /** The option the builder recommends; Enter keeps it. */
  recommended?: boolean;
  /** Shows "(recommended)" after the label. Only the landing-page template does. */
  tagged?: boolean;
  /** Checklists: always selected; shown ticked and cannot be unticked. */
  locked?: boolean;
  /** Checklists: the heading the option is listed under. */
  group?: string;
}

export type Screen =
  | {
      kind: "text";
      message: string;
      initial?: string;
      placeholder?: string;
      validate: (value: string) => string | undefined;
    }
  | {
      kind: "select";
      message: string;
      choices: Choice[];
      initial?: string;
      /** Hints after the label instead of under it, for long menus. */
      inline?: boolean;
    }
  | { kind: "checklist"; message: string; choices: Choice[]; initial: string[] }
  | { kind: "confirm"; message: string; initial: boolean };

export interface PromptStreams {
  input?: Readable;
  output?: Writable;
  /** Columns to wrap hints at; the output's width by default. */
  width?: number;
}

type FrameState = "initial" | "active" | "cancel" | "submit" | "error";

function unicodeSupported(): boolean {
  if (process.platform !== "win32") return process.env.TERM !== "linux";
  return Boolean(process.env.CI || process.env.WT_SESSION || process.env.TERM_PROGRAM === "vscode");
}

const unicode = unicodeSupported();
const pick = (fancy: string, plain: string) => (unicode ? fancy : plain);

export const SYMBOLS = {
  active: pick("◆", "*"),
  cancel: pick("■", "x"),
  warn: pick("▲", "!"),
  submit: pick("◇", "o"),
  bar: pick("│", "|"),
  barEnd: pick("└", "—"),
  radioOn: pick("●", ">"),
  radioOff: pick("○", " "),
  boxOn: pick("◼", "[+]"),
  boxOff: pick("◻", "[ ]"),
  unavailable: pick("–", "-"),
} as const;

function stateSymbol(state: FrameState): string {
  switch (state) {
    case "cancel":
      return pc.red(SYMBOLS.cancel);
    case "error":
      return pc.yellow(SYMBOLS.warn);
    case "submit":
      return pc.green(SYMBOLS.submit);
    default:
      return pc.cyan(SYMBOLS.active);
  }
}

function header(state: FrameState, message: string): string {
  return `${pc.gray(SYMBOLS.bar)}\n${stateSymbol(state)}  ${message}\n`;
}

const RECOMMENDED = "recommended";

function labelText(choice: Choice): string {
  return choice.tagged ? `${choice.label} ${pc.dim(`(${RECOMMENDED})`)}` : choice.label;
}

/** Lines of `text` wrapped to the room left after `indent` characters of gutter. */
function wrapped(text: string, width: number, indent: number): string[] {
  return wrapWords(text, Math.max(20, width - indent));
}

/**
 * An inline hint cut to the room left on its row, so a long one (every
 * capability a plan lists) never wraps: a wrapped row breaks the redraw, and
 * the cursor then lands on the wrong option.
 */
function inlineHint(choice: Choice, width: number): string {
  const hint = choice.hint ?? "";
  // "│  " + symbol + " " + label (+ " (recommended)") + "  " before the hint.
  const used = 3 + 2 + choice.label.length + (choice.tagged ? RECOMMENDED.length + 3 : 0) + 2;
  const room = Math.max(10, width - used - 1);
  return hint.length <= room ? hint : `${hint.slice(0, room - 1).trimEnd()}…`;
}

/* ---------------------------------------------------------------------------
 * Frame renderers: pure functions of the prompt state
 * ------------------------------------------------------------------------- */

export interface SelectFrame {
  message: string;
  choices: readonly Choice[];
  cursor: number;
  state: FrameState;
  width: number;
  inline?: boolean;
}

export function renderSelect(frame: SelectFrame): string {
  const { choices, cursor, state, width } = frame;
  const top = header(state, frame.message);
  const chosen = choices[cursor];
  if (state === "submit") return `${top}${pc.gray(SYMBOLS.bar)}  ${pc.dim(chosen?.label ?? "")}`;
  if (state === "cancel") {
    return `${top}${pc.gray(SYMBOLS.bar)}  ${pc.strikethrough(pc.dim(chosen?.label ?? ""))}\n${pc.gray(SYMBOLS.bar)}`;
  }
  const bar = pc.cyan(SYMBOLS.bar);
  const lines: string[] = [];
  choices.forEach((choice, index) => {
    const active = index === cursor;
    if (choice.disabled) {
      lines.push(`${pc.dim(SYMBOLS.unavailable)} ${pc.dim(pc.strikethrough(choice.label))}`);
      for (const line of wrapped(choice.disabled, width, 7)) lines.push(`    ${pc.yellow(pc.dim(line))}`);
      return;
    }
    const symbol = active ? pc.green(SYMBOLS.radioOn) : pc.dim(SYMBOLS.radioOff);
    const label = active ? labelText(choice) : pc.dim(labelText(choice));
    if (frame.inline) {
      lines.push(`${symbol} ${label}${choice.hint ? pc.dim(`  ${inlineHint(choice, width)}`) : ""}`);
      return;
    }
    lines.push(`${symbol} ${label}`);
    if (choice.hint) for (const line of wrapped(choice.hint, width, 7)) lines.push(`    ${pc.dim(line)}`);
  });
  return `${top}${lines.map((line) => `${bar}  ${line}`).join("\n")}\n${pc.cyan(SYMBOLS.barEnd)}\n`;
}

export interface ChecklistFrame {
  message: string;
  choices: readonly Choice[];
  selected: readonly string[];
  /** Index of the option under the cursor; -1 when every option is unavailable. */
  cursor: number;
  state: FrameState;
  width: number;
}

const FOOTNOTE_MARKS = ["¹", "²", "³", "⁴", "⁵", "⁶", "⁷", "⁸", "⁹"];

export function renderChecklist(frame: ChecklistFrame): string {
  const { choices, selected, cursor, state, width } = frame;
  const picked = choices.filter((choice) => selected.includes(choice.value));
  if (state === "submit") {
    const text = picked.map((choice) => choice.label).join(", ");
    return `${header(state, frame.message)}${pc.gray(SYMBOLS.bar)}  ${pc.dim(text || "none")}`;
  }
  if (state === "cancel") {
    const text = picked.map((choice) => choice.label).join(", ");
    return `${header(state, frame.message)}${pc.gray(SYMBOLS.bar)}  ${pc.strikethrough(pc.dim(text || "none"))}\n${pc.gray(SYMBOLS.bar)}`;
  }
  const top = header(state, `${frame.message} ${pc.dim("(space to select, enter to confirm)")}`);
  // One footnote per distinct reason, so twenty options waiting for the same
  // release do not repeat the same sentence twenty times.
  const reasons: string[] = [];
  const mark = (reason: string) => {
    if (!reasons.includes(reason)) reasons.push(reason);
    const index = reasons.indexOf(reason);
    return FOOTNOTE_MARKS[index] ?? `(${index + 1})`;
  };
  const bar = pc.cyan(SYMBOLS.bar);
  const lines: string[] = [];
  let group: string | undefined;
  choices.forEach((choice, index) => {
    if (choice.group && choice.group !== group) {
      group = choice.group;
      lines.push(pc.bold(pc.dim(group)));
    }
    const on = selected.includes(choice.value);
    if (choice.disabled) {
      lines.push(`${pc.dim(SYMBOLS.unavailable)} ${pc.dim(pc.strikethrough(choice.label))} ${pc.yellow(mark(choice.disabled))}`);
      return;
    }
    const active = index === cursor;
    const box = choice.locked
      ? pc.dim(SYMBOLS.boxOn)
      : on ? pc.green(SYMBOLS.boxOn) : active ? pc.cyan(SYMBOLS.boxOff) : pc.dim(SYMBOLS.boxOff);
    const always = choice.locked ? ` ${pc.dim("(always)")}` : "";
    const label = active ? labelText(choice) : pc.dim(labelText(choice));
    lines.push(`${box} ${label}${always}`);
    if (active && choice.hint) for (const line of wrapped(choice.hint, width, 7)) lines.push(`    ${pc.dim(line)}`);
  });
  reasons.forEach((reason, index) => {
    const marker = FOOTNOTE_MARKS[index] ?? `(${index + 1})`;
    wrapped(reason, width, 6).forEach((line, lineIndex) => {
      lines.push(`${lineIndex === 0 ? pc.yellow(marker) : " "} ${pc.yellow(pc.dim(line))}`);
    });
  });
  return `${top}${lines.map((line) => `${bar}  ${line}`).join("\n")}\n${pc.cyan(SYMBOLS.barEnd)}\n`;
}

export interface TextFrame {
  message: string;
  value: string;
  valueWithCursor: string;
  placeholder?: string;
  error?: string;
  state: FrameState;
}

export function renderText(frame: TextFrame): string {
  const top = header(frame.state, frame.message);
  const empty = frame.placeholder
    ? pc.inverse(frame.placeholder[0]) + pc.dim(frame.placeholder.slice(1))
    : pc.inverse(pc.hidden("_"));
  const shown = frame.value ? frame.valueWithCursor : empty;
  switch (frame.state) {
    case "error":
      return `${top.trimEnd()}\n${pc.yellow(SYMBOLS.bar)}  ${shown}\n${pc.yellow(SYMBOLS.barEnd)}  ${pc.yellow(frame.error ?? "")}\n`;
    case "submit":
      return `${top}${pc.gray(SYMBOLS.bar)}  ${pc.dim(frame.value || frame.placeholder || "")}`;
    case "cancel":
      return `${top}${pc.gray(SYMBOLS.bar)}  ${pc.strikethrough(pc.dim(frame.value))}${frame.value.trim() ? `\n${pc.gray(SYMBOLS.bar)}` : ""}`;
    default:
      return `${top}${pc.cyan(SYMBOLS.bar)}  ${shown}\n${pc.cyan(SYMBOLS.barEnd)}\n`;
  }
}

export interface ConfirmFrame {
  message: string;
  value: boolean;
  state: FrameState;
}

export function renderConfirm(frame: ConfirmFrame): string {
  const top = header(frame.state, frame.message);
  const answer = frame.value ? "Yes" : "No";
  if (frame.state === "submit") return `${top}${pc.gray(SYMBOLS.bar)}  ${pc.dim(answer)}`;
  if (frame.state === "cancel") return `${top}${pc.gray(SYMBOLS.bar)}  ${pc.strikethrough(pc.dim(answer))}\n${pc.gray(SYMBOLS.bar)}`;
  const yes = frame.value ? `${pc.green(SYMBOLS.radioOn)} Yes` : `${pc.dim(SYMBOLS.radioOff)} ${pc.dim("Yes")}`;
  const no = frame.value ? `${pc.dim(SYMBOLS.radioOff)} ${pc.dim("No")}` : `${pc.green(SYMBOLS.radioOn)} No`;
  return `${top}${pc.cyan(SYMBOLS.bar)}  ${yes} ${pc.dim("/")} ${no}\n${pc.cyan(SYMBOLS.barEnd)}\n`;
}

/** A step that needs no answer, drawn as an answered one: "Database: PostgreSQL". */
export function renderFixed(title: string, value: string): string {
  return `${pc.gray(SYMBOLS.bar)}\n${pc.green(SYMBOLS.submit)}  ${title}\n${pc.gray(SYMBOLS.bar)}  ${pc.dim(value)}\n`;
}

/** A warning inside the frame, such as why a question is asked again. */
export function renderWarning(message: string, width: number): string {
  const lines = wrapped(message, width, 3);
  return `${pc.gray(SYMBOLS.bar)}\n${lines.map((line, index) => `${index === 0 ? pc.yellow(SYMBOLS.warn) : pc.gray(SYMBOLS.bar)}  ${line}`).join("\n")}\n`;
}

/** A titled block of plain lines inside the frame: the plan. */
export function renderSection(title: string, body: readonly string[]): string {
  const bar = pc.gray(SYMBOLS.bar);
  return `${bar}\n${pc.green(SYMBOLS.submit)}  ${title}\n${body.map((line) => (line ? `${bar}  ${line}` : bar)).join("\n")}\n`;
}

/* ---------------------------------------------------------------------------
 * Prompts
 * ------------------------------------------------------------------------- */

function firstEnabled(choices: readonly Choice[], from: number, step: 1 | -1): number {
  const count = choices.length;
  for (let offset = 0; offset < count; offset += 1) {
    const index = (((from + offset * step) % count) + count) % count;
    if (!choices[index].disabled && !choices[index].locked) return index;
  }
  return -1;
}

function outputWidth(streams: PromptStreams): number {
  if (streams.width) return streams.width;
  const columns = (streams.output as { columns?: number } | undefined)?.columns ?? process.stdout.columns;
  return Math.min(columns || 80, 100);
}

class SelectPromptWithReasons extends Prompt {
  cursor: number;

  constructor(screen: Extract<Screen, { kind: "select" }>, streams: PromptStreams) {
    const choices = screen.choices;
    const width = outputWidth(streams);
    super(
      {
        input: streams.input,
        output: streams.output,
        render(this: SelectPromptWithReasons) {
          return renderSelect({
            message: screen.message,
            choices,
            cursor: this.cursor,
            state: this.state,
            width,
            inline: screen.inline,
          });
        },
      } as never,
      false,
    );
    const initial = choices.findIndex((choice) => choice.value === screen.initial && !choice.disabled);
    this.cursor = initial >= 0 ? initial : firstEnabled(choices, 0, 1);
    if (this.cursor < 0) throw new Error(`"${screen.message}" has no option that can be chosen`);
    this.value = choices[this.cursor].value;
    this.on("cursor", (key) => {
      if (key === "up" || key === "left") this.cursor = firstEnabled(choices, this.cursor - 1, -1);
      if (key === "down" || key === "right") this.cursor = firstEnabled(choices, this.cursor + 1, 1);
      this.value = choices[this.cursor].value;
    });
  }
}

class ChecklistPrompt extends Prompt {
  cursor: number;

  constructor(screen: Extract<Screen, { kind: "checklist" }>, streams: PromptStreams) {
    const choices = screen.choices;
    const width = outputWidth(streams);
    super(
      {
        input: streams.input,
        output: streams.output,
        render(this: ChecklistPrompt) {
          return renderChecklist({
            message: screen.message,
            choices,
            selected: this.value as string[],
            cursor: this.cursor,
            state: this.state,
            width,
          });
        },
      } as never,
      false,
    );
    const locked = choices.filter((choice) => choice.locked).map((choice) => choice.value);
    const allowed = (value: string) => choices.some((choice) => choice.value === value && !choice.disabled);
    this.value = orderBy(choices, [...new Set([...locked, ...screen.initial.filter(allowed)])]);
    this.cursor = firstEnabled(choices, 0, 1);
    this.on("cursor", (key) => {
      if (this.cursor < 0) return;
      if (key === "up" || key === "left") this.cursor = firstEnabled(choices, this.cursor - 1, -1);
      if (key === "down" || key === "right") this.cursor = firstEnabled(choices, this.cursor + 1, 1);
      if (key === "space") {
        const value = choices[this.cursor].value;
        const current = this.value as string[];
        this.value = orderBy(choices, current.includes(value) ? current.filter((item) => item !== value) : [...current, value]);
      }
    });
  }
}

function orderBy(choices: readonly Choice[], values: readonly string[]): string[] {
  return choices.map((choice) => choice.value).filter((value) => values.includes(value));
}

class TextPromptWithFrame extends TextPrompt {
  constructor(screen: Extract<Screen, { kind: "text" }>, streams: PromptStreams) {
    super({
      input: streams.input,
      output: streams.output,
      placeholder: screen.placeholder,
      initialValue: screen.initial,
      // @clack/core passes undefined for an empty answer.
      validate: (value: string | undefined) => screen.validate((value ?? "").trim()),
      render(this: TextPromptWithFrame) {
        return renderText({
          message: screen.message,
          value: (this.value as string | undefined) ?? "",
          // @clack/core 0.5's valueWithCursor reads value.length and throws while the value is
          // still undefined (seen once at a real terminal: Enter on the empty name, then a key).
          // renderText only shows it for a non-empty answer, so it is read only then.
          valueWithCursor: this.value ? this.valueWithCursor : "",
          placeholder: screen.placeholder,
          error: this.error,
          state: this.state,
        });
      },
    } as never);
  }
}

class ConfirmPromptWithFrame extends ConfirmPrompt {
  constructor(screen: Extract<Screen, { kind: "confirm" }>, streams: PromptStreams) {
    super({
      input: streams.input,
      output: streams.output,
      active: "Yes",
      inactive: "No",
      initialValue: screen.initial,
      render(this: ConfirmPromptWithFrame) {
        return renderConfirm({ message: screen.message, value: Boolean(this.value), state: this.state });
      },
    } as never);
  }
}

/** Thrown when the person cancels a question (Ctrl-C or Escape). */
export class PromptCancelledError extends Error {
  constructor() {
    super("Operation cancelled");
    this.name = "PromptCancelledError";
  }
}

/** Asks one question; resolves with the answer, or throws PromptCancelledError. */
export async function ask(screen: Screen, streams: PromptStreams = {}): Promise<string | string[] | boolean> {
  let prompt: Prompt;
  switch (screen.kind) {
    case "select":
      prompt = new SelectPromptWithReasons(screen, streams);
      break;
    case "checklist":
      prompt = new ChecklistPrompt(screen, streams);
      break;
    case "text":
      prompt = new TextPromptWithFrame(screen, streams);
      break;
    case "confirm":
      prompt = new ConfirmPromptWithFrame(screen, streams);
      break;
  }
  const result = await prompt.prompt();
  if (isCancel(result)) throw new PromptCancelledError();
  if (screen.kind === "text") return String(result ?? "").trim();
  return result as unknown as string | string[] | boolean;
}

/** The frame a question leaves once answered, for transcripts and tests. */
export function submittedFrame(screen: Screen, answer: unknown, width = 80): string {
  switch (screen.kind) {
    case "select":
      return renderSelect({
        message: screen.message,
        choices: screen.choices,
        cursor: screen.choices.findIndex((choice) => choice.value === answer),
        state: "submit",
        width,
      });
    case "checklist":
      return renderChecklist({
        message: screen.message,
        choices: screen.choices,
        selected: Array.isArray(answer) ? (answer as string[]) : [],
        cursor: -1,
        state: "submit",
        width,
      });
    case "text":
      return renderText({ message: screen.message, value: String(answer ?? ""), valueWithCursor: "", placeholder: screen.placeholder, state: "submit" });
    case "confirm":
      return renderConfirm({ message: screen.message, value: Boolean(answer), state: "submit" });
  }
}

/** The frame a question shows before any key is pressed, for previews and tests. */
export function initialFrame(screen: Screen, width = 80): string {
  switch (screen.kind) {
    case "select": {
      const index = screen.choices.findIndex((choice) => choice.value === screen.initial && !choice.disabled);
      return renderSelect({
        message: screen.message,
        choices: screen.choices,
        cursor: index >= 0 ? index : firstEnabled(screen.choices, 0, 1),
        state: "active",
        width,
        inline: screen.inline,
      });
    }
    case "checklist": {
      const allowed = (value: string) => screen.choices.some((choice) => choice.value === value && !choice.disabled);
      const locked = screen.choices.filter((choice) => choice.locked).map((choice) => choice.value);
      return renderChecklist({
        message: screen.message,
        choices: screen.choices,
        selected: orderBy(screen.choices, [...locked, ...screen.initial.filter(allowed)]),
        cursor: firstEnabled(screen.choices, 0, 1),
        state: "active",
        width,
      });
    }
    case "text":
      return renderText({
        message: screen.message,
        value: screen.initial ?? "",
        valueWithCursor: `${screen.initial ?? ""}${pc.inverse(pc.hidden("_"))}`,
        placeholder: screen.placeholder,
        state: "active",
      });
    case "confirm":
      return renderConfirm({ message: screen.message, value: screen.initial, state: "active" });
  }
}
