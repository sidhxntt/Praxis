// Reviewability: how much a reviewer has to read. Diff size, files touched,
// and how the change is spread. The numbers come from the run's own patch, so
// nothing here reads the repository.

/** Reads `git diff --numstat` output. */
export function parseNumstat(text) {
  const files = [];
  for (const line of text.split("\n")) {
    const match = /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(line.trim());
    if (!match) continue;
    const binary = match[1] === "-" || match[2] === "-";
    files.push({
      path: match[3],
      added: binary ? 0 : Number(match[1]),
      removed: binary ? 0 : Number(match[2]),
      binary,
    });
  }
  return files;
}

const median = (values) => {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

/**
 * @param {{ numstat?: string, files?: {path: string, added: number, removed: number}[], tests?: (path: string) => boolean }} input
 */
export function reviewabilityOf(input) {
  const files = input.files ?? parseNumstat(input.numstat ?? "");
  const isTest = input.tests ?? ((path) => /(^|\/)(test|tests|__tests__|spec)\//.test(path) || /\.(test|spec)\.[cm]?[jt]sx?$/.test(path));
  const added = files.reduce((sum, file) => sum + file.added, 0);
  const removed = files.reduce((sum, file) => sum + file.removed, 0);
  const testFiles = files.filter((file) => isTest(file.path));
  return {
    filesChanged: files.length,
    linesAdded: added,
    linesRemoved: removed,
    linesChanged: added + removed,
    largestFileLines: files.reduce((most, file) => Math.max(most, file.added + file.removed), 0),
    medianFileLines: median(files.map((file) => file.added + file.removed)),
    testFilesChanged: testFiles.length,
    testLinesChanged: testFiles.reduce((sum, file) => sum + file.added + file.removed, 0),
    /** Share of the change that is test code, 0 to 1; null when nothing changed. */
    testShare: added + removed === 0 ? null : Number((testFiles.reduce((sum, file) => sum + file.added + file.removed, 0) / (added + removed)).toFixed(4)),
    binaryFiles: files.filter((file) => file.binary).length,
  };
}
