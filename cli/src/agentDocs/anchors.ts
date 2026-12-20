import path from "node:path";
import { TemplateManifest } from "../composer/manifest";
import { PraxisConfig } from "../config/schema";
import { ANCHOR_PURPOSES } from "./knowledge";
import { scopeDirectory, selectorFitsStack } from "./library";
import { ProjectSnapshot } from "./project";

export interface AnchorUse {
  /** Anchor name without the `@praxis:` prefix. */
  name: string;
  file: string;
  line: number;
  purpose: string;
  /** Modules whose patches target this anchor in this file, for this stack. */
  patchedBy: string[];
}

const ANCHOR = /@praxis:([a-z0-9][a-z0-9-]*)/g;

/** The files this module writes; they quote anchors but are not anchors. */
export const AGENT_FILES: ReadonlySet<string> = new Set(["AGENTS.md", "ARCHITECTURE.md", "CLAUDE.md"]);

/**
 * Finds every `@praxis:` anchor left in the project and works out whether it
 * is load-bearing: whether any module in the template library (selected or
 * not) patches that anchor in that file for a project of this stack.
 */
export function findAnchors(
  project: ProjectSnapshot,
  config: PraxisConfig,
  library: ReadonlyMap<string, TemplateManifest>,
): AnchorUse[] {
  const targets = patchTargets(config, library);
  const uses: AnchorUse[] = [];
  for (const file of [...project.files].sort()) {
    if (AGENT_FILES.has(file)) continue;
    const contents = project.text(file);
    if (contents === undefined || !contents.includes("@praxis:")) continue;
    contents.split("\n").forEach((text, index) => {
      for (const match of text.matchAll(ANCHOR)) {
        const name = match[1];
        uses.push({
          name,
          file,
          line: index + 1,
          purpose: ANCHOR_PURPOSES[name] ?? "Insertion point for Praxis modules",
          patchedBy: [...(targets.get(`${file}\0${name}`) ?? [])].sort(),
        });
      }
    });
  }
  return uses;
}

function patchTargets(
  config: PraxisConfig,
  library: ReadonlyMap<string, TemplateManifest>,
): Map<string, Set<string>> {
  const targets = new Map<string, Set<string>>();
  for (const manifest of library.values()) {
    for (const patch of manifest.patches ?? []) {
      if (!selectorFitsStack(patch, config)) continue;
      const directory = scopeDirectory(patch.scope, config);
      if (directory === undefined) continue;
      const file = path.posix.join(directory || ".", patch.file);
      for (const match of patch.find.matchAll(ANCHOR)) {
        const key = `${file}\0${match[1]}`;
        const owners = targets.get(key) ?? new Set<string>();
        owners.add(manifest.id);
        targets.set(key, owners);
      }
    }
  }
  return targets;
}
