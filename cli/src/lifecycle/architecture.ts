import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import {
  ARCHITECTURE_RECORD_FILE,
  ArchitectureRecord,
  compareFindings,
  Finding,
  parseArchitectureRecord,
  runArchitectureChecks,
} from "../foundation";
import { apiPrefixOf, backendRelative, featureForPath, projectPath } from "../foundation/model";
import { matchesAnyGlob } from "../foundation/glob";
import { parseYaml } from "./client/yaml";

/**
 * `praxiflow doctor --architecture` (spec 10.4): reads the project's
 * praxis.architecture.json and its files from disk, then runs the
 * foundation's architecture checks (environment reads outside config,
 * modules without a public entry or a test, missing anchors, files outside
 * the layers) and, on Express, the OpenAPI route check: every route the
 * router serves is in openapi/openapi.yaml and every operation there is
 * served. Every finding names the file, the line (null when the finding is
 * about a whole file), the rule and the fix.
 */

export const ROUTE_RULES = {
  undocumented: "openapi-route-undocumented",
  unserved: "openapi-route-unserved",
  moduleNotMounted: "module-not-mounted",
  prefixMismatch: "api-prefix-mismatch",
} as const;

export interface ArchitectureCheck {
  /** checked: the record was read and the checks ran; missing: there is no record; invalid: it could not be read. */
  status: "checked" | "missing" | "invalid";
  /** Why the record could not be read, when status is invalid. */
  reason?: string;
  findings: Finding[];
}

/** Folders never read: dependencies, build output, caches and version control. */
const SKIPPED_DIRECTORIES = new Set([
  "node_modules", ".git", "dist", "build", "coverage", ".next", ".nuxt", ".astro", ".angular", ".svelte-kit",
  ".turbo", ".cache", ".venv", "venv", "__pycache__", ".pytest_cache", ".mypy_cache", ".ruff_cache", "vendor", "tmp",
]);

/** Text files the checks read (sources, contracts, anchors, configs). */
const TEXT_FILE = /\.(?:[cm]?[jt]sx?|py|go|sql|toml|ya?ml|json|prisma|vue|astro|svelte|html|cfg|ini|mod)$/;
const MAX_FILE_BYTES = 1024 * 1024;

/** Every text file in the project, by project-relative POSIX path. */
export async function readProjectFiles(root: string): Promise<Map<string, string>> {
  const files = new Map<string, string>();
  async function walk(directory: string, relative: string): Promise<void> {
    let entries;
    try {
      entries = await readdir(directory, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      const child = relative ? `${relative}/${entry.name}` : entry.name;
      const absolute = path.join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!SKIPPED_DIRECTORIES.has(entry.name)) await walk(absolute, child);
        continue;
      }
      if (!entry.isFile() || !TEXT_FILE.test(entry.name)) continue;
      try {
        if ((await stat(absolute)).size > MAX_FILE_BYTES) continue;
        files.set(child, await readFile(absolute, "utf8"));
      } catch {
        // A file that disappears while reading is simply not checked.
      }
    }
  }
  await walk(root, "");
  return files;
}

/** Reads the record and runs every architecture check that applies to it. */
export async function runArchitectureCheck(root: string): Promise<ArchitectureCheck> {
  let raw: string;
  try {
    raw = await readFile(path.join(root, ARCHITECTURE_RECORD_FILE), "utf8");
  } catch {
    return { status: "missing", findings: [] };
  }
  let record: ArchitectureRecord;
  try {
    record = parseArchitectureRecord(JSON.parse(raw));
  } catch (error) {
    return { status: "invalid", reason: error instanceof Error ? error.message : String(error), findings: [] };
  }
  const files = await readProjectFiles(root);
  const findings = [...runArchitectureChecks(record, files), ...checkOpenApiRoutes(record, files)].sort(compareFindings);
  return { status: "checked", findings };
}

// ---------------------------------------------------------------------------
// OpenAPI routes against the router (Express)
// ---------------------------------------------------------------------------

const HTTP_METHODS = ["get", "put", "post", "delete", "options", "head", "patch", "trace"] as const;

interface Route {
  method: string;
  path: string;
  file: string;
  line: number | null;
}

const key = (route: { method: string; path: string }) => `${route.method.toUpperCase()} ${route.path}`;

function lineAt(text: string, index: number): number {
  let line = 1;
  for (let i = 0; i < index; i += 1) if (text.charCodeAt(i) === 10) line += 1;
  return line;
}

