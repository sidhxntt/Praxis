import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";

/**
 * Railway and Render declare a service's variables next to its build and start
 * commands. Their names are known only once every module's environment keys
 * are merged, so the deployment templates leave a marker line where the
 * composer lists the backend's `.env.example` keys after composition.
 *
 * - Railway IaC owns the variables of a service it declares, so every key is
 *   listed with `preserve()`: Railway keeps the value set in its dashboard.
 * - Render prompts for each `sync: false` variable when the Blueprint is created.
 *
 * Keys the template already declares (such as DATABASE_URL wired to a managed
 * database) and PORT, which both platforms set themselves, are skipped.
 */

const RAILWAY_FILE = path.join(".railway", "railway.ts");
const RAILWAY_MARKER = /^( *)\/\/ @praxis:railway-variables\n/m;
const RENDER_FILE = "render.yaml";
const RENDER_MARKER = /^( *)# @praxis:render-variables\n/m;
const PLATFORM_KEYS = new Set(["PORT"]);

export async function applyDeploymentVariables(
  staging: string,
  backendDirectory: string | undefined,
): Promise<void> {
  const keys = backendDirectory === undefined ? [] : await environmentKeys(backendDirectory);
  await rewrite(path.join(staging, RAILWAY_FILE), (contents) => railway(contents, keys));
  await rewrite(path.join(staging, RENDER_FILE), (contents) => render(contents, keys));
}

function railway(contents: string, keys: string[]): string {
  const match = RAILWAY_MARKER.exec(contents);
  if (!match) return contents;
  const declared = new Set([...contents.matchAll(/^\s+([A-Z][A-Z0-9_]*):/gm)].map((item) => item[1]));
  const lines = keys
    .filter((key) => !declared.has(key) && !PLATFORM_KEYS.has(key))
    .map((key) => `${match[1]}${key}: preserve(),\n`);
  let result = contents.replace(RAILWAY_MARKER, () => lines.join(""));
  if (!/\bpreserve\(\)/.test(result)) {
    result = result.replace(/\bpreserve, /, "");
  }
  return result;
}

function render(contents: string, keys: string[]): string {
  const match = RENDER_MARKER.exec(contents);
  if (!match) return contents;
  const indent = match[1];
  const declared = new Set([...contents.matchAll(/- key: ([A-Za-z_][A-Za-z0-9_]*)/g)].map((item) => item[1]));
  const lines = keys
    .filter((key) => !declared.has(key) && !PLATFORM_KEYS.has(key))
    .map((key) => `${indent}- key: ${key}\n${indent}  sync: false\n`);
  if (lines.length === 0 && declared.size === 0) {
    // No variables at all: drop the empty envVars list with its marker.
    return contents.replace(new RegExp(`^ *envVars:\\n${RENDER_MARKER.source.slice(1)}`, "m"), "");
  }
  return contents.replace(RENDER_MARKER, () => lines.join(""));
}

async function environmentKeys(directory: string): Promise<string[]> {
  let contents: string;
  try {
    contents = await readFile(path.join(directory, ".env.example"), "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return [];
    throw error;
  }
  return contents
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith("#") && line.includes("="))
    .map((line) => line.slice(0, line.indexOf("=")));
}

async function rewrite(file: string, transform: (contents: string) => string): Promise<void> {
  let contents: string;
  try {
    contents = await readFile(file, "utf8");
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return;
    throw error;
  }
  const next = transform(contents);
  if (next !== contents) await writeFile(file, next);
}
