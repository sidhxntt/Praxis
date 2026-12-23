// Drift: how much the structure of a repository decays over a sequence of
// changes, judged by a neutral rule set.
//
// The rules below are deliberately not Praxis's. They are four things most
// teams would agree on, whatever the framework:
//
//   cross-feature-internals  a file in one feature folder imports a file deep
//                            inside another feature instead of its public entry
//   import-cycle             two or more files import each other in a circle
//   environment-outside-config  process.env is read outside the entry point or
//                            a configuration folder
//   deep-relative-import     an import climbs three or more folders (../../../)
//
// Every finding names the file, the line and the rule, so a report can show
// what grew. Nothing here knows about Praxis's layers or its architecture
// record.

export const RULES = ["cross-feature-internals", "import-cycle", "environment-outside-config", "deep-relative-import"];

/** Folder names that hold one folder per feature in the common layouts. */
const FEATURE_ROOTS = ["modules", "features", "domains", "components", "apps"];
/** Files that count as a feature's public entry. */
const PUBLIC_ENTRY = /(?:^|\/)(?:index|mod|main|public)\.[cm]?[jt]sx?$/;
/** Where reading the environment is expected. */
const CONFIG_PATH = /(?:^|\/)(?:config|configuration|settings|env)(?:\/|\.[cm]?[jt]s)/;
const ENTRY_POINT = /(?:^|\/)(?:server|main|index|app|bootstrap)\.[cm]?[jt]sx?$/;

const SPECIFIER_PATTERNS = [
  /\bimport\s+(?:[^"'`;]*?\sfrom\s+)?["'`]([^"'`]+)["'`]/g,
  /\bexport\s+[^"'`;]*?\sfrom\s+["'`]([^"'`]+)["'`]/g,
  /\bimport\s*\(\s*["'`]([^"'`]+)["'`]\s*\)/g,
  /\brequire\s*\(\s*["'`]([^"'`]+)["'`]\s*\)/g,
];

/** Relative imports of one file, with the line they are on. */
export function importsOf(text) {
  const found = [];
  const lines = text.split("\n");
  for (const [index, line] of lines.entries()) {
    for (const pattern of SPECIFIER_PATTERNS) {
      pattern.lastIndex = 0;
      for (const match of line.matchAll(pattern)) found.push({ specifier: match[1], line: index + 1 });
    }
  }
  return found;
}

/** Resolves "./a/b.js" against "src/x/y.ts" into a repository path, without the extension. */
export function resolveSpecifier(from, specifier) {
  if (!specifier.startsWith(".")) return null;
  const parts = from.split("/").slice(0, -1);
  for (const part of specifier.split("/")) {
    if (part === "." || part === "") continue;
    if (part === "..") parts.pop();
    else parts.push(part);
  }
  return parts.join("/").replace(/\.[cm]?[jt]sx?$/, "");
}

/** The feature a path belongs to ("src/modules/orders" → "modules/orders"), or null. */
export function featureOf(path) {
  const parts = path.split("/");
  for (const [index, part] of parts.entries()) {
    if (FEATURE_ROOTS.includes(part) && parts.length > index + 2) return parts.slice(index, index + 2).join("/");
  }
  return null;
}

function cycles(graph) {
  const found = [];
  const colour = new Map();
  const stack = [];
  const visit = (node) => {
    colour.set(node, "grey");
    stack.push(node);
    for (const next of graph.get(node) ?? []) {
      if (colour.get(next) === "grey") {
        const start = stack.indexOf(next);
        found.push([...stack.slice(start), next]);
      } else if (!colour.has(next)) {
        visit(next);
      }
    }
    stack.pop();
    colour.set(node, "black");
  };
  for (const node of graph.keys()) if (!colour.has(node)) visit(node);
  return found;
}

/**
 * Applies the rule set to a repository's source files.
 *
 * @param {{ file: string, text: string }[]} files
 * @returns {{ findings: {rule: string, file: string, line: number, message: string}[], byRule: Record<string, number>, filesChecked: number }}
 */
export function driftOf(files) {
  const findings = [];
  const known = new Map(files.map(({ file }) => [file.replace(/\.[cm]?[jt]sx?$/, ""), file]));
  const graph = new Map();

  for (const { file, text } of files) {
    const feature = featureOf(file);
    const edges = [];
    for (const { specifier, line } of importsOf(text)) {
      const target = resolveSpecifier(file, specifier);
      if (target === null) continue;
      const resolved = known.get(target) ?? known.get(`${target}/index`) ?? null;
      if (resolved) edges.push(resolved);

      if ((specifier.match(/\.\.\//g) ?? []).length >= 3) {
        findings.push({ rule: "deep-relative-import", file, line, message: `imports ${specifier}, which climbs ${(specifier.match(/\.\.\//g) ?? []).length} folders` });
      }

      const targetFeature = featureOf(resolved ?? target);
      if (feature && targetFeature && targetFeature !== feature && !PUBLIC_ENTRY.test(resolved ?? target) && !/\/index$/.test(target)) {
        findings.push({ rule: "cross-feature-internals", file, line, message: `reaches into ${targetFeature} (${specifier}) instead of its public entry` });
      }
    }
    graph.set(file, edges);

    if (/process\.env|import\.meta\.env/.test(text) && !CONFIG_PATH.test(file) && !ENTRY_POINT.test(file)) {
      const line = text.split("\n").findIndex((candidate) => /process\.env|import\.meta\.env/.test(candidate)) + 1;
      findings.push({ rule: "environment-outside-config", file, line, message: "reads the environment outside the entry point and the configuration folder" });
    }
  }

  for (const circle of cycles(graph)) {
    findings.push({ rule: "import-cycle", file: circle[0], line: 1, message: `is part of a cycle: ${circle.join(" → ")}` });
  }

  const byRule = Object.fromEntries(RULES.map((rule) => [rule, findings.filter((finding) => finding.rule === rule).length]));
  return { findings, byRule, filesChecked: files.length };
}
