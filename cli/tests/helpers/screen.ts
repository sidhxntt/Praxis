/**
 * A minimal terminal: plays raw output (text, carriage returns, cursor moves
 * and erases) onto a grid and returns what a person would see at the end.
 * Spinner frames and prompt re-renders overwrite each other as they do on a
 * real screen, so a snapshot of the result does not depend on timing.
 *
 * Supported: \n, \r, \b, CSI n A/B/C/D (moves), CSI n G (column), CSI K
 * (erase in line), CSI J (erase below), CSI ? 25 h/l and SGR (ignored).
 * Lines are unbounded on the right and the screen grows downwards.
 */
export function renderScreen(raw: string): string {
  const lines: string[][] = [[]];
  let row = 0;
  let column = 0;
  const line = () => {
    while (lines.length <= row) lines.push([]);
    return lines[row];
  };
  const put = (character: string) => {
    const current = line();
    while (current.length < column) current.push(" ");
    current[column] = character;
    column += 1;
  };
  for (let index = 0; index < raw.length; index += 1) {
    const character = raw[index];
    if (character === "\x1b") {
      const csi = /^\x1b\[([?0-9;]*)([ -/]*)([@-~])/.exec(raw.slice(index));
      if (csi) {
        index += csi[0].length - 1;
        const [, parameters, , final] = csi;
        const n = Number.parseInt(parameters.replace(/^\?/, ""), 10);
        const count = Number.isNaN(n) || n === 0 ? 1 : n;
        switch (final) {
          case "A":
            row = Math.max(0, row - count);
            break;
          case "B":
            row += count;
            line();
            break;
          case "C":
            column += count;
            break;
          case "D":
            column = Math.max(0, column - count);
            break;
          case "G":
            column = Number.isNaN(n) ? 0 : Math.max(0, n - 1);
            break;
          case "K": {
            const current = line();
            if (parameters === "2") current.length = 0;
            else if (parameters === "1") for (let at = 0; at <= column && at < current.length; at += 1) current[at] = " ";
            else current.length = Math.min(current.length, column);
            break;
          }
          case "J":
            line().length = Math.min(line().length, column);
            lines.length = row + 1;
            break;
          default:
            // SGR colours, cursor visibility and anything else: no effect on the text.
            break;
        }
        continue;
      }
      const osc = /^\x1b\][^\x07]*\x07/.exec(raw.slice(index));
      if (osc) {
        index += osc[0].length - 1;
        continue;
      }
      const short = /^\x1b[()][0-9A-Za-z]|^\x1b[78=>]/.exec(raw.slice(index));
      if (short) index += short[0].length - 1;
      continue;
    }
    if (character === "\n") {
      row += 1;
      column = 0;
      line();
      continue;
    }
    if (character === "\r") {
      column = 0;
      continue;
    }
    if (character === "\b") {
      column = Math.max(0, column - 1);
      continue;
    }
    if (character === "\x07") continue;
    put(character);
  }
  return lines.map((cells) => cells.join("").replace(/\s+$/, "")).join("\n").replace(/\n+$/, "\n");
}

/** Strips what differs between runs: durations, the Praxis version and folder file counts. */
export function stableOutput(text: string, options: { version?: string } = {}): string {
  let result = text
    .replace(/\b\d+m \d{2}s\b/g, "<time>")
    .replace(/\b\d+\.\d+s\b/g, "<time>")
    .replace(/\b\d+ files?\b/g, "<n> files");
  if (options.version) result = result.split(options.version).join("<version>");
  // The package manager's own version is whatever the machine has (npm 10 on CI, 11 locally).
  result = result.replace(/\b(npm|pnpm|yarn|bun) \d+\.\d+\.\d+ \(pinned/g, "$1 <version> (pinned");
  // A box's right border moves with the width of whatever was normalised above (a
  // package manager's version, a file count), so drop it and its padding.
  result = result.replace(/(\S)[ \t]+[│|]$/gm, "$1");
  return result;
}
