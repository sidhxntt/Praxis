import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import {
  ManifestSelector,
  OutputScope,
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

/** The composer's selector rule: does this contribution apply to this exact configuration? */
export function selectorApplies(selector: ManifestSelector, config: PraxisConfig): boolean {
  if (selector.projectType && selector.projectType !== config.projectType) return false;
  if (config.projectType === "pro-backend") {
    return !selector.language
      && !selector.framework
      && !selector.cache
      && !selector.database
      && (!selector.proStack || selector.proStack === config.pro.stack)
      && (!selector.capability || config.pro.resolvedCapabilities.includes(selector.capability))
      && (!selector.cloud || selector.cloud === config.pro.cloud);
  }
  return (!selector.language || selector.language === config.language)
    && (!selector.framework || selector.framework === config.frontend?.framework)
    && (!selector.cache || selector.cache === config.backend?.cache)
    && (!selector.database || selector.database === config.backend?.database)
    && !selector.proStack
    && !selector.capability
    && !selector.cloud;
}

/**
 * Could this contribution apply to a project with this stack once a different
 * module set is chosen? Selectors that pick a module choice (database, cache,
 * capability, cloud) are ignored; selectors fixed by the stack (project type,
 * language, framework, Pro stack) must match.
 */
export function selectorFitsStack(selector: ManifestSelector, config: PraxisConfig): boolean {
  if (selector.projectType && selector.projectType !== config.projectType) return false;
  if (config.projectType === "pro-backend") {
    return !selector.language
      && !selector.framework
      && !selector.cache
      && !selector.database
      && (!selector.proStack || selector.proStack === config.pro.stack);
  }
  return (!selector.language || selector.language === config.language)
    && (!selector.framework || selector.framework === config.frontend?.framework)
    && !selector.proStack
    && !selector.capability
    && !selector.cloud;
}
