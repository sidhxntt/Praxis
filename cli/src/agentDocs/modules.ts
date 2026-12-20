import { readdir } from "node:fs/promises";
import path from "node:path";
import { ManifestSelector, OutputScope, TemplateManifest } from "../composer/manifest";
import { PraxisConfig } from "../config/schema";
import { scopeDirectory, selectorApplies } from "./library";
import { ProjectSnapshot } from "./project";

export interface ModuleContribution {
  id: string;
  files: string[];
  dependencies: string[];
  devDependencies: string[];
  scripts: string[];
  env: string[];
  patched: Array<{ file: string; anchors: string[] }>;
}

const DOTFILE_RENAMES: Readonly<Record<string, string>> = {
  gitignore: ".gitignore",
  gitattributes: ".gitattributes",
};

/** What each composed module wrote into the project, read from its manifest. */
export async function describeModules(
  modules: readonly string[],
  library: ReadonlyMap<string, TemplateManifest>,
  templatesRoot: string,
  config: PraxisConfig,
  project: ProjectSnapshot,
): Promise<ModuleContribution[]> {
  const result: ModuleContribution[] = [];
  for (const id of modules) {
    const manifest = library.get(id);
    if (!manifest) continue;
    const files = new Set<string>();
    for (const overlay of manifest.overlays ?? []) {
      if (!selectorApplies(overlay, config)) continue;
      const directory = scopeDirectory(overlay.scope, config);
      if (directory === undefined) continue;
      for (const relative of await listFiles(path.join(templatesRoot, id, overlay.source))) {
        const renamed = relative
          .split("/")
          .map((part) => DOTFILE_RENAMES[part] ?? part.split("{{projectName}}").join(config.name))
          .join("/");
        const output = path.posix.join(directory || ".", overlay.target ?? ".", renamed);
        if (project.files.has(output)) files.add(output);
      }
    }
    const applies = (item: ManifestSelector & { scope: OutputScope }) =>
      selectorApplies(item, config) && scopeDirectory(item.scope, config) !== undefined;
    const packages = (manifest.packages ?? []).filter(applies);
    const patched = new Map<string, Set<string>>();
    for (const patch of (manifest.patches ?? []).filter(applies)) {
      const file = path.posix.join(scopeDirectory(patch.scope, config) || ".", patch.file);
      const anchors = patched.get(file) ?? new Set<string>();
      for (const match of patch.find.matchAll(/@praxis:([a-z0-9-]+)/g)) anchors.add(match[1]);
      patched.set(file, anchors);
    }
    result.push({
      id,
      files: [...files].sort(),
      dependencies: unique(packages.flatMap((item) => Object.keys(item.dependencies ?? {}))),
      devDependencies: unique(packages.flatMap((item) => Object.keys(item.devDependencies ?? {}))),
      scripts: unique(packages.flatMap((item) => Object.keys(item.scripts ?? {}))),
      env: unique((manifest.env ?? []).filter(applies).flatMap((item) =>
        item.keys.map((key) => key.split("=")[0]))),
      patched: [...patched.entries()]
        .filter(([file]) => project.files.has(file))
        .map(([file, anchors]) => ({ file, anchors: [...anchors].sort() }))
        .sort((a, b) => a.file.localeCompare(b.file)),
    });
  }
  return result;
}

function unique(values: string[]): string[] {
  return [...new Set(values)].sort();
}

const listings = new Map<string, Promise<string[]>>();

/** Files below a template overlay folder; cached because templates are read-only. */
function listFiles(directory: string): Promise<string[]> {
  let listing = listings.get(directory);
  if (!listing) {
    listing = walkFiles(directory);
    listings.set(directory, listing);
  }
  return listing;
}

async function walkFiles(directory: string, prefix = ""): Promise<string[]> {
  let entries;
  try {
    entries = await readdir(directory, { withFileTypes: true });
  } catch {
    return [];
  }
  const files: string[] = [];
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) files.push(...await walkFiles(path.join(directory, entry.name), relative));
    else if (entry.isFile()) files.push(relative);
  }
  return files;
}

export interface PathSummary {
  path: string;
  /** Set when `path` is a folder standing for several files. */
  count?: number;
}

/**
 * Shortens a file list for display: up to `limit` files are listed; beyond
 * that, files that share a folder are shown as that folder with a count
 * (grouped two levels deep when there are still too many entries).
 */
export function summarizePaths(files: readonly string[], limit = 6): PathSummary[] {
  if (files.length <= limit) return files.map((file) => ({ path: file }));
  const summarize = (depth: number): PathSummary[] => {
    const groups = new Map<string, string[]>();
    for (const file of files) {
      const parts = file.split("/");
      const key = parts.length <= 1 ? "" : parts.slice(0, Math.min(depth, parts.length - 1)).join("/");
      groups.set(key, [...(groups.get(key) ?? []), file]);
    }
    return [...groups.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .flatMap(([key, members]) =>
        key === "" || members.length === 1
          ? members.map((file) => ({ path: file }))
          : [{ path: key, count: members.length }]);
  };
  const detailed = summarize(Number.POSITIVE_INFINITY);
  return detailed.length > limit * 2 ? summarize(2) : detailed;
}
