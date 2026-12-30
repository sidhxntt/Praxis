import { readFileSync } from "node:fs";
import path from "node:path";
import type { PythonTool } from "../../../foundation/pythonTool";
import type { Tree } from "../../../lifecycle/tree";
import type { FoundationPlan } from "../../stack";

/*
 * The packages of a Python project: which tool installs them, their versions,
 * and pyproject.toml with a missing one added. It reads the few places of the
 * file that name packages; the rest of it is never looked at or changed.
 */

export const MANIFEST = "pyproject.toml";

/** What installs a project, by the file it leaves. */
const LOCKFILES: ReadonlyArray<[string, PythonTool]> = [["uv.lock", "uv"], ["pdm.lock", "pdm"]];
const OTHER_TOOLS: ReadonlyArray<[RegExp, string]> = [[/^poetry\.lock$/, "Poetry"], [/^Pipfile(\.lock)?$/, "Pipenv"], [/^requirements([-_.][\w.-]+)?\.(txt|in)$|^requirements\/.+\.(txt|in)$/, "pip with a requirements file"], [/^(conda-lock|environment)\.ya?ml$/, "Conda"]];

export const toolOf = (files: Iterable<string>): PythonTool | undefined => {
  const names = new Set(files);
  return LOCKFILES.find(([file]) => names.has(file))?.[1];
};
export const lockfileOf = (tool: PythonTool): string => LOCKFILES.find(([, name]) => name === tool)![0];

/** The tool of a project adopt does not take, by name, with the file that shows it. */
export function otherTool(files: Iterable<string>): { name: string; file: string } | undefined {
  const names = [...files];
  for (const [pattern, name] of OTHER_TOOLS) {
    const file = names.find((item) => pattern.test(item));
    if (file) return { name, file };
  }
  return undefined;
}

const normal = (name: string) => name.toLowerCase().replace(/[-_.]+/g, "-");

export interface Requirement {
  name: string;
  /** "==6.0.6", ">=5,<7", "" for any. */
  range: string;
  extras: string[];
}

export function parseRequirement(text: string): Requirement | undefined {
  const found = /^\s*([A-Za-z0-9][\w.-]*)\s*(?:\[([^\]]*)\])?\s*([^;#]*)/.exec(text);
  return found ? { name: normal(found[1]), extras: (found[2] ?? "").split(",").map((item) => item.trim()).filter(Boolean), range: found[3].trim() } : undefined;
}

interface List {
  /** Where the brackets of the array are in the file. */
  start: number;
  end: number;
  items: string[];
}

/** Comments become spaces, so that every other character keeps its place. */
const withoutComments = (toml: string) => toml.replace(/"(?:\\.|[^"\\\n])*"|'[^'\n]*'|#[^\n]*/g, (found) => (found.startsWith("#") ? " ".repeat(found.length) : found));

