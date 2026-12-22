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
 *
 * A worker or scheduler service (background-jobs, scheduled-jobs) has a
 * second marker: it gets every variable the backend has, as a reference to
 * the backend's value (Railway: backend.env.<KEY>; Render: fromService with
 * envVarKey), so each value is entered once.
 */

const RAILWAY_FILE = path.join(".railway", "railway.ts");
const RAILWAY_MARKER = /^( *)\/\/ @praxis:railway-variables\n/m;
const RAILWAY_SHARED_MARKER = /^( *)\/\/ @praxis:railway-shared-variables\n/gm;
const RENDER_FILE = "render.yaml";
const RENDER_MARKER = /^( *)# @praxis:render-variables\n/m;
const RENDER_SHARED_MARKER = /^( *)# @praxis:render-shared-variables\n/gm;
/** Anchors for more services; they stay out of the files Praxis writes. */
const SERVICE_ANCHORS = /^ *(?:\/\/|#) @praxis:(?:railway-resources|railway-services|railway-resource-list|render-services)\n?/gm;
const PLATFORM_KEYS = new Set(["PORT"]);
// render.yaml sets NODE_ENV=production in the start command only, so the build still
// installs development dependencies; a dashboard value would reach the build too.
const RENDER_START_KEYS = new Set(["NODE_ENV"]);

export async function applyDeploymentVariables(
  staging: string,
  backendDirectory: string | undefined,
): Promise<void> {
  const keys = backendDirectory === undefined ? [] : await environmentKeys(backendDirectory);
  await rewrite(path.join(staging, RAILWAY_FILE), (contents) => railway(contents, keys));
  await rewrite(path.join(staging, RENDER_FILE), (contents) => render(contents, keys));
}

/** Keys a block (from its opening line to `end`) declares itself. */
function declaredBefore(contents: string, end: number, opening: RegExp): Set<string> {
  const start = [...contents.slice(0, end).matchAll(opening)].at(-1)?.index ?? 0;
  return new Set([...contents.slice(start, end).matchAll(/^\s+(?:- key: )?([A-Z][A-Z0-9_]*):?/gm)].map((item) => item[1]));
}

function railway(contents: string, keys: string[]): string {
  const match = RAILWAY_MARKER.exec(contents);
  if (!match) return contents;
  const declared = new Set([...contents.matchAll(/^\s+([A-Z][A-Z0-9_]*):/gm)].map((item) => item[1]));
  const lines = keys
    .filter((key) => !declared.has(key) && !PLATFORM_KEYS.has(key))
    .map((key) => `${match[1]}${key}: preserve(),\n`);
  // The backend's own keys, set by the template (RAILPACK_NODE_NPM_INSTALL), are shared too.
  const backendKeys = [...new Set([...declared, ...keys])].filter((key) => !PLATFORM_KEYS.has(key));
  let result = contents.replace(RAILWAY_SHARED_MARKER, (_line, indent: string, offset: number) => {
    const own = declaredBefore(contents, offset, /^ *env: \{$/gm);
    return backendKeys.filter((key) => !own.has(key)).map((key) => `${indent}${key}: backend.env.${key},\n`).join("");
  });
  result = result.replace(RAILWAY_MARKER, () => lines.join(""));
  result = result.replace(SERVICE_ANCHORS, "");
  if (!/\bpreserve\(\)/.test(result)) {
    result = result.replace(/\bpreserve, /, "");
  }
  return result;
}

function render(contents: string, keys: string[]): string {
  const match = RENDER_MARKER.exec(contents);
  if (!match) return contents;
  const indent = match[1];
  const webStart = contents.indexOf("  - type: web");
  const webEnd = contents.indexOf("\n  - type: ", webStart + 1);
  const web = contents.slice(webStart, webEnd < 0 ? undefined : webEnd);
  const declared = new Set([...web.matchAll(/- key: ([A-Za-z_][A-Za-z0-9_]*)/g)].map((item) => item[1]));
  const lines = keys
    .filter((key) => !declared.has(key) && !PLATFORM_KEYS.has(key) && !RENDER_START_KEYS.has(key))
    .map((key) => `${indent}- key: ${key}\n${indent}  sync: false\n`);
  const backend = /^ {4}name: (\S+)$/m.exec(web)?.[1];
  const backendKeys = [...new Set([...declared, ...keys])].filter((key) => !PLATFORM_KEYS.has(key) && !RENDER_START_KEYS.has(key));
  let result = contents.replace(RENDER_SHARED_MARKER, (_line, shared: string, offset: number) => {
    const own = declaredBefore(contents, offset, /^ {4}envVars:$/gm);
    return backendKeys
      .filter((key) => !own.has(key))
      .map((key) => `${shared}- key: ${key}\n${shared}  fromService:\n${shared}    type: web\n${shared}    name: ${backend}\n${shared}    envVarKey: ${key}\n`)
      .join("");
  });
  result = result.replace(SERVICE_ANCHORS, "");
  if (lines.length === 0 && declared.size === 0) {
    // No variables at all: drop the empty envVars list with its marker.
    return result.replace(new RegExp(`^ *envVars:\\n${RENDER_MARKER.source.slice(1)}`, "m"), "");
  }
  return result.replace(RENDER_MARKER, () => lines.join(""));
}

const BUILD_ARGUMENT_MARKER = /^( *)# @praxis:build-args\n/m;
/** Variables a frontend build inlines into the bundle: public by definition, needed at build time. */
const PUBLIC_BUILD_KEY = /^(NEXT_PUBLIC_|VITE_|PUBLIC_)[A-Z0-9_]+$/;

/**
 * A frontend image is built, not run, with its public variables: Next.js, Vite
 * and Astro inline NEXT_PUBLIC_*, VITE_* and PUBLIC_* when they build, and the
 * build context leaves every .env out. The frontend's Dockerfile.frontend and
 * its Compose service leave a marker line where the composer lists those keys
 * from the frontend's `.env.example`: an ARG each in the Dockerfile, and an
 * entry each under the service's build args, which Compose takes from the
 * environment or a .env beside docker-compose.yml. A key with a value in
 * .env.example (the local API or platform URL) defaults to that value, so the
 * local stack builds as generated; a blank one stays required, and the
 * frontend's build check (public-env.mjs) names it when it is unset. Without
 * keys the markers go.
 */
export async function applyBuildArguments(staging: string, frontendDirectory: string | undefined): Promise<void> {
  if (frontendDirectory === undefined) return;
  const entries = (await environmentEntries(frontendDirectory)).filter(([key]) => PUBLIC_BUILD_KEY.test(key));
  const keys = entries.map(([key]) => key);
  await rewrite(path.join(frontendDirectory, "Dockerfile.frontend"), (contents) =>
    contents.replace(BUILD_ARGUMENT_MARKER, (_line, indent: string) => keys.length
      ? `${indent}# Public settings the build inlines (from .env.example); docker-compose.yml passes them.\n${keys.map((key) => `${indent}ARG ${key}\n`).join("")}`
      : ""));
  await rewrite(path.join(staging, "docker-compose.yml"), (contents) =>
    contents.replace(BUILD_ARGUMENT_MARKER, (_line, indent: string) =>
      entries.length
        ? `${indent}args:\n${entries.map(([key, value]) => `${indent}  - ${value ? `${key}=\${${key}:-${value}}` : key}\n`).join("")}`
        : ""));
}

async function environmentKeys(directory: string): Promise<string[]> {
  return (await environmentEntries(directory)).map(([key]) => key);
}

/** The `.env.example` keys with their example values, in file order. */
async function environmentEntries(directory: string): Promise<Array<[string, string]>> {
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
    .map((line): [string, string] => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1).trim()]);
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
