/**
 * `praxiflow explain <path>` (spec 10.5): the layer a path is in, its rules,
 * what it may import, what may import it, the generator to use and the docs
 * to read. The result is JSON-ready; the CLI prints it or passes --json.
 */
import { matchesAnyGlob, normalizePath } from "./glob";
import {
  backendRelative,
  describeMayImport,
  featureForPath,
  generatorCommand,
  importersOf,
  layerById,
  layerDocAnchor,
  layerForPath,
  layerKnowledge,
  projectPath,
} from "./model";
import { ARCHITECTURE_RECORD_FILE } from "./record";
import { ArchitectureLayer, ArchitectureRecord } from "./types";

export const EXPLAIN_SCHEMA_VERSION = 1;

export interface Explanation {
  schemaVersion: typeof EXPLAIN_SCHEMA_VERSION;
  /** The path asked about, project-relative. */
  path: string;
  /** The layer the path belongs to, or null when it is outside every layer. */
  layer: { id: string; description: string } | null;
  /** The feature folder the path is in, when it is in one. */
  feature: { name: string; folder: string; publicEntry: string | null; isPublic: boolean } | null;
  rules: string[];
  /** Layers (and access) this path may import. */
  mayImport: string[];
  /** Layers that may import this path. */
  importedBy: string[];
  /** The generator command to use for new code here, or null. */
  generator: string | null;
  /** Other generators that write into this layer. */
  generators: string[];
  /** Files to read, most specific first. */
  docs: string[];
}

/**
 * Explains a project-relative path. Pure: it reads only the record, so it
 * works for files that do not exist yet ("where would this go?").
 */
export function explain(record: ArchitectureRecord, path: string): Explanation {
  const asked = normalizePath(path);
  const inBackend = backendRelative(record, asked);
  const base: Explanation = {
    schemaVersion: EXPLAIN_SCHEMA_VERSION,
    path: asked,
    layer: null,
    feature: null,
    rules: [],
    mayImport: [],
    importedBy: [],
    generator: null,
    generators: [],
    docs: ["AGENTS.md", "ARCHITECTURE.md"],
  };
  if (inBackend === undefined) {
    const frontend = record.frontend !== null && (record.frontend === "" || asked === record.frontend || asked.startsWith(`${record.frontend}/`));
    base.rules.push(frontend
      ? `This path is in the frontend (${record.frontend || "."}/), which ${ARCHITECTURE_RECORD_FILE} does not describe. Follow the framework's conventions; call the backend only through its API.`
      : `This path is outside the backend folder (${record.root}/), which ${ARCHITECTURE_RECORD_FILE} describes.`);
    return base;
  }

  const layer = layerForPath(record, inBackend)
    ?? (featureForPath(record, inBackend) ? layerById(record, record.moduleRules.layer) : undefined)
    ?? layerFromFolderNote(record, inBackend);
  if (!layer) {
    if (record.architecture === "server" && record.legacyModules?.includes(inBackend)) {
      base.rules.push("This file is at an old address that something outside the code names: an applied migration, a host's start command or a setting. Keep it, and write no code there: it only imports from the new place.");
      return base;
    }
    base.rules.push(
      isSource(record, inBackend)
        ? `This file is outside every layer. Move it into a layer, or add its path to a layer in ${ARCHITECTURE_RECORD_FILE} and run praxiflow sync.`
        : `This path is not part of any layer in ${ARCHITECTURE_RECORD_FILE}.`,
    );
    return base;
  }

  const rules = record.moduleRules;
  const feature = featureForPath(record, inBackend);
  const fileName = feature?.file.split("/").pop() ?? "";
  const isPublic = feature ? rules.publicFiles.includes(feature.file) : false;
  const knowledge = layerKnowledge(record, layer.id);
  const result: Explanation = {
    ...base,
    layer: { id: layer.id, description: layer.description },
    feature: feature
      ? { name: feature.name, folder: projectPath(record, feature.folder), publicEntry: rules.publicEntry, isPublic }
      : null,
    mayImport: mayImportList(layer),
    importedBy: importedByList(record, layer, feature !== undefined, isPublic),
    generators: layer.generators.map((id) => generatorCommand(record, id)),
  };
  result.generator = result.generators[0] ?? null;

  const lines: string[] = [`${layer.id} may import ${describeMayImport(record, layer)}.`];
  if (isTest(record, inBackend)) {
    lines.push("This is a test file: it may import what it tests and may read the environment.");
  } else if (!matchesAnyGlob(inBackend, record.envAccess)) {
    lines.push(`Do not read the environment here; only ${record.envAccess.join(", ")} may. Receive config instead.`);
  } else {
    lines.push("This file may read the environment; validate every value and fail with the key name.");
  }
  if (feature && layer.id === rules.layer) {
    if (isPublic) lines.push(`${feature.file} is the public entry of ${feature.name}: other features import ${feature.name} only through it. Keep it small.`);
    else if (rules.publicFiles.length) lines.push(`Only ${feature.name}'s ${rules.publicFiles.join(", ")} may be imported by other features; this file is internal to ${feature.name}.`);
    else if (layer.mayImport.includes(`${layer.id}:public`)) lines.push(`Other features use ${feature.name} only through its exported identifiers; keep repository types unexported.`);
    else lines.push(`No other ${layer.id} folder imports ${feature.name}'s files; put shared code in the shared layer.`);
    const stage = rules.flow.findIndex((files) => files.includes(fileName));
    if (stage !== -1) {
      const next = rules.flow[stage + 1];
      lines.push(next
        ? `${fileName} may import ${next.join(" or ")} of its own feature, not ${rules.flow.flat().filter((file) => file !== fileName && !next.includes(file)).join(", ")}.`
        : `${fileName} is the last step of ${rules.flow.map((files) => files.join("/")).join(" -> ")}: it imports no other step.`);
    }
    if (rules.dataAccess) {
      lines.push(rules.dataAccess.allowedIn.includes(fileName)
        ? `Data access (${rules.dataAccess.targets.join(", ")}) belongs here.`
        : `No data access here: ${rules.dataAccess.targets.join(", ")} only in ${rules.dataAccess.allowedIn.join(", ")}.`);
    }
  }
  for (const file of Object.keys(record.anchors)) {
    if (normalizePath(file) === inBackend) {
      lines.push(`Keep its anchors: ${record.anchors[file].map((name) => `@praxis:${name}`).join(", ")}.`);
    }
  }
  if (knowledge) {
    lines.push(...knowledge.belongs.map((item) => `Belongs: ${item}`));
    lines.push(...knowledge.avoid.map((item) => `Avoid: ${item}`));
  }
  result.rules = lines;

  const notes = record.folderNotes
    .filter((note) => note.layer === layer.id)
    .map((note) => projectPath(record, note.path));
  result.docs = [...notes, layerDocAnchor(layer.id), "AGENTS.md"];
  return result;
}

