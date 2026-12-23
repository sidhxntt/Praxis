import pc from "picocolors";

/**
 * The CLI's look in one place: when decoration is allowed, how many colours
 * the terminal has, the colour token for each kind of result and the symbols
 * beside them. Every human printer (the banner, the builder, the finish card,
 * status, doctor, verify) takes its colours from here.
 *
 * Decoration is for a person at a terminal only. A pipe, CI, NO_COLOR,
 * TERM=dumb, --json and the MCP server get plain text: no ANSI codes, no
 * animation, no banner. Meaning never rests on colour alone: every coloured
 * mark is also a symbol or a word.
 */

type Env = NodeJS.ProcessEnv | Record<string, string | undefined>;

export interface OutputStream {
  isTTY?: boolean;
  columns?: number;
}

function enabled(value: string | undefined): boolean {
  if (value === undefined || value === "") return false;
  const lower = value.toLowerCase();
  return lower !== "false" && lower !== "0";
}

/** Colour, the banner and animation are allowed: a terminal that has not asked for plain output. */
export function decorationsAllowed(stream: OutputStream = process.stdout, env: Env = process.env): boolean {
  if (!stream.isTTY) return false;
  if (enabled(env.CI)) return false;
  if (env.NO_COLOR !== undefined && env.NO_COLOR !== "") return false;
  if (env.TERM === "dumb") return false;
  if (env.FORCE_COLOR === "0") return false;
  return true;
}

/** 0: none, 1: 16 colours, 2: 256 colours, 3: truecolor. */
export type ColorLevel = 0 | 1 | 2 | 3;

const TRUECOLOR_TERMINALS = new Set(["iTerm.app", "WezTerm", "vscode", "ghostty", "Hyper"]);

export function colorLevel(stream: OutputStream = process.stdout, env: Env = process.env): ColorLevel {
  if (!decorationsAllowed(stream, env)) return 0;
  const colorterm = env.COLORTERM?.toLowerCase();
  if (colorterm === "truecolor" || colorterm === "24bit") return 3;
  if (env.TERM_PROGRAM && TRUECOLOR_TERMINALS.has(env.TERM_PROGRAM)) return 3;
  if (/-256(colou?r)?$/i.test(env.TERM ?? "")) return 2;
  return 1;
}

/** Box-drawing and check marks; a Linux console or an old Windows console gets ASCII. */
export function unicodeSupported(env: Env = process.env, platform: NodeJS.Platform = process.platform): boolean {
  if (platform !== "win32") return env.TERM !== "linux";
  return Boolean(env.CI || env.WT_SESSION || env.TERM_PROGRAM === "vscode");
}

const unicode = unicodeSupported();
const pick = (fancy: string, plain: string) => (unicode ? fancy : plain);

/** The symbol for each kind of result; the same in status, doctor, verify and the finish card. */
export const MARKS = {
  ok: pick("✓", "ok"),
  fail: pick("✗", "x"),
  warn: "!",
  note: pick("·", "-"),
  skip: "-",
  arrow: pick("→", "->"),
  pending: pick("○", "o"),
} as const;

/** The brand gradient, left to right: indigo, violet, pink. */
export const BRAND_GRADIENT: ReadonlyArray<readonly [number, number, number]> = [
  [99, 102, 241],
  [168, 85, 247],
  [236, 72, 153],
];

export interface Theme {
  /** Passed, done, up to date. */
  ok(text: string): string;
  /** Failed, an error. */
  fail(text: string): string;
  /** A warning, something to look at. */
  warn(text: string): string;
  /** A note that does not fail anything. */
  note(text: string): string;
  /** The brand colour: the active step, the project name. */
  accent(text: string): string;
  /** Secondary text: reasons, paths, durations. */
  dim(text: string): string;
  /** Section headings. */
  heading(text: string): string;
  /** A command to copy. */
  command(text: string): string;
  bold(text: string): string;
}

/** The colour tokens; with `color` false each is the identity, so the text is plain. */
export function createTheme(color: boolean): Theme {
  const colors = pc.createColors(color);
  return {
    ok: colors.green,
    fail: colors.red,
    warn: colors.yellow,
    note: colors.yellow,
    accent: colors.magenta,
    dim: colors.dim,
    heading: colors.bold,
    command: colors.cyan,
    bold: colors.bold,
  };
}

function mix(from: readonly number[], to: readonly number[], t: number): [number, number, number] {
  return [0, 1, 2].map((index) => Math.round(from[index] + (to[index] - from[index]) * t)) as [number, number, number];
}

/** The gradient's colour at t (0 to 1). */
export function gradientAt(t: number, stops = BRAND_GRADIENT): [number, number, number] {
  if (stops.length === 1) return [...stops[0]] as [number, number, number];
  const clamped = Math.min(1, Math.max(0, t));
  const scaled = clamped * (stops.length - 1);
  const index = Math.min(stops.length - 2, Math.floor(scaled));
  return mix(stops[index], stops[index + 1], scaled - index);
}

function to256([r, g, b]: readonly number[]): number {
  const level = (value: number) => Math.round((value / 255) * 5);
  return 16 + 36 * level(r) + 6 * level(g) + level(b);
}

/** The nearest of blue, magenta and red for a 16-colour terminal. */
function to16([r, , b]: readonly number[]): number {
  if (b > r + 40) return 34;
  if (r > b + 40) return 31;
  return 35;
}

function foreground(rgb: readonly number[], level: ColorLevel): string {
  if (level === 3) return `\u001b[38;2;${rgb[0]};${rgb[1]};${rgb[2]}m`;
  if (level === 2) return `\u001b[38;5;${to256(rgb)}m`;
  return `\u001b[${to16(rgb)}m`;
}

/**
 * Colours each line left to right along the gradient. The column decides the
 * colour, so stacked lines (a wordmark) share one diagonal-free sweep.
 * Level 0 returns the lines unchanged.
 */
export function gradientLines(lines: readonly string[], level: ColorLevel, stops = BRAND_GRADIENT): string[] {
  if (level === 0) return [...lines];
  const width = Math.max(1, ...lines.map((line) => [...line].length));
  return lines.map((line) => {
    let out = "";
    let last = "";
    [...line].forEach((char, column) => {
      if (char === " ") {
        out += char;
        return;
      }
      const code = foreground(gradientAt(width === 1 ? 0 : column / (width - 1), stops), level);
      if (code !== last) out += code;
      last = code;
      out += char;
    });
    return last ? `${out}\u001b[39m` : out;
  });
}
