import { stat } from "node:fs/promises";
import path from "node:path";
import { explain, Explanation } from "../foundation";
import { findProjectRoot, ProjectNotFoundError } from "./project";
import { readArchitectureRecord } from "./sync";

/**
 * `praxiflow explain <path>` (spec 10.5): the layer a path is in, its rules,
 * what it may import and what may import it, the generator to use and the
 * docs to read, from the project's praxis.architecture.json. The path need not
 * exist: "where would this go?" is a fair question.
 */

export interface ExplainReport extends Explanation {
  ok: true;
  /** The project root. */
  project: string;
  /** What is at the path today. */
  exists: "file" | "folder" | "missing";
}

export interface ExplainOptions {
  /** Where the project is looked for (default: the current folder). */
  cwd?: string;
  /** What a relative path is resolved against (default: cwd). */
  base?: string;
}

/** A path outside the project; exits with code 2. */
export class ExplainPathError extends Error {
  readonly exitCode = 2;
  constructor(message: string) {
    super(message);
    this.name = "ExplainPathError";
  }
}

export async function runExplain(target: string, options: ExplainOptions = {}): Promise<ExplainReport> {
  const start = path.resolve(options.cwd ?? process.cwd());
  const root = findProjectRoot(start);
  if (!root) throw new ProjectNotFoundError(start);
  if (!target.trim()) throw new ExplainPathError("praxiflow explain needs a path, for example: praxiflow explain src/modules/users/service.ts");
  const absolute = path.resolve(options.base ?? start, target);
  const relative = path.relative(root, absolute);
  if (relative.startsWith("..") || path.isAbsolute(relative)) {
    throw new ExplainPathError(`${target} is outside the project at ${root}. Pass a path inside it.`);
  }
  const { record } = await readArchitectureRecord(root);
  const projectPath = relative.split(path.sep).join("/");
  const { schemaVersion, ...explanation } = explain(record, projectPath);
  return { ok: true, schemaVersion, project: root, exists: await kindOf(absolute), ...explanation };
}

async function kindOf(absolute: string): Promise<ExplainReport["exists"]> {
  try {
    return (await stat(absolute)).isDirectory() ? "folder" : "file";
  } catch {
    return "missing";
  }
}

export function formatExplainReport(report: ExplainReport): string {
  const lines: string[] = [`${report.path || "."}${report.exists === "missing" ? " (does not exist yet)" : ""}`];
  const row = (label: string, value: string) => lines.push(`  ${label.padEnd(13)}${value}`);
  if (report.layer) {
    row("Layer", report.layer.id);
    lines.push(...wrap(report.layer.description, 76 - 15).map((line) => `${" ".repeat(15)}${line}`));
  } else {
    row("Layer", "none");
  }
  if (report.feature) {
    const access = report.feature.isPublic ? "its public entry" : report.feature.publicEntry ? `internal (public entry: ${report.feature.publicEntry})` : "internal";
    row("Feature", `${report.feature.name} (${report.feature.folder}/), ${access}`);
  }
  if (report.layer) {
    row("May import", report.mayImport.join(", ") || "nothing");
    row("Imported by", report.importedBy.join(", ") || "nothing");
    row("Generator", report.generator ?? "none: follow the files beside it");
  }
  if (report.rules.length) {
    lines.push("", "Rules:");
    for (const rule of report.rules) {
      const [first, ...rest] = wrap(rule, 74);
      lines.push(`  - ${first}`, ...rest.map((line) => `    ${line}`));
    }
  }
  if (report.generators.length > 1) {
    lines.push("", "Generators for this layer:", ...report.generators.map((command) => `  ${command}`));
  }
  lines.push("", "Read:", ...report.docs.map((doc) => `  ${doc}`));
  return lines.join("\n");
}

function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = "";
  for (const word of text.split(/\s+/)) {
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
