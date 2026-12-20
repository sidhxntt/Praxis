import { describe, expect, it } from "vitest";
import { unifiedDiff } from "../../src/lifecycle/textDiff";

/** Applies a unified diff produced by unifiedDiff, checking every context and removed line. */
function applyUnified(before: string, diff: string): string {
  const source = before === "" ? [] : before.endsWith("\n") ? before.slice(0, -1).split("\n") : before.split("\n");
  let missingNewline = !before.endsWith("\n") && before !== "";
  const lines = diff.split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  const output: string[] = [];
  let cursor = 0;
  let index = 2;
  while (index < lines.length) {
    const header = /^@@ -(\d+),(\d+) \+(\d+),(\d+) @@$/.exec(lines[index]);
    if (!header) throw new Error(`bad hunk header ${lines[index]}`);
    const oldStart = Number(header[2]) === 0 ? Number(header[1]) : Number(header[1]) - 1;
    while (cursor < oldStart) output.push(source[cursor++]);
    index += 1;
    while (index < lines.length && !lines[index].startsWith("@@")) {
      const line = lines[index];
      const next = lines[index + 1];
      const noNewline = next === "\\ No newline at end of file";
      if (line.startsWith(" ") || line.startsWith("-")) {
        expect(source[cursor]).toBe(line.slice(1));
        cursor += 1;
        if (line.startsWith(" ")) output.push(line.slice(1));
        if (noNewline && line.startsWith(" ")) missingNewline = true;
      } else if (line.startsWith("+")) {
        output.push(line.slice(1));
        missingNewline = noNewline;
      }
      if (line.startsWith("-") && noNewline) missingNewline = false;
      index += noNewline ? 2 : 1;
    }
  }
  while (cursor < source.length) output.push(source[cursor++]);
  if (output.length === 0) return "";
  return output.join("\n") + (missingNewline ? "" : "\n");
}

function seeded(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1103515245 + 12345) % 2147483648;
    return state / 2147483648;
  };
}

describe("unified diff", () => {
  it("prints hunks with context like diff -u", () => {
    const before = "a\nb\nc\nd\ne\nf\ng\nh\ni\nj\n";
    const after = "a\nb\nc\nD\ne\nf\ng\nh\ni\nj\nk\n";
    expect(unifiedDiff(before, after, { before: "x", after: "y" })).toBe(
      "--- x\n+++ y\n@@ -1,10 +1,11 @@\n a\n b\n c\n-d\n+D\n e\n f\n g\n h\n i\n j\n+k\n",
    );
    expect(unifiedDiff("a\n", "a", { before: "x", after: "y" })).toBe(
      "--- x\n+++ y\n@@ -1,1 +1,1 @@\n-a\n+a\n\\ No newline at end of file\n",
    );
    expect(unifiedDiff("same\n", "same\n", { before: "x", after: "y" })).toBe("");
  });

  it("round-trips random edits", () => {
    const random = seeded(7);
    const pick = (n: number) => Math.floor(random() * n);
    for (let run = 0; run < 400; run += 1) {
      const make = () => {
        const text = Array.from({ length: pick(40) }, () => `line ${pick(8)}`).join("\n");
        return text && random() < 0.8 ? `${text}\n` : text;
      };
      const before = make();
      const after = make();
      const diff = unifiedDiff(before, after, { before: "a", after: "b" });
      if (before === after) expect(diff).toBe("");
      else expect(applyUnified(before, diff)).toBe(after);
    }
  });
});
