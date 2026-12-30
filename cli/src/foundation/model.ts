/**
 * Questions about a record that renderers, enforcement configs, explain and
 * the checks all ask: which layer a path is in, which feature, who may
 * import whom, and the prose Praxis knows about each layer.
 */
import { matchesAnyGlob, normalizePath, relativeToRoot } from "./glob";
import { GeneratorDescriptor, LayerDescriptor, STACK_DESCRIPTORS } from "./stacks";
import { ArchitectureLayer, ArchitectureRecord, backendKind, DEFAULT_API_PREFIX, GeneratorId } from "./types";

/** The path the project's API routes are under: "/api/v1" unless the record says otherwise. */
export function apiPrefixOf(record: { apiPrefix?: string } | undefined): string {
  return record?.apiPrefix ?? DEFAULT_API_PREFIX;
}

/**
 * Text written for Praxis's own prefix, for a project with another one:
 * "/api/v1/orders" becomes "/api/orders", Django's "api/v1/orders" (no
 * leading slash) "api/orders", and at the root "/orders" and "orders". Another
 * service keeps its own: ${process.env.MAILPIT_URL}/api/v1/search. The
 * same text when the project has the default, so generated code is unchanged.
 */
export function withApiPrefix(text: string, prefix: string): string {
  if (prefix === DEFAULT_API_PREFIX) return text;
  // A regular expression spells it \/api\/v1; the contract test has one.
  const escaped = prefix.replace(/\//g, "\\/");
  // At the root "/" is the prefix, so what is appended to it brings its own slash.
  const literal = (prefix ? text : text.replace(/\$\{API_PREFIX\}\//g, "/")).replace(/\\\/api\\\/v1(?![\w-])(\\\/)?/g, (_match, trailing: string | undefined) => (trailing ? `${escaped}\\/` : escaped || "\\/"));
  return literal.replace(/(\/?)\bapi\/v1(?![\w-]|\.\w)(\/?)/g, (match: string, leading: string, trailing: string, at: number) => {
    if (/\bMAILPIT_URL\}$/.test(literal.slice(0, at))) return match;
    if (leading) return trailing ? `${prefix}/` : prefix || "/";
    const bare = prefix.slice(1);
    return bare ? `${bare}${trailing}` : "";
  });
}

/** The layer a backend-relative path belongs to: the first layer whose globs match. */
export function layerForPath(record: ArchitectureRecord, backendPath: string): ArchitectureLayer | undefined {
  const target = normalizePath(backendPath);
  return record.layers.find((layer) => matchesAnyGlob(target, layer.paths));
}

export interface FeatureLocation {
  name: string;
  /** The feature folder, relative to the backend root. */
  folder: string;
  /** The path inside the feature folder ("" for the folder itself). */
  file: string;
}

/** The feature a backend-relative path is in, when it is inside a feature folder. */
export function featureForPath(record: ArchitectureRecord, backendPath: string): FeatureLocation | undefined {
  const rules = record.moduleRules;
  const inside = relativeToRoot(rules.root, backendPath);
  if (inside === undefined || inside === "") return undefined;
  const [name, ...rest] = inside.split("/");
  if (rules.exclude.includes(name)) return undefined;
  // A file directly in the modules root (src/modules/README.md) is not a feature.
  if (rest.length === 0 && /\.[A-Za-z0-9]+$/.test(name)) return undefined;
  const folder = rules.root ? `${normalizePath(rules.root)}/${name}` : name;
  const location = { name, folder, file: rest.join("/") };
  // A feature folder itself may not match a glob such as convex/*/**/*; its files do.
  const layer = layerForPath(record, rest.length ? backendPath : `${folder}/${rules.publicEntry ?? "file"}`);
  return layer?.id === rules.layer ? location : undefined;
}

/** The path relative to the record's backend root, or undefined when it is outside the backend. */
export function backendRelative(record: ArchitectureRecord, projectPath: string): string | undefined {
  return relativeToRoot(record.root, projectPath);
}

export function layerById(record: ArchitectureRecord, id: string): ArchitectureLayer | undefined {
  return record.layers.find((layer) => layer.id === id);
}

/** How `importer` may use `target`: fully, only through public files, or not at all. */
export function importAccess(importer: ArchitectureLayer, targetId: string): "full" | "public" | "none" {
  if (importer.id === targetId) return "full";
  if (importer.mayImport.includes("*") || importer.mayImport.includes(targetId)) return "full";
  if (importer.mayImport.includes(`${targetId}:public`)) return "public";
  return "none";
}

/** Layers that may import `targetId`, with how. The layer itself is left out. */
export function importersOf(record: ArchitectureRecord, targetId: string): Array<{ layer: string; access: "full" | "public" }> {
  const result: Array<{ layer: string; access: "full" | "public" }> = [];
  for (const layer of record.layers) {
    if (layer.id === targetId) continue;
    const access = importAccess(layer, targetId);
    if (access !== "none") result.push({ layer: layer.id, access });
  }
  return result;
}

/** What Praxis says about migrations, for a Gin project that kept its own tool: the file names, and who applies them. */
export function withMigrationTool(text: string, record: ArchitectureRecord): string {
  const { name: tool, atStart } = (record.architecture === "server" && record.migrationTool) || {};
  if (!tool) return text;
  const own = text
    .replace("cmd/migrate applies it, never the API", `cmd/migrate applies it with ${tool}${atStart ? ", and the API does as it starts" : ""}`)
    .replace("then exits (never at API start)", `then exits${atStart ? "; the API applies them as it starts too" : ""}`);
  return tool === "goose" ? own.replace("golang-migrate file names", "goose's file format").replace("<version>_<name>.up.sql and .down.sql", "<version>_<name>.sql, with -- +goose Up and -- +goose Down in it") : own;
}

/** Praxis's prose for a layer of this stack, when the layer is one Praxis declared. */
export function layerKnowledge(record: ArchitectureRecord, layerId: string): LayerDescriptor | undefined {
  const layer = STACK_DESCRIPTORS[backendKind(record)].layers.find((item) => item.id === layerId);
  const prefix = apiPrefixOf(record.architecture === "server" ? record : undefined);
  const tool = record.architecture === "server" && record.migrationTool;
  if (!layer || (prefix === DEFAULT_API_PREFIX && !tool)) return layer;
  return { ...layer, belongs: layer.belongs.map((line) => withMigrationTool(withApiPrefix(line, prefix), record)) };
}

export function generatorDescriptor(record: ArchitectureRecord, id: GeneratorId): GeneratorDescriptor | undefined {
  return STACK_DESCRIPTORS[backendKind(record)].generators[id];
}

/** `npx praxiflow@<version> add <usage>` for a generator. */
export function generatorCommand(record: ArchitectureRecord, id: GeneratorId): string {
  const descriptor = generatorDescriptor(record, id);
  return `npx praxiflow@${record.praxisVersion} add ${descriptor ? descriptor.usage : id}`;
}

/** The project-relative path of a backend-relative path. */
export function projectPath(record: ArchitectureRecord, backendPath: string): string {
  const root = normalizePath(record.root);
  const path = normalizePath(backendPath);
  if (!root) return path;
  return path ? `${root}/${path}` : root;
}

/** Plain-language description of what a layer may import. */
export function describeMayImport(record: ArchitectureRecord, layer: ArchitectureLayer): string {
  if (layer.mayImport.includes("*")) return "anything";
  const parts = layer.mayImport.map((target) => {
    if (target.endsWith(":public")) {
      const id = target.slice(0, -":public".length);
      const files = record.moduleRules.layer === id && record.moduleRules.publicFiles.length
        ? ` (${record.moduleRules.publicFiles.join(", ")})`
        : "";
      return id === layer.id ? `other features through their public entry${files}` : `${id} through public entries${files}`;
    }
    return target;
  });
  return parts.length ? parts.join(", ") : "nothing outside itself";
}

export function backendName(record: ArchitectureRecord): string {
  return STACK_DESCRIPTORS[backendKind(record)].name;
}

/** Anchor in ARCHITECTURE.md for a layer's section (GitHub heading slug). */
export function layerDocAnchor(layerId: string): string {
  return `ARCHITECTURE.md#layer-${layerId}`;
}
