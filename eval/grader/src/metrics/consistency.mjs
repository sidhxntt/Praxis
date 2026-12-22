// Consistency: how alike the runs of one task on one arm are. Two runs are
// compared by the shape of the repository (which folders hold code, which files
// exist) and by the dependencies they chose.

/** Jaccard similarity of two sets, 1 when both are empty. */
export function similarity(first, second) {
  const a = new Set(first);
  const b = new Set(second);
  if (a.size === 0 && b.size === 0) return 1;
  let shared = 0;
  for (const value of a) if (b.has(value)) shared += 1;
  return Number((shared / (a.size + b.size - shared)).toFixed(4));
}

/** The folders a repository keeps code in, to two levels. */
export function layoutOf(files) {
  const folders = new Set();
  for (const file of files) {
    const parts = file.split("/");
    if (parts.length > 1) folders.add(parts[0]);
    if (parts.length > 2) folders.add(`${parts[0]}/${parts[1]}`);
  }
  return [...folders].sort();
}

/** The dependency names a package manifest declares (not their versions). */
export function dependenciesOf(manifest) {
  if (!manifest || typeof manifest !== "object") return [];
  return Object.keys({ ...manifest.dependencies, ...manifest.devDependencies }).sort();
}

/**
 * Compares the runs of one task on one arm.
 *
 * @param {{ files: string[], manifest?: object }[]} runs
 */
export function consistencyOf(runs) {
  if (runs.length < 2) return { runs: runs.length, layout: null, files: null, dependencies: null, note: "at least two runs are needed" };
  const pairs = [];
  for (let first = 0; first < runs.length; first += 1) {
    for (let second = first + 1; second < runs.length; second += 1) pairs.push([runs[first], runs[second]]);
  }
  const mean = (values) => Number((values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(4));
  return {
    runs: runs.length,
    pairs: pairs.length,
    layout: mean(pairs.map(([a, b]) => similarity(layoutOf(a.files), layoutOf(b.files)))),
    files: mean(pairs.map(([a, b]) => similarity(a.files, b.files))),
    dependencies: mean(pairs.map(([a, b]) => similarity(dependenciesOf(a.manifest), dependenciesOf(b.manifest)))),
  };
}
