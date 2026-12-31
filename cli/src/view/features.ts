import path from "node:path";
import { readCrons, readFunctions, readRoutes, readTables } from "../adopt/stacks/convex/functions";
import { ArchitectureRecord, backendKind, featureForPath, layerForPath, matchesAnyGlob } from "../foundation";
import { functionsWithoutJwt, supabaseMigrationTables } from "../foundation/checks";
import { backendRelative, projectPath } from "../foundation/model";
import { expressRoutes, ginRoutes } from "../lifecycle/architecture";
import type { Commit } from "./activity";
import type { ViewData, ViewFeature, ViewFinding, ViewFunction } from "./types";

/**
 * The project feature by feature: what each feature folder holds, serves and
 * last changed. Every reader is one doctor or adopt already uses; this only
 * sorts what they find by the folder it is in.
 */

/** Where a project-relative path belongs, or nulls. */
export function placeOfFile(record: ArchitectureRecord | undefined, file: string): { feature: string | null; layer: string | null } {
  const relative = record ? backendRelative(record, file) : undefined;
  if (!record || relative === undefined) return { feature: null, layer: null };
  return { feature: featureForPath(record, relative)?.name ?? null, layer: layerForPath(record, relative)?.id ?? null };
}

/** The feature each operation of the contract is served by, by "METHOD /path". */
function routeFeatures(record: ArchitectureRecord, files: ReadonlyMap<string, string>): Map<string, string> {
  const stack = backendKind(record);
  const served = stack === "express" ? expressRoutes(record, files).routes : stack === "gin" ? ginRoutes(record, files).routes : [];
  const features = new Map<string, string>();
  for (const route of served) {
    const { feature } = placeOfFile(record, route.file);
    if (feature) features.set(`${route.method.toUpperCase()} ${route.path}`, feature);
  }
  return features;
}

const plain = (name: string) => name.toLowerCase().replace(/[^a-z0-9]/g, "");

/**
 * The feature that serves an operation: the folder its route is registered in
 * where the sources say so (Express, Gin), else the feature its tag names.
 */
export function featureOfRoutes(
  record: ArchitectureRecord,
  files: ReadonlyMap<string, string>,
  groups: ViewData["api"]["groups"],
): Map<string, string> {
  const served = routeFeatures(record, files);
  const byName = new Map(record.features.map((name) => [plain(name), name]));
  const result = new Map<string, string>();
  for (const group of groups) {
    for (const route of group.routes) {
      const key = `${route.method} ${route.path}`;
      const feature = served.get(key) ?? byName.get(plain(group.name));
      if (feature) result.set(key, feature);
    }
  }
  return result;
}

/** What clients and the platform call on a serverless project, and the tables it defines. */
export function serverlessParts(
  record: ArchitectureRecord,
  files: ReadonlyMap<string, string>,
): { functions: ViewFunction[]; tables: string[] } {
  const kind = backendKind(record);
  if (kind === "convex") {
    // The readers know convex/ at the root of what they are given.
    const own = new Map([...files].flatMap(([file, text]): Array<[string, string]> => {
      const relative = backendRelative(record, file);
      return relative === undefined ? [] : [[relative, text]];
    }));
    const at = (source: string) => {
      const [, file, line] = /^(.*):(\d+)$/.exec(source) ?? [null, source, null];
      return { file: projectPath(record, file), line: line === null ? null : Number(line) };
    };
    const entry = (name: string, type: string, access: string | null, source: string): ViewFunction => {
      const place = at(source);
      return { name, kind: type, access, feature: placeOfFile(record, place.file).feature, ...place };
    };
    return {
      functions: [
        ...readFunctions(own).functions.map((fn) => entry(fn.path, fn.kind, `${fn.visibility} (${fn.builder})`, fn.source)),
        ...readRoutes(own).map((route) => entry(`${route.method} ${route.path.replace(/\*path$/, "*")}`, "HTTP route", null, route.source)),
        ...readCrons(own).map((name): ViewFunction => ({ name, kind: "scheduled job", access: null, feature: null, file: null, line: null })),
      ],
      tables: readTables(own),
    };
  }
  if (kind === "supabase") {
    const open = new Set(functionsWithoutJwt(files.get(projectPath(record, record.contracts.config ?? "supabase/config.toml")) ?? "").map((fn) => fn.name));
    return {
      functions: record.features.map((name) => {
        const file = projectPath(record, path.posix.join(record.moduleRules.root, name, record.moduleRules.publicEntry ?? "index.ts"));
        return {
          name,
          kind: "Edge Function",
          access: open.has(name) ? "open: verify_jwt = false" : "a verified JWT",
          feature: name,
          file: files.has(file) ? file : null,
          line: null,
        };
      }),
      tables: supabaseMigrationTables(record, files).sort(),
    };
  }
  return { functions: [], tables: [] };
}

export function describeFeatures(input: {
  record: ArchitectureRecord;
  files: ReadonlyMap<string, string>;
  groups: ViewData["api"]["groups"];
  functions: ViewFunction[];
  findings: ViewFinding[];
  changed: readonly string[];
  commits: readonly Commit[];
}): ViewFeature[] {
  const { record } = input;
  const features = new Map(record.features.map((name): [string, ViewFeature] => [name, {
    name,
    path: projectPath(record, path.posix.join(record.moduleRules.root, name)),
    files: 0,
    tests: 0,
    changed: 0,
    routes: [],
    functions: [],
    findings: 0,
    commits: 0,
    lastChange: null,
  }]));
  const of = (file: string | null) => (file === null ? undefined : features.get(placeOfFile(record, file).feature ?? ""));

  for (const file of input.files.keys()) {
    const feature = of(file);
    if (!feature) continue;
    feature.files += 1;
    const inside = file.slice(feature.path.length + 1);
    if (matchesAnyGlob(backendRelative(record, file) ?? file, record.tests) || matchesAnyGlob(inside, record.moduleRules.tests)) feature.tests += 1;
  }
  for (const group of input.groups) {
    for (const route of group.routes) features.get(route.feature ?? "")?.routes.push({ method: route.method, path: route.path });
  }
  for (const fn of input.functions) features.get(fn.feature ?? "")?.functions.push(fn.name);
  for (const finding of input.findings) {
    const feature = of(finding.file);
    if (feature) feature.findings += 1;
  }
  for (const file of input.changed) {
    const feature = of(file);
    if (feature) feature.changed += 1;
  }
  for (const commit of input.commits) {
    for (const feature of new Set(commit.files.map(of))) {
      if (!feature) continue;
      feature.commits += 1;
      // The newest commit comes first.
      feature.lastChange ??= { at: commit.at, subject: commit.subject };
    }
  }
  return [...features.values()];
}
