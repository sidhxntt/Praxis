import { readFile } from "node:fs/promises";
import path from "node:path";
import type { Tree } from "../lifecycle/tree";
import { CodeUnit, compareLogic, LogicReport } from "./logic";
import { git } from "./repository";

/*
 * The functions of the code an adoption started from beside those of now. It
 * finds the files; logic.ts compares, and a reader for the language gives the
 * functions of a file. logicTypescript.ts is the one for TypeScript.
 */

export interface FunctionReader {
  /** The application's own code: no tests, settings or generated clients. */
  isCode(file: string): boolean;
  /** The functions of a file. What it cannot read it may leave out or throw at. */
  read(file: string, text: string): CodeUnit[];
  /** Gives the functions that belong together where a name cannot say it the same `route`. `before` are the old files. */
  connect?(old: readonly CodeUnit[], now: readonly CodeUnit[], before: ReadonlyMap<string, string>): void;
  /** Adds what this stack compares itself. The files are those that were read, old and new. */
  also?(report: LogicReport, before: ReadonlyMap<string, string>, after: ReadonlyMap<string, string>): LogicReport;
}

/** Both words: someone may also ask not to edit the order of some rules. */
const GENERATED = /@generated|(file|code) (is|was) (auto-?|automatically )?generated|generated[^]{0,200}do not (edit|modify)|do not (edit|modify)[^]{0,200}generated/i;

/** `foundation` is what Praxis writes itself, which is not listed as new. */
export async function compareFunctions(root: string, startCommit: string, foundation: Tree, { isCode, read: readFunctions, connect, also }: FunctionReader): Promise<LogicReport> {
  const names = (output: string) => output.split("\0").filter(isCode).sort();
  const before = new Map(names(git(root, "ls-tree", "-r", "-z", "--name-only", startCommit).output).map((file) => [file, git(root, "show", `${startCommit}:./${file}`).output]));
  const after = new Map(await Promise.all(names(git(root, "ls-files", "-z").output).map(async (file): Promise<[string, string]> => [file, await readFile(path.join(root, file), "utf8").catch(() => "")])));
  const known = new Map([...foundation].filter(([file]) => isCode(file)).map(([file, { contents }]) => [file, contents.toString("utf8")]));
  const unread = new Set<string>();
  const read = (files: ReadonlyMap<string, string>): CodeUnit[] => [...files].flatMap(([file, text]) => {
    if (GENERATED.test(text.slice(0, 600))) return [];
    try {
      return readFunctions(file, text);
    } catch {
      unread.add(file);
      return [];
    }
  });
  const old = read(before);
  const now = read(after);
  connect?.(old, now, before);
  const report = compareLogic({ before: old, after: now, known: read(known), unread: [...unread] });
  const written = (files: ReadonlyMap<string, string>) => new Map([...files].filter(([, text]) => !GENERATED.test(text.slice(0, 600))));
  return also ? also(report, written(before), written(after)) : report;
}
