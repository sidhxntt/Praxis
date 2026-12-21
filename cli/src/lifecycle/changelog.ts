import { readFileSync } from "node:fs";
import path from "node:path";

export interface ChangelogDetection {
  /** Where the file lives: the project root, or the frontend/backend folder of the layout. */
  scope: "root" | "frontend" | "backend";
  file: string;
  /** A regular expression the defective file matches. */
  pattern: string;
}

/**
 * One step of the fix praxiflow doctor --fix applies. A step that deletes or
 * patches a file runs only when the file is as Praxis wrote it: its recorded
 * fingerprint when the project has one, otherwise one of `sha256`, the file as
 * the affected versions wrote it. --force applies it to an edited file too
 * (a patch still needs its `find` text exactly once). json-set only adds a key
 * that is missing, so it never overwrites what the project wrote, and runs on
 * edited files; --force also replaces a different value.
 */
export interface ChangelogRepair {
  scope: "root" | "frontend" | "backend";
  file: string;
  action: "delete" | "patch" | "json-set";
  /** delete and patch: SHA-256 of the file as the affected versions wrote it. */
  sha256?: string[];
  /** patch: text that must occur exactly once, and what replaces it. */
  find?: string;
  replace?: string;
  /** json-set: the path of the key, and its value. */
  key?: string[];
  value?: unknown;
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
  /** What praxiflow doctor --fix does about it, in order. */
  repair?: ChangelogRepair[];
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
      for (const step of entry.repair ?? []) validateRepair(file, module, entry.id, step);
    }
  }
  return parsed as ModuleChangelog;
}

function validateRepair(file: string, module: string, id: string, step: ChangelogRepair): void {
  const where = `${file}: ${module} ${id} repair`;
  if (!["root", "frontend", "backend"].includes(step.scope) || typeof step.file !== "string" || !step.file) {
    throw new Error(`${where} needs a scope (root, frontend or backend) and a file`);
  }
  if (step.sha256 !== undefined && (!Array.isArray(step.sha256) || step.sha256.some((value) => !/^[0-9a-f]{64}$/.test(value)))) {
    throw new Error(`${where}: sha256 must be a list of SHA-256 digests in hexadecimal`);
  }
  if (step.action === "patch") {
    if (typeof step.find !== "string" || !step.find || typeof step.replace !== "string") {
      throw new Error(`${where}: a patch needs a non-empty "find" and a "replace"`);
    }
  } else if (step.action === "json-set") {
    if (!Array.isArray(step.key) || step.key.length === 0 || step.key.some((part) => typeof part !== "string") || step.value === undefined) {
      throw new Error(`${where}: json-set needs a "key" (a list of names) and a "value"`);
    }
  } else if (step.action !== "delete") {
    throw new Error(`${where}: action must be delete, patch or json-set`);
  }
}
