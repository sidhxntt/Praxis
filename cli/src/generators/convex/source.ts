/**
 * Small, deterministic edits to the TypeScript files the Convex generators
 * extend: adding named imports and appending declarations. The files are the
 * template's and the generators' own, so plain text rules are enough; a file
 * they cannot read safely is refused with a message, never guessed at.
 */
import { GeneratorError } from "../types";

/** With either quote, and with or without a semicolon: an adopted project keeps its own style. */
const IMPORT = /^import\s+(type\s+)?\{([^}]*)\}\s+from\s+("([^"]+)"|'([^']+)')(;?)[ \t]*$/gm;

function strip(name: string): string {
  return name.replace(/^type\s+/, "");
}

const byName = (left: string, right: string) => {
  const a = strip(left);
  const b = strip(right);
  return a < b ? -1 : a > b ? 1 : 0;
};

/** Adds `names` to the `import { … } from "<module>"` statement (a new line after the last import when there is none). */
export function ensureNamedImport(source: string, module: string, names: readonly string[], file: string, typeOnly = false): string {
  IMPORT.lastIndex = 0;
  let found: RegExpExecArray | null = null;
  for (let match = IMPORT.exec(source); match; match = IMPORT.exec(source)) {
    if ((match[4] ?? match[5]) === module && Boolean(match[1]) === typeOnly) found = match;
  }
  if (found) {
    const existing = found[2].split(",").map((name) => name.trim()).filter(Boolean);
    const missing = names.filter((name) => !existing.includes(name) && !existing.includes(`type ${name}`));
    if (missing.length === 0) return source;
    const merged = [...existing, ...missing].sort(byName);
    const head = `import ${typeOnly ? "type " : ""}`;
    const statement = found[0].includes("\n")
      ? `${head}{\n${merged.map((name) => `  ${name},`).join("\n")}\n} from ${found[3]}${found[6]}`
      : `${head}{ ${merged.join(", ")} } from ${found[3]}${found[6]}`;
    return source.slice(0, found.index) + statement + source.slice(found.index + found[0].length);
  }
  return addImport(source, `import ${typeOnly ? "type " : ""}{ ${[...names].sort(byName).join(", ")} } from "${module}";`, module, file);
}

/** Adds `import <name> from "<module>"` when the file gives nothing that name yet. */
export function ensureDefaultImport(source: string, module: string, name: string, file: string): string {
  return new RegExp(`^import\\s+(?:[^;"']*[\\s{,])?${name}\\b[^;"']*\\sfrom\\s`, "m").test(source) ? source : addImport(source, `import ${name} from "${module}";`, module, file);
}

/** A new import after the last one. */
function addImport(source: string, statement: string, module: string, file: string): string {
  const lines = source.split("\n");
  let last = -1;
  let inImport = false;
  lines.forEach((text, index) => {
    if (/^import\s/.test(text)) inImport = true;
    if (inImport && /["'];?\s*$/.test(text)) {
      last = index;
      inImport = false;
    }
  });
  if (last < 0) throw new GeneratorError("missing_anchor", `${file} has no import statements to add ${module} beside. Nothing was written.`);
  lines.splice(last + 1, 0, statement);
  return lines.join("\n");
}

/** Appends a block at the end of a file, separated by one blank line. */
export function appendBlock(source: string, block: string): string {
  return `${source.replace(/\s*$/, "")}\n\n${block.replace(/\s*$/, "")}\n`;
}

/** Whether a file has something of its own with this name, exported or not: const modules = import.meta.glob(...). */
export const hasOwn = (source: string, name: string): boolean => new RegExp(`^(?:export\\s+)?(?:const|let|var|(?:async\\s+)?function|class)\\s+${name}\\b`, "m").test(source);

/** Whether a file already declares `export const <name>` or `export (async) function <name>`. */
export function declares(source: string, name: string): boolean {
  return new RegExp(`^export\\s+(?:const|async\\s+function|function)\\s+${name}\\b`, "m").test(source);
}
