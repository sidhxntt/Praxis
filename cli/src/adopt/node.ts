import { readFileSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import type { PackageManager } from "../config/schema";
import { parseYaml } from "../lifecycle/client/yaml";
import type { Tree, TreeFile } from "../lifecycle/tree";
import { git, Manifest, Project, readText } from "./repository";
import { lineAt, withoutComments } from "./routes";
import type { ChangedCommand, FoundationPlan } from "./stack";

/*
 * What the stacks with a package.json share: package managers, workspaces,
 * the packages a file imports, and the names of environment variables.
 */

/** Node frameworks Praxis has no template for, by package. Some of them use Express inside, so they are looked for first. */
export const OTHER_NODE: Readonly<Record<string, string>> = {
  "@nestjs/core": "NestJS",
  "@adonisjs/core": "AdonisJS",
  "@strapi/strapi": "Strapi",
  fastify: "Fastify",
  koa: "Koa",
  hono: "Hono",
  "@hapi/hapi": "hapi",
  "@apollo/server": "Apollo Server",
};

export const FRONTENDS: Readonly<Record<string, string>> = {
  next: "Next.js", nuxt: "Nuxt", astro: "Astro", "@angular/core": "Angular", vue: "Vue", "react-dom": "React", svelte: "Svelte", vite: "Vite",
};

/** Every package a manifest lists: name to version range. */
export const packageRanges = (manifest: Manifest): Record<string, string> => ({ ...manifest.devDependencies, ...manifest.dependencies });

export function packagesIn(manifest: string | undefined): ReadonlySet<string> {
  try {
    const parsed = JSON.parse(manifest ?? "{}") as Manifest;
    return new Set(Object.keys(packageRanges(parsed)));
  } catch {
    return new Set();
  }
}

export const LOCKFILES: ReadonlyArray<[string, PackageManager]> = [["pnpm-lock.yaml", "pnpm"], ["yarn.lock", "yarn"], ["bun.lock", "bun"], ["bun.lockb", "bun"], ["package-lock.json", "npm"]];

/** The other packages of the project: package.json files in folders below it. */
export const otherPackages = ({ files }: Project): string[] => [...files.keys()].filter((file) => /(^|\/)package\.json$/.test(file) && file !== "package.json");

/* ------------------------------------------- workspaces, and the folder above */

/** The file in `directory` that makes `folder` a member of a JavaScript workspace. */
export function workspaceThatLists(directory: string, folder: string): string | undefined {
  const lists = (patterns: unknown): boolean => {
    let member = false;
    for (const pattern of Array.isArray(patterns) ? patterns.map(String) : []) {
      const body = pattern.replace(/^!/, "").replace(/^\.\//, "").replace(/\/$/, "");
      const expression = body.split(/(\*\*\/?|\*)/).map((part) => (part === "**/" ? "(?:.*/)?" : part === "**" ? ".*" : part === "*" ? "[^/]*" : part.replace(/[.+?^${}()|[\]\\]/g, "\\$&"))).join("");
      if (new RegExp(`^${expression}$`).test(folder)) member = !pattern.startsWith("!");
    }
    return member;
  };
  try {
    const { workspaces } = JSON.parse(readText(path.join(directory, "package.json")) ?? "{}") as Manifest;
    if (lists(Array.isArray(workspaces) ? workspaces : workspaces?.packages)) return "package.json";
  } catch {
    // Not a manifest any package manager reads.
  }
  try {
    const parsed = parseYaml(readText(path.join(directory, "pnpm-workspace.yaml")) ?? "{}") as Manifest | null;
    if (lists(parsed?.packages)) return "pnpm-workspace.yaml";
  } catch {
    // As above.
  }
  return undefined;
}

/** Imports, TypeScript settings and packages that name a path above the project's folder. */
export function reachesOutside(files: ReadonlyMap<string, string>, manifest: Manifest): Array<{ file: string; line: number; target: string }> {
  const found: Array<{ file: string; line: number; target: string }> = [];
  const look = (file: string, text: string, pattern: RegExp) => {
    for (const match of text.matchAll(pattern)) {
      if (path.posix.join(path.posix.dirname(file), match[1]).startsWith("../")) found.push({ file, line: lineAt(text, match.index ?? 0), target: match[1] });
    }
  };
  for (const [file, contents] of files) {
    if (/\.[cm]?[jt]sx?$/.test(file)) look(file, withoutComments(contents), /(?:\bfrom\s+|\bimport\s+|\bimport\(\s*|\brequire\(\s*)["'](\.\.?\/[^"'\n]*)["']/g);
    else if (/(^|\/)tsconfig[^/]*\.json$/.test(file)) look(file, withoutComments(contents), /"(\.\.\/[^"\n]*)"/g);
  }
  for (const [name, version] of Object.entries(packageRanges(manifest))) {
    if (/^workspace:/.test(version) || path.posix.normalize(/^(?:file|link|portal):(.*)$/.exec(version)?.[1] ?? ".").startsWith("..")) {
      found.push({ file: "package.json", line: lineAt(files.get("package.json")!, files.get("package.json")!.indexOf(`"${name}"`)), target: `${name} ${version}` });
    }
  }
  return found;
}

/* --------------------------------------------------- versions and variables */

/** A version's number: from the range in package.json, else from npm's lockfile or the installed package. */
export function versionOf(root: string, name: string, range: string, lock: string | undefined): string | undefined {
  const written = /^[\^~>=v\s]*(\d+)(?:\.|$|\s)/.exec(range);
  if (written) return range.replace(/^[^\d]*/, "").split(/\s/)[0];
  try {
    const locked = lock && (JSON.parse(lock) as Manifest).packages?.[`node_modules/${name}`]?.version;
    if (typeof locked === "string") return locked;
    return (JSON.parse(readFileSync(path.join(root, "node_modules", name, "package.json"), "utf8")) as Manifest).version;
  } catch {
    return undefined;
  }
}

export function environmentNames(code: ReadonlyArray<[string, string]>, files: ReadonlyMap<string, string>): string[] {
  const names = new Set<string>();
  for (const [, contents] of code) {
    const source = withoutComments(contents);
    for (const match of source.matchAll(/process\.env(?:\.([A-Za-z_]\w*)|\[\s*["']([A-Za-z_]\w*)["']\s*\])/g)) names.add(match[1] ?? match[2]);
    for (const match of source.matchAll(/\{([^{}]*)\}\s*=\s*process\.env\b/g)) for (const part of match[1].split(",")) if (/^\s*[A-Za-z_]\w*/.test(part)) names.add(/[A-Za-z_]\w*/.exec(part)![0]);
  }
  for (const [file, contents] of files) {
    if (/(^|\/)\.env\.(example|sample|template)$/.test(file)) for (const match of contents.matchAll(/^\s*(?:export\s+)?([A-Za-z_]\w*)\s*=/gm)) names.add(match[1]);
  }
  return [...names].sort();
}

/** Scripts that are not what they were: a host may have the old line itself, and one that runs less, such as test, says so nowhere else. `was` and `is`: package.json then and now, when its folder has another name. */
export async function changedCommands(root: string, state: { startCommit: string }, was = "package.json", is = was): Promise<ChangedCommand[]> {
  const scriptsOf = (text: string) => ((JSON.parse(text) as { scripts?: Record<string, string> }).scripts ?? {});
  const before = git(root, "show", `${state.startCommit}:./${was}`);
  if (!before.ok) return [];
  const now = scriptsOf(await readFile(path.join(root, is), "utf8"));
  return Object.entries(scriptsOf(before.output))
    .filter(([name, command]) => now[name] !== command)
    .map(([name, command]) => ({ name, before: command, after: now[name] ?? null }));
}

/* ------------------------------------------------- adding missing packages */

const IMPORT = /(?:from|import)\s+["']([^"']+)["']/g;
const importsOf = (written: TreeFile) => [...written.contents.toString("utf8").matchAll(IMPORT)].map((match) => match[1]);

/** Files of the project a TypeScript file imports, where "./x.js" is x.ts. */
export function localImports(file: string, written: TreeFile): string[] {
  if (!file.endsWith(".ts")) return [];
  return importsOf(written)
    .filter((specifier) => specifier.startsWith("."))
    .map((specifier) => path.posix.join(path.posix.dirname(file), specifier).replace(/\.js$/, ".ts"));
}

/** Packages it imports. */
export function packageImports(written: TreeFile): string[] {
  return importsOf(written)
    .filter((specifier) => !specifier.startsWith(".") && !specifier.startsWith("node:"))
    .map((specifier) => specifier.split("/").slice(0, specifier.startsWith("@") ? 2 : 1).join("/"));
}

type Packages = Record<string, string>;

/** package.json with what the files import and the project lacks. No entry that is there changes. */
export function withPackages(root: string, tree: Tree, packages: ReadonlySet<string>): Pick<FoundationPlan, "edits" | "dependencies" | "versions"> {
  const text = readFileSync(path.join(root, "package.json"), "utf8");
  const ours = JSON.parse(text) as Record<string, any>;
  const theirs = JSON.parse(tree.get("package.json")!.contents.toString("utf8")) as Record<string, Packages>;
  const declared: Packages = { ...ours.peerDependencies, ...ours.optionalDependencies, ...ours.devDependencies, ...ours.dependencies };
  const dependencies: string[] = [];
  const versions: string[] = [];
  for (const field of ["dependencies", "devDependencies"] as const) {
    const wanted = Object.entries(theirs[field]).filter(([name]) => packages.has(name.replace(/^@types\//, "")) || packages.has(name));
    const missing = wanted.filter(([name]) => !(name in declared));
    for (const [name, version] of wanted) {
      const major = /\d+/.exec(declared[name] ?? "")?.[0];
      if (major && major !== version.split(".")[0]) versions.push(`${name} ${declared[name]} (written for ${version})`);
    }
    if (missing.length === 0) continue;
    const current: Packages = ours[field] ?? {};
    const names = Object.keys(current);
    const sorted = names.every((name, index) => index === 0 || names[index - 1] < name);
    const merged = [...Object.entries(current), ...missing];
    if (sorted) merged.sort(([a], [b]) => (a < b ? -1 : 1));
    ours[field] = Object.fromEntries(merged);
    dependencies.push(...missing.map(([name, version]) => `${name}@${version}`));
  }
  if (dependencies.length === 0) return { edits: new Map(), dependencies, versions };
  const indent = /^\s*\{\s*\n([ \t]+)"/.exec(text)?.[1] ?? "  ";
  return { edits: new Map([["package.json", { contents: Buffer.from(`${JSON.stringify(ours, null, indent)}\n`), executable: false }]]), dependencies: dependencies.sort(), versions };
}