/** Every array of texts of a section: dependencies under [project], and each group of [dependency-groups]. */
function arraysOf(toml: string, section: string): Map<string, List> {
  const text = withoutComments(toml);
  const lists = new Map<string, List>();
  const header = new RegExp(`^\\[${section.replace(/[.]/g, "\\.")}\\][ \\t]*$`, "m").exec(text);
  if (!header) return lists;
  const from = header.index + header[0].length;
  const next = /^\[/m.exec(text.slice(from));
  const to = next ? from + next.index : text.length;
  // An array may have lines that begin with a bracket only inside texts, so the section ends at the next header.
  for (const match of text.slice(from, to).matchAll(/^["']?([\w-]+)["']?\s*=\s*\[/gm)) {
    const start = from + match.index! + match[0].length - 1;
    let end = start + 1;
    for (let quote = ""; end < text.length && (quote || text[end] !== "]"); end += 1) {
      if (quote ? text[end] === quote : /["']/.test(text[end])) quote = quote ? "" : text[end];
    }
    // { include-group = "lint" } names a group.
    const items = [...text.slice(start + 1, end).replace(/\{[^}]*\}/g, "").matchAll(/"((?:\\.|[^"\\])*)"|'([^']*)'/g)].map((item) => item[1] ?? item[2]);
    lists.set(match[1], { start, end, items });
  }
  return lists;
}

/** Every package the project names, in a pyproject.toml or, for one that is refused, in another file. */
export function requirementsOf(files: ReadonlyMap<string, string>): Map<string, Requirement> {
  const found = new Map<string, Requirement>();
  const add = (text: string) => {
    const requirement = parseRequirement(text);
    if (requirement && !found.has(requirement.name)) found.set(requirement.name, requirement);
  };
  const toml = files.get(MANIFEST) ?? "";
  for (const item of arraysOf(toml, "project").get("dependencies")?.items ?? []) add(item);
  for (const section of ["project.optional-dependencies", "dependency-groups", "tool.uv", "tool.pdm.dev-dependencies"]) {
    for (const [name, { items }] of arraysOf(toml, section)) if (section !== "tool.uv" || name === "dev-dependencies") items.forEach(add);
  }
  // Poetry's table: django = "^6.0"
  for (const table of toml.matchAll(/^\[tool\.poetry\.(?:group\.[\w-]+\.)?dependencies\]\n((?:(?!\[).*\n?)*)/gm)) for (const line of table[1].matchAll(/^([\w-]+)\s*=/gm)) add(line[1]);
  for (const [file, text] of files) {
    if (/^requirements([-_.][\w.-]+)?\.txt$|^requirements\/[^/]+\.txt$/.test(file)) text.split("\n").filter((line) => !/^\s*(#|-|$)/.test(line)).forEach(add);
    if (file === "Pipfile") for (const line of text.matchAll(/^"?([\w-]+)"?\s*=/gm)) add(line[1]);
  }
  return found;
}

/** The version the lockfile has: both tools write [[package]] with a name and a version. */
export function lockedVersion(lock: string, name: string): string | undefined {
  for (const match of lock.matchAll(/^\[\[package\]\]\nname = "([^"]+)"\nversion = "([^"]+)"/gm)) if (normal(match[1]) === normal(name)) return match[2];
  return undefined;
}

/** Packages that are named by a path above the project's folder: { path = "../common" }, file:///${PROJECT_ROOT}/../common. */
export function reachesOutside(files: ReadonlyMap<string, string>): Array<{ file: string; line: number; target: string }> {
  const toml = files.get(MANIFEST) ?? "";
  return toml.split("\n").flatMap((line, index) => {
    const target = /(?:\bpath\s*=\s*["']|file:\/\/\/\$\{PROJECT_ROOT\}\/)(\.\.\/[^"']*)/.exec(line.replace(/^\s*#.*/, ""))?.[1];
    return target ? [{ file: MANIFEST, line: index + 1, target }] : [];
  });
}

/** The pyproject.toml of a folder above that makes `folder` part of its uv workspace. */
export function workspaceThatLists(directory: string, folder: string): string | undefined {
  let toml: string;
  try {
    toml = readFileSync(path.join(directory, MANIFEST), "utf8");
  } catch {
    return undefined;
  }
  const lists = arraysOf(toml, "tool.uv.workspace");
  const matches = (name: string) => (lists.get(name)?.items ?? []).some((pattern) => new RegExp(`^${pattern.replace(/\/$/, "").split("*").map((part) => part.replace(/[.+?^${}()|[\]\\]/g, "\\$&")).join("[^/]*")}$`).test(folder));
  return matches("members") && !matches("exclude") ? MANIFEST : undefined;
}

export const isWorkspace = (files: ReadonlyMap<string, string>): boolean => /^\[tool\.uv\.workspace\]/m.test(files.get(MANIFEST) ?? "");
/** The list a missing package is added to. */
export const hasDependencies = (files: ReadonlyMap<string, string>): boolean => arraysOf(files.get(MANIFEST) ?? "", "project").has("dependencies");

/* ------------------------------------------------- adding missing packages */

/** Packages by the name their code is imported with, where the two differ. */
const DISTRIBUTIONS: Readonly<Record<string, string>> = { rest_framework: "djangorestframework", drf_spectacular: "drf-spectacular", corsheaders: "django-cors-headers", uvicorn_worker: "uvicorn-worker" };

/** pyproject.toml with the packages these modules come from and the project lacks. Nothing that is there changes. */
export function withPackages(root: string, tree: Tree, modules: ReadonlySet<string>): Pick<FoundationPlan, "edits" | "dependencies" | "versions"> {
  const file = path.join(root, MANIFEST);
  const text = readFileSync(file, "utf8");
  const theirs = arraysOf(tree.get(MANIFEST)!.contents.toString("utf8"), "project").get("dependencies")!.items;
  const ours = requirementsOf(new Map([[MANIFEST, text]]));
  const wanted = new Set([...modules].map((name) => DISTRIBUTIONS[name] ?? normal(name)));
  const dependencies: string[] = [];
  const versions: string[] = [];
  for (const item of theirs) {
    const requirement = parseRequirement(item)!;
    if (!wanted.has(requirement.name)) continue;
    const own = ours.get(requirement.name);
    const major = /\d+/.exec(own?.range ?? "")?.[0];
    if (!own) dependencies.push(item);
    else if (major && major !== /\d+/.exec(requirement.range)?.[0]) versions.push(`${requirement.name} ${own.range} (written for ${requirement.range.replace(/^==/, "")})`);
  }
  const list = arraysOf(text, "project").get("dependencies");
  if (dependencies.length === 0 || !list) return { edits: new Map(), dependencies, versions };
  return { edits: new Map([[MANIFEST, { contents: Buffer.from(inserted(text, list, dependencies)), executable: false }]]), dependencies: dependencies.sort(), versions };
}

/** Adds items at the end of an array, on lines of their own where the others are. */
function inserted(text: string, { start, end, items }: List, added: readonly string[]): string {
  const inside = text.slice(start + 1, end);
  const bare = withoutComments(inside).trimEnd();
  const quoted = added.map((item) => JSON.stringify(item));
  if (!inside.includes("\n")) return `${text.slice(0, start + 1)}${[...(items.length ? [bare.replace(/,$/, "")] : []), ...quoted].join(", ")}${text.slice(end)}`;
  const indent = /\n([ \t]+)["']/.exec(inside)?.[1] ?? "  ";
  const comma = items.length === 0 || bare.endsWith(",") ? "" : ",";
  const last = start + 1 + bare.length;
  return `${text.slice(0, last)}${comma}${text.slice(last, end).trimEnd()}\n${quoted.map((item) => `${indent}${item},\n`).join("")}${text.slice(end)}`;
}
