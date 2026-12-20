import { readFileSync, statSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { isBinaryContent } from "../composer/compose";

/** Folders that are never part of the generated source. */
const SKIPPED_DIRECTORIES = new Set([
  "node_modules",
  ".git",
  ".next",
  "dist",
  "build",
  "coverage",
  ".venv",
  "__pycache__",
  ".astro",
  ".angular",
  ".turbo",
]);

const MAX_TEXT_BYTES = 512 * 1024;

/** A read-only snapshot of a project folder, with POSIX relative paths. */
export interface ProjectSnapshot {
  root: string;
  files: ReadonlySet<string>;
  directories: ReadonlySet<string>;
  /** Text contents, or undefined for missing, binary or very large files. */
  text(relative: string): string | undefined;
  exists(relative: string): boolean;
}

/** Media and font files: never text, and often large, so they are not read. */
const BINARY_EXTENSIONS = /\.(png|jpe?g|webp|avif|gif|ico|bmp|woff2?|ttf|otf|eot|glb|gltf|wasm|pdf|mp3|mp4|webm|wav|ogg|zip|gz)$/i;

export async function scanProject(root: string): Promise<ProjectSnapshot> {
  const files = new Set<string>();
  const directories = new Set<string>();
  const contents = new Map<string, string | undefined>();

  async function walk(relative: string): Promise<void> {
    const entries = await readdir(path.join(root, relative), { withFileTypes: true });
    entries.sort((a, b) => a.name.localeCompare(b.name));
    for (const entry of entries) {
      const child = relative ? `${relative}/${entry.name}` : entry.name;
      if (entry.isDirectory()) {
        if (SKIPPED_DIRECTORIES.has(entry.name)) continue;
        directories.add(child);
        await walk(child);
      } else if (entry.isFile()) {
        files.add(child);
      }
    }
  }
  await walk("");

  // Read on first use; most files are only ever listed.
  const text = (relative: string): string | undefined => {
    const key = normalize(relative);
    if (!files.has(key) || BINARY_EXTENSIONS.test(key)) return undefined;
    if (!contents.has(key)) {
      const file = path.join(root, key);
      let value: string | undefined;
      if (statSync(file).size <= MAX_TEXT_BYTES) {
        const raw = readFileSync(file);
        value = isBinaryContent(raw) ? undefined : raw.toString("utf8");
      }
      contents.set(key, value);
    }
    return contents.get(key);
  };

  return {
    root,
    files,
    directories,
    text,
    exists: (relative) => {
      const key = normalize(relative);
      return files.has(key) || directories.has(key);
    },
  };
}

function normalize(relative: string): string {
  return relative.replace(/^\.\//, "").replace(/\/+$/, "");
}

export function joinPath(directory: string, relative: string): string {
  return directory ? `${directory}/${relative}` : relative;
}

export function readScripts(
  project: ProjectSnapshot,
  directory: string,
): Record<string, string> | undefined {
  const contents = project.text(joinPath(directory, "package.json"));
  if (contents === undefined) return undefined;
  const parsed = JSON.parse(contents) as { scripts?: Record<string, string> };
  return parsed.scripts ?? {};
}

export interface CiStep {
  name?: string;
  run?: string;
  uses?: string;
}

/**
 * Reads the steps of a GitHub Actions workflow. This is a small reader for the
 * workflows Praxis writes (one job, `- name/run/uses` steps, `run: |` blocks),
 * not a general YAML parser.
 */
export function readCiSteps(contents: string | undefined): CiStep[] {
  if (contents === undefined) return [];
  const lines = contents.split("\n");
  const steps: CiStep[] = [];
  let current: CiStep | undefined;
  let stepIndent = -1;
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const start = /^(\s*)- (name|run|uses):\s?(.*)$/.exec(line);
    const field = /^(\s*)(name|run|uses):\s?(.*)$/.exec(line);
    let key: "name" | "run" | "uses" | undefined;
    let value = "";
    let indent = 0;
    if (start) {
      current = {};
      steps.push(current);
      stepIndent = start[1].length + 2;
      [key, value, indent] = [start[2] as typeof key, start[3], stepIndent];
    } else if (field && current && field[1].length === stepIndent) {
      [key, value, indent] = [field[2] as typeof key, field[3], stepIndent];
    } else {
      continue;
    }
    if (!key || !current) continue;
    if (value.trim() === "|" || value.trim() === ">-") {
      const block: string[] = [];
      while (index + 1 < lines.length) {
        const next = lines[index + 1];
        const nextIndent = /^(\s*)/.exec(next)?.[1].length ?? 0;
        if (next.trim() !== "" && nextIndent <= indent) break;
        block.push(next.trim());
        index += 1;
      }
      value = block.filter(Boolean).join("\n");
    }
    current[key] = unquote(value.trim());
  }
  return steps;
}

function unquote(value: string): string {
  return /^".*"$/.test(value) ? value.slice(1, -1) : value;
}

export function readMakeTargets(contents: string | undefined): string[] {
  if (contents === undefined) return [];
  return [...contents.matchAll(/^([a-zA-Z][\w-]*):(?!=)/gm)].map((match) => match[1]);
}

/** Variable names from a .env.example, in file order. */
export function readEnvKeys(contents: string | undefined): string[] {
  if (contents === undefined) return [];
  return contents
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line && !line.startsWith("#") && line.includes("="))
    .map((line) => line.slice(0, line.indexOf("=")));
}

/** Top-level service names of a Compose file, in file order. */
export function readComposeServices(contents: string | undefined): string[] {
  if (contents === undefined) return [];
  const services: string[] = [];
  let inServices = false;
  for (const line of contents.split("\n")) {
    if (/^services:\s*$/.test(line)) {
      inServices = true;
      continue;
    }
    if (/^\S/.test(line)) inServices = false;
    const match = /^ {2}([a-zA-Z0-9_.-]+):\s*$/.exec(line);
    if (inServices && match) services.push(match[1]);
  }
  return services;
}
