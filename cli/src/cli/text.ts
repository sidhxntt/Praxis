import path from "node:path";

/**
 * Small text helpers for terminal output. They return plain strings with no
 * ANSI codes, so the same text works at a terminal, in a pipe and in tests.
 */

/** "0.4s", "18.2s", "1m 05s". */
export function formatDuration(milliseconds: number): string {
  const ms = Math.max(0, Math.round(milliseconds));
  if (ms < 60_000) return `${(ms / 1000).toFixed(1)}s`;
  const minutes = Math.floor(ms / 60_000);
  const seconds = Math.floor((ms % 60_000) / 1000);
  return `${minutes}m ${String(seconds).padStart(2, "0")}s`;
}

/** Cuts `text` to `width` characters, ending with "…" when cut. */
export function truncate(text: string, width: number): string {
  if (width <= 0) return "";
  const characters = Array.from(text);
  if (characters.length <= width) return text;
  if (width === 1) return "…";
  return `${characters.slice(0, width - 1).join("")}…`;
}

/**
 * A path as a person types it from `cwd`: "my-app" for a child folder,
 * "../other" for a sibling, and the absolute path when that is shorter.
 */
export function displayPath(target: string, cwd: string = process.cwd()): string {
  const relative = path.relative(cwd, target);
  if (relative === "") return ".";
  return relative.length <= target.length ? relative : target;
}

/** Quotes a shell argument only when it needs it. */
export function shellArgument(value: string): string {
  return /^[\w./:@%+=,-]+$/.test(value) ? value : `'${value.replace(/'/g, `'\\''`)}'`;
}

/** Wraps words to `width` columns; a word longer than the width gets its own line. */
export function wrapWords(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && line.length + word.length + 1 > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}

/**
 * Two aligned columns: each label padded to the longest one, plus a gap.
 * With a width, long values wrap under their own column.
 */
export function columns(rows: ReadonlyArray<readonly [string, string]>, gap = 2, width?: number): string[] {
  const labelWidth = Math.max(0, ...rows.map(([label]) => label.length)) + gap;
  return rows.flatMap(([label, value]) => {
    if (!value) return [label];
    const wrapped = width && width - labelWidth >= 20 ? wrapWords(value, width - labelWidth) : [value];
    return wrapped.map((line, index) => `${(index === 0 ? label : "").padEnd(labelWidth)}${line}`);
  });
}
