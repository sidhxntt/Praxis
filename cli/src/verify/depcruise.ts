import { readFileSync } from "node:fs";
import path from "node:path";
import type { Finding } from "./types";

/**
 * Reads dependency-cruiser's `err` and `err-long` output, which Praxis's
 * generated `lint:architecture` script prints:
 *
 *   error praxis-module-public-entry: src/modules/orders/routes.ts → src/modules/auth/repository.ts
 *     A module imports another module only through index.ts, never its internals.
 *     Fix: export what you need from that module's index.ts and import it from
 *     there.
 *
 * dependency-cruiser reports modules, not lines, so the line is found by
 * looking for the import of the target in the source file.
 */

const VIOLATION = /^\s*(error|warn|info)\s+([\w.@/-]+):\s+(\S+)\s+(?:→|->)\s+(\S+)\s*$/;

export interface DependencyCruiserOptions {
  /** The project root: findings carry paths relative to it. */
  root: string;
  /** Where the command ran: dependency-cruiser prints paths relative to it. */
  cwd: string;
  /** The command, for fixes that say how to check again. */
  display: string;
}

/** Whether output is dependency-cruiser's (a violation line or its summary). */
export function isDependencyCruiserOutput(output: string): boolean {
  return /dependency violations|modules?, \d+ dependencies cruised/.test(output) || output.split(/\r?\n/).some((line) => VIOLATION.test(line));
}

function stripExtension(file: string): string {
  return file.replace(/\.(?:d\.)?[cm]?[jt]sx?$/, "");
}

/** The 1-based line of the import of `target` in `from`, or null when it cannot be found. */
export function importLine(fromFile: string, target: string): number | null {
  let source: string;
  try {
    source = readFileSync(fromFile, "utf8");
  } catch {
    return null;
  }
  const directory = path.dirname(fromFile);
  const wanted = stripExtension(target);
  const lines = source.split(/\r?\n/);
  const specifier = /(?:from\s+|import\s*\(\s*|require\s*\(\s*|import\s+)["']([^"']+)["']/g;
  for (let index = 0; index < lines.length; index += 1) {
    for (const match of lines[index].matchAll(specifier)) {
      const value = match[1];
      if (value.startsWith(".")) {
        const resolved = stripExtension(path.resolve(directory, value));
        // "./b" may name the folder whose index.ts is the target.
        if (resolved === wanted || path.join(resolved, "index") === wanted) return index + 1;
      } else if (target.includes(`/node_modules/${value}`) || target === value) {
        return index + 1;
      }
    }
  }
  return null;
}

/** Violations in dependency-cruiser output, as findings with the rule's own fix. */
export function dependencyCruiserFindings(output: string, options: DependencyCruiserOptions): Finding[] {
  const lines = output.split(/\r?\n/);
  const findings: Finding[] = [];
  const relative = (file: string) => {
    const absolute = path.resolve(options.cwd, file);
    return path.relative(options.root, absolute).split(path.sep).join("/");
  };
  for (let index = 0; index < lines.length; index += 1) {
    const match = VIOLATION.exec(lines[index]);
    if (!match) continue;
    const [, severity, rule, from, to] = match;
    if (severity !== "error") continue;
    // err-long: the rule's comment follows, indented, up to a blank line.
    const comment: string[] = [];
    for (let next = index + 1; next < lines.length && lines[next].trim() !== "" && !VIOLATION.test(lines[next]); next += 1) {
      comment.push(lines[next].trim());
    }
    const text = comment.join(" ");
    const fixAt = text.search(/\bFix:\s*/);
    const message = (fixAt === -1 ? text : text.slice(0, fixAt)).trim();
    const fix = fixAt === -1 ? "" : text.slice(fixAt).replace(/^Fix:\s*/, "").trim();
    const file = relative(from);
    const target = relative(to);
    findings.push({
      file,
      line: importLine(path.resolve(options.cwd, from), path.resolve(options.cwd, to)),
      rule: `dependency-cruiser/${rule}`,
      message: `${file} imports ${target}${message ? `: ${message}` : ", which the architecture rules forbid."}`,
      fix: `${fix || "Change the import so it follows the layer rules in ARCHITECTURE.md (import another module only through its public entry, index.ts)."} Then run: ${options.display}`,
    });
  }
  return findings;
}