/** Blanks comments so commented-out code is not read as routes. String contents are kept. */
function stripComments(source: string): string {
  let out = "";
  let i = 0;
  while (i < source.length) {
    const char = source[i];
    const next = source[i + 1];
    if (char === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") {
        out += " ";
        i += 1;
      }
    } else if (char === "/" && next === "*") {
      const end = source.indexOf("*/", i + 2);
      const stop = end === -1 ? source.length : end + 2;
      out += source.slice(i, stop).replace(/[^\n]/g, " ");
      i = stop;
    } else if (char === '"' || char === "'" || char === "`") {
      let j = i + 1;
      while (j < source.length && source[j] !== char) j += source[j] === "\\" ? 2 : 1;
      out += source.slice(i, j + 1);
      i = j + 1;
    } else {
      out += char;
      i += 1;
    }
  }
  return out;
}

const STRING = String.raw`(?:"([^"\n]*)"|'([^'\n]*)'|\x60([^\x60$\n]*)\x60)`;
const stringValue = (match: RegExpExecArray, first: number) => match[first] ?? match[first + 1] ?? match[first + 2];

/** Resolves a route argument: a string literal, a constant, or `OBJECT.key` of an object literal in the same file. */
function resolvePath(argument: string, source: string): string | undefined {
  const literal = new RegExp(`^${STRING}$`).exec(argument.trim());
  if (literal) return stringValue(literal, 1);
  const member = /^([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)$/.exec(argument.trim());
  if (member) {
    const object = new RegExp(String.raw`\b${member[1]}\s*(?::[^=]+)?=\s*\{([^}]*)\}`).exec(source);
    if (!object) return undefined;
    const property = new RegExp(String.raw`(?:^|[\s,{])["']?${member[2]}["']?\s*:\s*${STRING}`).exec(object[1]);
    return property ? stringValue(property, 1) : undefined;
  }
  const constant = /^([A-Za-z_$][\w$]*)$/.exec(argument.trim());
  if (constant) {
    const declaration = new RegExp(String.raw`\bconst\s+${constant[1]}\s*(?::[^=]+)?=\s*${STRING}`).exec(source);
    return declaration ? stringValue(declaration, 1) : undefined;
  }
  return undefined;
}

/** Express path syntax to OpenAPI's: `:id` becomes `{id}`. */
function openApiPath(expressPath: string): string {
  return expressPath.replace(/:(\w+)/g, "{$1}");
}

function joinPaths(...parts: string[]): string {
  const joined = parts.filter((part) => part && part !== "/").join("").replace(/\/{2,}/g, "/");
  return joined || "/";
}

/** `<router>.<method>(<path>, ...)` calls in one file. */
function routeCalls(file: string, source: string): Route[] {
  const code = stripComments(source);
  const calls = new RegExp(String.raw`\.(${HTTP_METHODS.join("|")})\(\s*([^,()]+?)\s*,`, "g");
  const routes: Route[] = [];
  for (const match of code.matchAll(calls)) {
    const resolved = resolvePath(match[2], code);
    if (resolved === undefined || !resolved.startsWith("/")) continue;
    routes.push({ method: match[1], path: resolved, file, line: lineAt(code, match.index ?? 0) });
  }
  return routes;
}

const recordedPrefix = (record: ArchitectureRecord): string => apiPrefixOf(record.architecture === "server" ? record : undefined);

/** The API prefix the composition root mounts the API router under (src/app.ts), with its line; the record's when it cannot be read. */
function mountedPrefix(record: ArchitectureRecord, files: ReadonlyMap<string, string>): { prefix: string; line?: number } {
  const source = files.get(projectPath(record, "src/app.ts"));
  if (source) {
    const code = stripComments(source);
    const mount = /\.use\(\s*([^,()]+?)\s*,\s*createApiRouter\s*\(/.exec(code);
    const resolved = mount ? resolvePath(mount[1], code) : undefined;
    if (resolved !== undefined) return { prefix: resolved === "/" ? "" : resolved, line: lineAt(code, mount!.index) };
  }
  return { prefix: recordedPrefix(record) };
}

interface Mounts {
  /** Mount path of each feature the router imports, by feature name. */
  byFeature: Map<string, string>;
}

/** Which features src/http/router.ts imports from their public entry and mounts, and where. */
function featureMounts(record: ArchitectureRecord, files: ReadonlyMap<string, string>): Mounts {
  const byFeature = new Map<string, string>();
  const source = files.get(projectPath(record, "src/http/router.ts"));
  if (!source) return { byFeature };
  const code = stripComments(source);
  const factories = new Map<string, string>();
  const imports = /import\s*\{([^}]*)\}\s*from\s*["']\.\.\/modules\/([^/"']+)\/index(?:\.[cm]?[jt]s)?["']/g;
  for (const match of code.matchAll(imports)) {
    for (const part of match[1].split(",")) {
      const local = part.replace(/^\s*type\s+/, "").split(/\s+as\s+/).pop()?.trim();
      if (local) factories.set(local, match[2]);
    }
  }
  const uses = new RegExp(String.raw`\.use\(\s*(?:${STRING}\s*,\s*)?([A-Za-z_$][\w$]*)\s*\(`, "g");
  for (const match of code.matchAll(uses)) {
    const feature = factories.get(match[4]);
    if (feature && !byFeature.has(feature)) byFeature.set(feature, stringValue(match, 1) ?? "");
  }
  return { byFeature };
}

/** Every route the Express app serves, from the sources (health and other http routes, then mounted modules). */
export function expressRoutes(record: ArchitectureRecord, files: ReadonlyMap<string, string>): { routes: Route[]; unmounted: Map<string, Route[]> } {
  const { prefix } = mountedPrefix(record, files);
  const { byFeature } = featureMounts(record, files);
  const routes: Route[] = [];
  const unmounted = new Map<string, Route[]>();
  const http = `${projectPath(record, "src/http")}/`;
  const router = projectPath(record, "src/http/router.ts");
  for (const [file, source] of [...files].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (!/\.[cm]?ts$/.test(file) || file.endsWith(".d.ts")) continue;
    const relative = backendRelative(record, file);
    if (!relative) continue;
    if (matchesAnyGlob(relative, record.tests) || matchesAnyGlob(relative, record.sources.exclude)) continue;
    const feature = featureForPath(record, relative);
    if (feature) {
      const found = routeCalls(file, source);
      if (found.length === 0) continue;
      const mount = byFeature.get(feature.name);
      if (mount === undefined) {
        unmounted.set(feature.name, [...(unmounted.get(feature.name) ?? []), ...found]);
        continue;
      }
      for (const route of found) routes.push({ ...route, path: openApiPath(joinPaths(prefix, mount, route.path)) });
      continue;
    }
    // Routes outside the modules (the health probes, the realtime capability's /ws/v1/rooms,
    // prometheus's GET /metrics) are registered on routers the app mounts at its root, so a path
    // from the root is served as written.
    if (file.startsWith(http) && file !== router) {
      for (const route of routeCalls(file, source)) {
        const absolute = route.path.startsWith("/") ? route.path : joinPaths(prefix, route.path);
        routes.push({ ...route, path: openApiPath(absolute) });
      }
    }
  }
  return { routes, unmounted };
}

/** Each "METHOD /path" the OpenAPI document describes, with the line of its operation. */
export function describedOperations(file: string, source: string): Route[] {
  let document: unknown;
  try {
    document = file.endsWith(".json") ? JSON.parse(source) : parseYaml(source);
  } catch {
    return [];
  }
  const paths = (document as { paths?: Record<string, Record<string, unknown>> } | null)?.paths;
  if (!paths || typeof paths !== "object") return [];
  const lines = source.split(/\r?\n/);
  const pathLine = (route: string): number | undefined => {
    const escaped = route.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const index = lines.findIndex((line) => new RegExp(`^\\s*["']?${escaped}["']?\\s*:`).test(line));
    return index === -1 ? undefined : index;
  };
  const operations: Route[] = [];
  for (const [route, item] of Object.entries(paths)) {
    if (!item || typeof item !== "object") continue;
    const start = pathLine(route);
    for (const method of Object.keys(item)) {
      if (!(HTTP_METHODS as readonly string[]).includes(method)) continue;
      let line: number | null = start === undefined ? null : start + 1;
      if (start !== undefined) {
        const indent = /^\s*/.exec(lines[start])![0].length;
        for (let i = start + 1; i < lines.length; i += 1) {
          const text = lines[i];
          if (text.trim() === "" || /^\s*#/.test(text)) continue;
          const current = /^\s*/.exec(text)![0].length;
          if (current <= indent) break;
          if (new RegExp(`^\\s*["']?${method}["']?\\s*:`).test(text)) {
            line = i + 1;
            break;
          }
        }
      }
      operations.push({ method, path: route, file, line });
    }
  }
  return operations;
}

// ---------------------------------------------------------------------------
// The Gin router, read statically
// ---------------------------------------------------------------------------

const GIN_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

/** Blanks Go comments (// and block comments), keeping string literals and line numbers. */
function stripGoComments(source: string): string {
  return stripComments(source.replace(/`[^`]*`/g, (raw) => raw.replace(/[^\n]/g, " ")));
}

/** String constants of a Go package (const Name = "value"), from every file in its folder. */
function goConstants(files: ReadonlyMap<string, string>, folder: string): Map<string, string> {
  const constants = new Map<string, string>();
  for (const [file, source] of files) {
    if (!file.endsWith(".go") || file.endsWith("_test.go") || path.posix.dirname(file) !== folder) continue;
    for (const match of stripGoComments(source).matchAll(/\b([A-Z_a-z][\w]*)\s*=\s*"([^"\n]*)"/g)) constants.set(match[1], match[2]);
  }
  return constants;
}

/** `<group>.<METHOD>(<path>, ...)` registrations in one Go file, resolved against the package's constants. */
function ginRouteCalls(file: string, source: string, constants: Map<string, string>): Route[] {
  const code = stripGoComments(source);
  const calls = new RegExp(String.raw`\.(${GIN_METHODS.join("|")})\(\s*(?:"([^"\n]*)"|([A-Za-z_][\w]*))\s*,`, "g");
  const routes: Route[] = [];
  for (const match of code.matchAll(calls)) {
    const resolved = match[2] ?? constants.get(match[3]);
    if (resolved === undefined || !resolved.startsWith("/")) continue;
    routes.push({ method: match[1].toLowerCase(), path: resolved, file, line: lineAt(code, match.index ?? 0) });
  }
  return routes;
}

/** Gin path syntax to OpenAPI's: `:id` becomes `{id}`, `*path` becomes `{path}`. */
function ginOpenApiPath(ginPath: string): string {
  return ginPath.replace(/[:*](\w+)/g, "{$1}");
}

/**
 * Every route the Gin API serves, from the sources: the probes and capability
 * routes the http layer registers on the engine (at the root), and each module's
 * routes, under the API prefix when cmd/api/routes.go mounts it with Register(api, ...)
 * and at the root with Register(engine, ...). A module with routes that is never
 * mounted is reported apart.
 */
export function ginRoutes(record: ArchitectureRecord, files: ReadonlyMap<string, string>): { routes: Route[]; unmounted: Map<string, Route[]> } {
  const routes: Route[] = [];
  const unmounted = new Map<string, Route[]>();
  const routesFile = projectPath(record, "cmd/api/routes.go");
  const mounts = new Map<string, string>();
  const registration = files.get(routesFile);
  if (registration) {
    for (const match of stripGoComments(registration).matchAll(/\b([a-z_][a-z0-9_]*)\.Register\(\s*(api|engine)\b/g)) {
      mounts.set(match[1], match[2] === "api" ? recordedPrefix(record) : "");
    }
  }
  const httpFolder = projectPath(record, "internal/http");
  for (const [file, source] of [...files].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))) {
    if (!file.endsWith(".go") || file.endsWith("_test.go")) continue;
    const relative = backendRelative(record, file);
    if (!relative || matchesAnyGlob(relative, record.sources.exclude)) continue;
    const folder = path.posix.dirname(file);
    const feature = featureForPath(record, relative);
    if (feature) {
      const found = ginRouteCalls(file, source, goConstants(files, folder));
      if (found.length === 0) continue;
      const mount = mounts.get(feature.name);
      if (mount === undefined) {
        unmounted.set(feature.name, [...(unmounted.get(feature.name) ?? []), ...found]);
        continue;
      }
      for (const route of found) routes.push({ ...route, path: ginOpenApiPath(joinPaths(mount, route.path)) });
      continue;
    }
    if (folder === httpFolder) {
      for (const route of ginRouteCalls(file, source, goConstants(files, folder))) routes.push({ ...route, path: ginOpenApiPath(route.path) });
    }
  }
  return { routes, unmounted };
}

/**
 * Every route in the router is in the OpenAPI document and every operation
 * in the document is served (spec 5.1 rule 5): Express from its routers,
 * Gin from its Register calls. Django gets its reader with its restructure.
 */
export function checkOpenApiRoutes(record: ArchitectureRecord, files: ReadonlyMap<string, string>): Finding[] {
  if (record.architecture !== "server" || (record.stack !== "express" && record.stack !== "gin")) return [];
  const gin = record.stack === "gin";
  const contract = record.contracts.openapi;
  if (!contract) return [];
  const documentFile = projectPath(record, contract);
  const document = files.get(documentFile);
  if (document === undefined) {
    return [{
      file: documentFile,
      line: null,
      rule: ROUTE_RULES.unserved,
      severity: "error",
      message: `${documentFile}, the OpenAPI contract named in ${ARCHITECTURE_RECORD_FILE}, is missing.`,
      fix: `Restore it from version control (git checkout -- ${documentFile}), or correct contracts.openapi in ${ARCHITECTURE_RECORD_FILE}.`,
    }];
  }
  const described = describedOperations(documentFile, document);
  const { routes, unmounted } = gin ? ginRoutes(record, files) : expressRoutes(record, files);
  const served = new Map<string, Route>();
  for (const route of routes) if (!served.has(key(route))) served.set(key(route), route);
  const documented = new Set(described.map(key));
  const findings: Finding[] = [];
  const mounted = gin ? undefined : mountedPrefix(record, files);
  if (mounted?.line !== undefined && mounted.prefix !== recordedPrefix(record)) {
    const app = projectPath(record, "src/app.ts");
    findings.push({
      file: app,
      line: mounted.line,
      rule: ROUTE_RULES.prefixMismatch,
      // A project from before the record had the field may have moved its routes: it works, but the generators do not know.
      severity: record.architecture === "server" && record.apiPrefix !== undefined ? "error" : "warning",
      message: `${app} mounts the API under "${mounted.prefix || "/"}", but ${ARCHITECTURE_RECORD_FILE} says "${recordedPrefix(record) || "/"}", so the generators would describe and test routes where they are not served.`,
      fix: `Set "apiPrefix": "${mounted.prefix}" in ${ARCHITECTURE_RECORD_FILE}, or mount the API under "${recordedPrefix(record) || "/"}".`,
    });
  }
  const routerFile = projectPath(record, gin ? "cmd/api/routes.go" : "src/http/router.ts");
  for (const [name, found] of [...unmounted].sort(([a], [b]) => (a < b ? -1 : 1))) {
    const first = found[0];
    if (gin) {
      findings.push({
        file: first.file,
        line: first.line,
        rule: ROUTE_RULES.moduleNotMounted,
        severity: "error",
        message: `The ${name} module defines routes (${found.map((route) => `${route.method.toUpperCase()} ${route.path}`).join(", ")}), but ${routerFile} does not mount it, so none of them is served.`,
        fix: `Call ${name}.Register(api, ...) at the @praxis:routes anchor in ${routerFile}, with the module's service.`,
      });
      continue;
    }
    const factory = `create${name.charAt(0).toUpperCase()}${name.slice(1).replace(/[-_](\w)/g, (_, letter: string) => letter.toUpperCase())}Router`;
    findings.push({
      file: first.file,
      line: first.line,
      rule: ROUTE_RULES.moduleNotMounted,
      severity: "error",
      message: `The ${name} module defines routes (${found.map((route) => `${route.method.toUpperCase()} ${route.path}`).join(", ")}), but ${routerFile} does not mount it, so none of them is served.`,
      fix: `Export a router factory (for example ${factory}) from ${projectPath(record, `${record.moduleRules.root}/${name}/${record.moduleRules.publicEntry ?? "index.ts"}`)}, import it in ${routerFile} and mount it at the @praxis:routes anchor: router.use(${factory}(deps)) when the module writes its paths in full, as the generators do, else router.use("/${name}", ${factory}(deps)).`,
    });
  }
  for (const route of served.values()) {
    if (documented.has(key(route))) continue;
    findings.push({
      file: route.file,
      line: route.line,
      rule: ROUTE_RULES.undocumented,
      severity: "error",
      message: `${key(route)} is served, but ${documentFile} does not describe it.`,
      fix: `Add a ${route.method} operation (with its responses) under paths["${route.path}"] in ${documentFile}, or remove the route.`,
    });
  }
  for (const operation of described) {
    if (served.has(key(operation))) continue;
    findings.push({
      file: documentFile,
      line: operation.line,
      rule: ROUTE_RULES.unserved,
      severity: "error",
      message: `${documentFile} describes ${key(operation)}, but no route serves it.`,
      fix: gin
        ? `Add the route to a module's Register (module.go) and mount the module in ${routerFile}, or remove the ${operation.method} operation from ${documentFile}.`
        : `Add the route to a module's routes.ts and mount the module in ${routerFile}, or remove the ${operation.method} operation from ${documentFile}.`,
    });
  }
  return findings;
}
