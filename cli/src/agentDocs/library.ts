import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import {
  ManifestSelector,
  OutputScope,
  selectionContext,
  selectorFitsStack as fitsStack,
  selectorMatches,
  TemplateManifest,
} from "../composer/manifest";
import { PraxisConfig } from "../config/schema";

const libraries = new Map<string, Promise<Map<string, TemplateManifest>>>();

/**
 * Every manifest in the template library, keyed by module id. The library is
 * read-only while the CLI runs, so it is read once per templates folder.
 */
export function loadLibrary(templatesRoot: string): Promise<Map<string, TemplateManifest>> {
  const key = path.resolve(templatesRoot);
  let library = libraries.get(key);
  if (!library) {
    library = readLibrary(key);
    libraries.set(key, library);
    library.catch(() => libraries.delete(key));
  }
  return library;
}

async function readLibrary(templatesRoot: string): Promise<Map<string, TemplateManifest>> {
  const library = new Map<string, TemplateManifest>();
  const entries = await readdir(templatesRoot, { withFileTypes: true });
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isDirectory()) continue;
    let contents: string;
    try {
      contents = await readFile(path.join(templatesRoot, entry.name, "manifest.json"), "utf8");
    } catch {
      continue;
    }
    const manifest = JSON.parse(contents) as TemplateManifest;
    library.set(manifest.id, manifest);
  }
  return library;
}

/**
 * Where a scope writes in this project, relative to the project root, or
 * undefined when the layout has no such scope. Mirrors the composer.
 */
export function scopeDirectory(scope: OutputScope, config: PraxisConfig): string | undefined {
  if (scope === "root") return "";
  if (config.projectType === "fullstack") return scope;
  const available: OutputScope = config.projectType === "frontend" ? "frontend" : "backend";
  return scope === available ? "" : undefined;
}

/**
 * The composer's selector rule (composer/manifest.ts): does this contribution
 * apply to this exact configuration? The package manager is not considered:
 * the agent files describe a module whichever package manager writes it.
 */
export function selectorApplies(selector: ManifestSelector & { scope?: OutputScope }, config: PraxisConfig): boolean {
  return selectorMatches({ ...selector, packageManager: undefined }, selectionContext(config));
}

/**
 * Could this contribution apply to a project with this stack once a different
 * module set is chosen? Selectors that pick a module choice (database, cache,
 * capability, cloud) are ignored; selectors fixed by the stack (project type,
 * language, framework, stack) must match. The rule lives in composer/manifest.ts.
 */
export function selectorFitsStack(selector: ManifestSelector & { scope?: OutputScope }, config: PraxisConfig): boolean {
  return fitsStack(selector, selectionContext(config));
}