function layerFromFolderNote(record: ArchitectureRecord, backendPath: string): ArchitectureLayer | undefined {
  const note = record.folderNotes.find((item) => {
    const folder = item.path.includes("/") ? item.path.slice(0, item.path.lastIndexOf("/")) : "";
    return folder === backendPath;
  });
  return note ? layerById(record, note.layer) : undefined;
}

function isSource(record: ArchitectureRecord, backendPath: string): boolean {
  return matchesAnyGlob(backendPath, record.sources.include) && !matchesAnyGlob(backendPath, record.sources.exclude);
}

function isTest(record: ArchitectureRecord, backendPath: string): boolean {
  return matchesAnyGlob(backendPath, record.tests);
}

function mayImportList(layer: ArchitectureLayer): string[] {
  if (layer.mayImport.includes("*")) return ["*"];
  return [layer.id, ...layer.mayImport];
}

function importedByList(record: ArchitectureRecord, layer: ArchitectureLayer, inFeature: boolean, isPublic: boolean): string[] {
  const exportsOnly = record.moduleRules.layer === layer.id && record.moduleRules.publicFiles.length === 0;
  const result: string[] = [];
  for (const importer of importersOf(record, layer.id)) {
    if (importer.access === "full") result.push(importer.layer);
    else if (exportsOnly) result.push(`${importer.layer} (exported identifiers only)`);
    else if (!inFeature || isPublic) result.push(`${importer.layer} (public entry only)`);
  }
  if (!inFeature) {
    result.unshift(layer.id);
  } else if (!layer.mayImport.includes(`${layer.id}:public`)) {
    result.unshift(`${layer.id} (its own feature only)`);
  } else if (exportsOnly) {
    result.unshift(`${layer.id} (its own feature; other features through its exported identifiers)`);
  } else {
    result.unshift(isPublic ? `${layer.id} (its own feature and other features)` : `${layer.id} (its own feature only)`);
  }
  return result;
}
