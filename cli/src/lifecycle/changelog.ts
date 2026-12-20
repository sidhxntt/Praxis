import { readFileSync } from "node:fs";
import path from "node:path";

export interface ChangelogDetection {
  /** Where the file lives: the project root, or the frontend/backend folder of the layout. */
  scope: "root" | "frontend" | "backend";
  file: string;
  /** A regular expression the defective file matches. */
  pattern: string;
}

export interface ChangelogEntry {
  id: string;
  severity: "critical" | "high" | "medium" | "low";
  /** The last Praxis version that wrote the defect. */
  affectedThrough: string;
  summary: string;
  fix: string;
  /** All must match for the project to still have the defect. */
  detect?: ChangelogDetection[];
}

export interface ModuleChangelog {
  modules: Record<string, ChangelogEntry[]>;
}

export function changelogPath(): string {
  // src/lifecycle and dist/lifecycle both sit two levels below the package root.
  return path.resolve(__dirname, "../../module-changelog.json");
}

export function loadModuleChangelog(file: string = changelogPath()): ModuleChangelog {
  const parsed = JSON.parse(readFileSync(file, "utf8")) as Partial<ModuleChangelog>;
  if (!parsed.modules || typeof parsed.modules !== "object") {
    throw new Error(`${file} has no "modules" object`);
  }
  for (const [module, entries] of Object.entries(parsed.modules)) {
    if (!Array.isArray(entries)) throw new Error(`${file}: entries for ${module} must be a list`);
    for (const entry of entries) {
      for (const field of ["id", "severity", "affectedThrough", "summary", "fix"] as const) {
        if (typeof entry[field] !== "string") {
          throw new Error(`${file}: an entry for ${module} needs a string "${field}"`);
        }
      }
      for (const detection of entry.detect ?? []) {
        new RegExp(detection.pattern);
      }
    }
  }
  return parsed as ModuleChangelog;
}
