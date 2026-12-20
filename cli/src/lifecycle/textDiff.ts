type Edit = { kind: "equal" | "delete" | "insert"; line: string };

/** Myers' O(ND) line diff. */
export function diffLines(before: string[], after: string[]): Edit[] {
  const n = before.length;
  const m = after.length;
  const max = n + m;
  const offset = max + 1;
  let v = new Int32Array(2 * max + 3);
  const trace: Int32Array[] = [];
  let done = false;
  for (let d = 0; d <= max && !done; d += 1) {
    trace.push(v.slice());
    const next = v.slice();
    for (let k = -d; k <= d; k += 2) {
      let x = k === -d || (k !== d && v[offset + k - 1] < v[offset + k + 1])
        ? v[offset + k + 1]
        : v[offset + k - 1] + 1;
      let y = x - k;
      while (x < n && y < m && before[x] === after[y]) {
        x += 1;
        y += 1;
      }
      next[offset + k] = x;
      if (x >= n && y >= m) {
        done = true;
        break;
      }
    }
    v = next;
  }
  trace.push(v.slice());

  const edits: Edit[] = [];
  let x = n;
  let y = m;
  for (let d = trace.length - 2; d >= 0 && (x > 0 || y > 0); d -= 1) {
    const previous = trace[d];
    const k = x - y;
    const previousK = k === -d || (k !== d && previous[offset + k - 1] < previous[offset + k + 1])
      ? k + 1
      : k - 1;
    const previousX = previous[offset + previousK];
    const previousY = previousX - previousK;
    while (x > previousX && y > previousY) {
      edits.push({ kind: "equal", line: before[x - 1] });
      x -= 1;
      y -= 1;
    }
    if (d > 0) {
      if (x === previousX) edits.push({ kind: "insert", line: after[y - 1] });
      else edits.push({ kind: "delete", line: before[x - 1] });
      x = previousX;
      y = previousY;
    }
  }
  while (x > 0 && y > 0) {
    edits.push({ kind: "equal", line: before[x - 1] });
    x -= 1;
    y -= 1;
  }
  return edits.reverse();
}

/**
 * Splits text into lines. A last line without a newline carries the marker a
 * unified diff prints after it, so "x" and "x\n" compare as different lines
 * and the marker comes out right after the line it belongs to.
 */
function splitLines(text: string): string[] {
  if (text === "") return [];
  const lines = text.split("\n");
  if (text.endsWith("\n")) lines.pop();
  else lines[lines.length - 1] += "\n\\ No newline at end of file";
  return lines;
}

/** A unified diff with `context` lines around each change, as `diff -u` prints. */
export function unifiedDiff(
  before: string,
  after: string,
  labels: { before: string; after: string },
  context = 3,
): string {
  if (before === after) return "";
  const a = splitLines(before);
  const b = splitLines(after);
  const edits = diffLines(a, b);
  const output = [`--- ${labels.before}`, `+++ ${labels.after}`];

  let oldLine = 1;
  let newLine = 1;
  const positions = edits.map((edit) => {
    const position = { oldLine, newLine };
    if (edit.kind !== "insert") oldLine += 1;
    if (edit.kind !== "delete") newLine += 1;
    return position;
  });
  const changed = edits.flatMap((edit, index) => (edit.kind === "equal" ? [] : [index]));
  // Group changes separated by at most 2 * context unchanged lines.
  const groups: Array<[number, number]> = [];
  for (const index of changed) {
    const last = groups[groups.length - 1];
    if (last && index - last[1] - 1 <= 2 * context) last[1] = index;
    else groups.push([index, index]);
  }
  for (const [firstChange, lastChange] of groups) {
    const start = Math.max(0, firstChange - context);
    const end = Math.min(edits.length, lastChange + 1 + context);
    const hunk = edits.slice(start, end);
    const first = positions[start];
    const oldCount = hunk.filter((edit) => edit.kind !== "insert").length;
    const newCount = hunk.filter((edit) => edit.kind !== "delete").length;
    output.push(
      `@@ -${oldCount === 0 ? first.oldLine - 1 : first.oldLine},${oldCount} +${newCount === 0 ? first.newLine - 1 : first.newLine},${newCount} @@`,
    );
    for (const edit of hunk) {
      const prefix = edit.kind === "equal" ? " " : edit.kind === "delete" ? "-" : "+";
      output.push(`${prefix}${edit.line}`);
    }
  }
  return `${output.join("\n")}\n`;
}
