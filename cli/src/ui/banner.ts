import pc from "picocolors";
import { colorLevel, ColorLevel, decorationsAllowed, gradientLines, OutputStream, unicodeSupported } from "./theme";

/**
 * The opening banner: the PRAXIS wordmark in the brand gradient, the version,
 * the tagline and one tip. It is shown only to a person at a terminal (see
 * decorationsAllowed); everyone else gets the one plain line, or nothing.
 *
 * The wordmark was generated once at development time with
 * `figlet -f "ANSI Shadow" PRAXIS` (figlet 1.8.0) and is committed here, so
 * nothing renders ASCII art or gradients at run time.
 */
export const WORDMARK: readonly string[] = [
  "██████╗ ██████╗  █████╗ ██╗  ██╗██╗███████╗",
  "██╔══██╗██╔══██╗██╔══██╗╚██╗██╔╝██║██╔════╝",
  "██████╔╝██████╔╝███████║ ╚███╔╝ ██║███████╗",
  "██╔═══╝ ██╔══██╗██╔══██║ ██╔██╗ ██║╚════██║",
  "██║     ██║  ██║██║  ██║██╔╝ ██╗██║███████║",
  "╚═╝     ╚═╝  ╚═╝╚═╝  ╚═╝╚═╝  ╚═╝╚═╝╚══════╝",
];

export const TAGLINE = "the architecture foundation for agentic development";

/** The wordmark needs this many columns (two of margin); narrower terminals get one line. */
const WORDMARK_COLUMNS = 46;

export interface BannerOptions {
  version: string;
  /** One line of advice under the tagline. */
  tip?: string;
  level: ColorLevel;
  columns: number;
  unicode?: boolean;
}

/** The banner's lines, coloured for `level`. */
export function bannerLines(options: BannerOptions): string[] {
  const colors = pc.createColors(options.level > 0);
  const unicode = options.unicode ?? true;
  const lines: string[] = [""];
  if (unicode && options.columns >= WORDMARK_COLUMNS) {
    lines.push(...gradientLines(WORDMARK, options.level).map((line) => `  ${line}`));
    lines.push("", `  ${colors.bold(`Praxis ${options.version}`)}  ${colors.dim(TAGLINE)}`);
  } else {
    lines.push(`  ${gradientLines(["PRAXIS"], options.level)[0]} ${colors.bold(options.version)}`, `  ${colors.dim(TAGLINE)}`);
  }
  if (options.tip) lines.push(`  ${colors.dim("Tip:")} ${options.tip}`);
  lines.push("");
  return lines;
}

/**
 * The banner for this terminal, or undefined where it must not appear (not a
 * terminal, CI, NO_COLOR, TERM=dumb). Callers skip it for --json and MCP.
 */
export function terminalBanner(
  version: string,
  tip?: string,
  stream: OutputStream = process.stdout,
  env: NodeJS.ProcessEnv | Record<string, string | undefined> = process.env,
): string[] | undefined {
  if (!decorationsAllowed(stream, env)) return undefined;
  return bannerLines({ version, tip, level: colorLevel(stream, env), columns: stream.columns || 80, unicode: unicodeSupported(env) });
}

/** The reveal: one line every 35 ms, about 210 ms for the wordmark. */
export const REVEAL_STEP_MS = 35;

export interface RevealStreams {
  output: NodeJS.WriteStream;
  input?: NodeJS.ReadStream;
}

/**
 * Prints the banner, revealing it line by line. Any key skips the rest at once
 * and is handed back to stdin, so the first prompt still receives it; Ctrl-C
 * interrupts as usual. The terminal is only in raw mode for the reveal.
 */
export async function revealBanner(
  lines: readonly string[],
  { output, input = process.stdin }: RevealStreams,
  stepMs = REVEAL_STEP_MS,
): Promise<void> {
  const canListen = Boolean(input.isTTY && typeof input.setRawMode === "function");
  if (!canListen || stepMs <= 0) {
    output.write(`${lines.join("\n")}\n`);
    return;
  }
  const wasRaw = input.isRaw;
  let skipped = false;
  let interrupted = false;
  let wake: () => void = () => undefined;
  const onData = (chunk: Buffer | string) => {
    skipped = true;
    wake();
    // Stop listening first: unshift on a flowing stream emits the chunk again.
    input.off("data", onData);
    input.pause();
    if (chunk.toString().includes("\u0003")) interrupted = true;
    else input.unshift(chunk as Buffer);
  };
  input.setRawMode(true);
  input.on("data", onData);
  input.resume();
  try {
    for (const line of lines) {
      output.write(`${line}\n`);
      if (skipped) continue;
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, stepMs);
        wake = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    }
  } finally {
    input.off("data", onData);
    input.pause();
    input.setRawMode(Boolean(wasRaw));
  }
  if (interrupted) process.kill(process.pid, "SIGINT");
}
