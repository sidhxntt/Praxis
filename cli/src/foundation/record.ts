/**
 * The architecture record, `praxis.architecture.json` (spec 10.1): the one
 * machine-readable description of a project's layers, rules, contracts,
 * anchors, features, capabilities and commands. The agent files, folder
 * notes and enforcement configs are all written from it.
 */
import { z } from "zod";
import { normalizePath } from "./glob";
import { forPythonTool, PYTHON_TOOLS, PythonTool } from "./pythonTool";
import { isServerlessPlatform, isServerStack, stackDescriptor } from "./stacks";
import {
  AdoptedOn,
  AdoptedSupabase,
  ArchitectureLayer,
  ArchitectureRecord,
  BackendKind,
  GENERATOR_IDS,
  NODE_PACKAGE_MANAGERS,
  NodePackageManager,
  RecordedShape,
  SERVER_STACKS,
  SERVERLESS_PLATFORMS,
  ServerArchitectureRecord,
  ServerlessPlatform,
  ServerStack,
} from "./types";

export const ARCHITECTURE_RECORD_FILE = "praxis.architecture.json";
export const ARCHITECTURE_VERSION = 1;

export interface ArchitectureInput {
  /** A server stack. Give this or `platform`, not both. */
  stack?: ServerStack;
  /** A serverless platform. Give this or `stack`, not both. */
  platform?: ServerlessPlatform;
  /** Resolved capability IDs in canonical order (the resolver's order). Duplicates are dropped. */
  capabilities: readonly string[];
  /** Feature (module) names. Sorted and de-duplicated in the record. */
  features: readonly string[];
  /** Functions an adopted Supabase project had, whose names stay as they were. */
  adopted?: AdoptedSupabase;
  praxisVersion: string;
  /** The package manager for the Node parts of the project. */
  packageManager: NodePackageManager;
  /** Folder of the backend relative to the project root: "" (default) or "backend" in a full-stack project. */
  root?: string;
  /** Folder of the frontend relative to the project root, when there is one. */
  frontend?: string | null;
}

export class ArchitectureInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ArchitectureInputError";
  }
}

export const FEATURE_NAME = /^[a-z][a-z0-9_]*$/;
/** An Edge Function that was there before the project was adopted: the folder is its address, hyphens included. */
export const FUNCTION_FOLDER = /^[A-Za-z0-9][A-Za-z0-9_-]*$/;
const CAPABILITY_ID = /^[a-z][a-z0-9-]*$/;
const VERSION = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

export function architectureSchemaUrl(praxisVersion: string): string {
  return `https://unpkg.com/praxiflow@${praxisVersion}/schema/praxis.architecture.schema.json`;
}

/** The command an agent runs to check its work, pinned to the project's Praxis version. */
export function verifyCommand(praxisVersion: string): string {
  return `npx praxiflow@${praxisVersion} verify`;
}

/** Builds the record for a stack or platform. Pure: the same input gives an identical record. */
export function buildArchitectureRecord(input: ArchitectureInput): ArchitectureRecord {
  const kind = backendFromInput(input);
  if (!VERSION.test(input.praxisVersion)) {
    throw new ArchitectureInputError(`praxisVersion "${input.praxisVersion}" is not a version such as 2.0.0.`);
  }
  if (!(NODE_PACKAGE_MANAGERS as readonly string[]).includes(input.packageManager)) {
    throw new ArchitectureInputError(
      `packageManager "${input.packageManager}" is not one of ${NODE_PACKAGE_MANAGERS.join(", ")}.`,
    );
  }
  const capabilities = unique(input.capabilities);
  for (const capability of capabilities) {
    if (!CAPABILITY_ID.test(capability)) {
      throw new ArchitectureInputError(`Capability "${capability}" is not a capability ID such as background-jobs.`);
    }
  }
  const features = unique(input.features).sort();
  for (const feature of features) {
    if (!FEATURE_NAME.test(feature) && !(input.adopted && feature in input.adopted.functions)) {
      throw new ArchitectureInputError(
        `Feature "${feature}" must start with a lowercase letter and use only lowercase letters, digits and underscores (it becomes a folder and, on Django and Gin, a package name).`,
      );
    }
  }
  const root = normalizePath(input.root ?? "");
  const frontend = input.frontend === undefined || input.frontend === null ? null : normalizePath(input.frontend);
  for (const [name, value] of [["root", root], ["frontend", frontend]] as const) {
    if (value !== null && !isRelativePath(value)) {
      throw new ArchitectureInputError(`The ${name} folder "${value}" must be a relative POSIX path inside the project.`);
    }
  }
  const descriptor = stackDescriptor(kind);
  const generators = GENERATOR_IDS.filter((id) => {
    const generator = descriptor.generators[id];
    if (!generator) return false;
    return !generator.requiresAnyCapability || generator.requiresAnyCapability.some((c) => capabilities.includes(c));
  });
  const inRoot = (command: string) => (root ? `cd ${root} && ${command}` : command);
  const commands: Record<string, string> = {};
  for (const [name, command] of Object.entries(descriptor.commands(input.packageManager))) {
    commands[name] = inRoot(command);
  }
  const anchors = cloneAnchors(descriptor.anchors);
  const envAccess = [...descriptor.envAccess];
  for (const capability of capabilities) {
    const added = descriptor.capabilityAdditions?.[capability];
    if (!added) continue;
    for (const [file, names] of Object.entries(added.anchors ?? {})) anchors[file] = unique([...(anchors[file] ?? []), ...names]);
    for (const pattern of added.envAccess ?? []) if (!envAccess.includes(pattern)) envAccess.push(pattern);
    for (const [name, command] of Object.entries(added.commands?.(input.packageManager) ?? {})) commands[name] = inRoot(command);
  }
  commands.verify = verifyCommand(input.praxisVersion);

  const capabilityFiles = (descriptor.capabilityFiles ?? []).filter((file) => capabilities.includes(file.capability));
  const layers: ArchitectureLayer[] = descriptor.layers.map((layer) => ({
    id: layer.id,
    description: layer.description,
    paths: [...layer.paths, ...capabilityFiles.filter((file) => file.layer === layer.id).map((file) => file.path)],
    mayImport: [...layer.mayImport],
    generators: layer.generators.filter((id) => generators.includes(id)),
  }));

  const head = {
    $schema: architectureSchemaUrl(input.praxisVersion),
    architectureVersion: ARCHITECTURE_VERSION as 1,
    praxisVersion: input.praxisVersion,
  };
  const body = {
    language: descriptor.language,
    packageManager: input.packageManager,
    root,
    frontend,
    layers,
    moduleRules: clone(descriptor.moduleRules),
    contracts: { ...descriptor.contracts },
    anchors,
    envAccess: [...envAccess, ...capabilityFiles.filter((file) => file.readsEnvironment && !envAccess.includes(file.path)).map((file) => file.path)],
    tests: [...descriptor.tests],
    sources: { include: [...descriptor.sources.include], exclude: [...descriptor.sources.exclude] },
    features,
    capabilities,
    commands,
    generators,
    folderNotes: descriptor.folderNotes.map((note) => ({ ...note })),
    enforcement: {
      tool: descriptor.enforcement.tool,
      packages: { ...descriptor.enforcement.packages },
      config: descriptor.enforcement.config,
      command: inRoot(descriptor.enforcement.command(input.packageManager)),
    },
  };
  return isServerStack(kind)
    ? { ...head, architecture: "server", stack: kind, ...body }
    : { ...head, architecture: "serverless", platform: kind as ServerlessPlatform, ...body };
}

function backendFromInput(input: ArchitectureInput): BackendKind {
  if (input.stack !== undefined && input.platform !== undefined) {
    throw new ArchitectureInputError("Give a stack (server) or a platform (serverless), not both.");
  }
  if (input.stack !== undefined) {
    if (!isServerStack(input.stack)) {
      throw new ArchitectureInputError(`Stack "${input.stack}" is not one of ${SERVER_STACKS.join(", ")}.`);
    }
    return input.stack;
  }
  if (input.platform !== undefined) {
    if (!isServerlessPlatform(input.platform)) {
      throw new ArchitectureInputError(`Platform "${input.platform}" is not one of ${SERVERLESS_PLATFORMS.join(", ")}.`);
    }
    return input.platform;
  }
  throw new ArchitectureInputError("Give a stack (express, django, gin) or a platform (convex, supabase).");
}

function unique(values: readonly string[]): string[] {
  const seen: string[] = [];
  for (const value of values) if (!seen.includes(value)) seen.push(value);
  return seen;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

function cloneAnchors(anchors: Record<string, string[]>): Record<string, string[]> {
  const result: Record<string, string[]> = {};
  for (const file of Object.keys(anchors)) result[file] = [...anchors[file]];
  return result;
}

// ---------------------------------------------------------------------------
// Validation and the JSON Schema
// ---------------------------------------------------------------------------

const isRelativePath = (value: string) => !value.startsWith("/") && !value.includes("\\") && !value.split("/").includes("..");
const relativePath = z.string().refine(isRelativePath, { message: "must be a relative POSIX path inside the project" });
const generatorId = z.enum(GENERATOR_IDS);

const layerSchema = z
  .object({
    id: z.string().regex(/^[a-z][a-z0-9-]*$/),
    description: z.string(),
    paths: z.array(relativePath).min(1),
    mayImport: z.array(z.string().regex(/^(\*|[a-z][a-z0-9-]*(:public)?)$/)),
    generators: z.array(generatorId),
  })
  .strict();

const recordFields = {
  $schema: z.string(),
  architectureVersion: z.literal(ARCHITECTURE_VERSION),
  praxisVersion: z.string().regex(VERSION),
  upgradedFrom: z.string().regex(VERSION).optional(),
  language: z.enum(["typescript", "python", "go"]),
  packageManager: z.enum(NODE_PACKAGE_MANAGERS),
  root: relativePath,
  frontend: relativePath.nullable(),
  layers: z.array(layerSchema).min(1),
  moduleRules: z
    .object({
      layer: z.string(),
      root: relativePath,
      exclude: z.array(z.string()),
      publicEntry: z.string().nullable(),
      publicFiles: z.array(z.string()),
      internal: z.array(z.string()),
      flow: z.array(z.array(z.string()).min(1)),
      dataAccess: z.object({ allowedIn: z.array(z.string()), targets: z.array(z.string()) }).strict().nullable(),
      tests: z.array(z.string()).min(1),
    })
    .strict(),
  contracts: z.record(z.string(), z.string()),
  anchors: z.record(z.string(), z.array(z.string().regex(/^[a-z0-9][a-z0-9-]*$/))),
  envAccess: z.array(z.string()),
  tests: z.array(z.string()),
  sources: z.object({ include: z.array(z.string()), exclude: z.array(z.string()) }).strict(),
  features: z.array(z.string().regex(FUNCTION_FOLDER)),
  capabilities: z.array(z.string().regex(CAPABILITY_ID)),
  commands: z.record(z.string(), z.string()),
  generators: z.array(generatorId),
  folderNotes: z.array(z.object({ path: relativePath, layer: z.string() }).strict()),
  enforcement: z
    .object({
      tool: z.string(),
      packages: z.record(z.string(), z.string()),
      config: relativePath,
      command: z.string(),
    })
    .strict(),
};

/** A path from the API's root: "/healthz", "/api/health/live". */
const urlPath = z.string().regex(/^\/[^\s?#]*$/, { message: 'must be a path that starts with "/", such as /healthz' });

const runtimeSchema = z
  .object({
    service: z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9._-]*$/, { message: "must be the name of a service in the Compose file" }).optional(),
    port: z.number().int().min(1).max(65535).optional(),
    healthPaths: z.array(urlPath).min(1).optional(),
  })
  .strict();

const migrationToolSchema = z.object({ name: z.enum(["golang-migrate", "goose"]), table: z.string().regex(/^[A-Za-z_]\w*(?:\.[A-Za-z_]\w*)?$/, { message: "must be the name of a table" }).optional(), atStart: z.boolean().optional() }).strict();

const apiPrefixSchema = z.string().regex(/^(?:\/[A-Za-z0-9._~-]+)*$/, { message: 'must be a path such as /api, without a trailing slash, or "" for routes at the root' });

const folderSchema = z.string().refine((value) => value !== "" && value !== "." && isRelativePath(value) && !value.endsWith("/"), { message: "must be the project's folder in its repository, such as server or apps/api" });

/** What an adopted project had before, on Supabase and on Convex (AdoptedOn). */
const adoptedSupabase = z
  .object({
    lastMigration: z.string().regex(/^\d+_[^/]+\.sql$/, { message: "must be the file name of a migration" }),
    functions: z.record(z.string().regex(FUNCTION_FOLDER), z.object({ verifyJwt: z.boolean() }).strict()),
  })
  .strict();
const adoptedConvex = z.object({ functions: z.record(relativePath, z.record(z.string().min(1), z.string())) }).strict();
const adoptedSchemas: { [P in ServerlessPlatform]: z.ZodType<AdoptedOn[P]> } = { supabase: adoptedSupabase, convex: adoptedConvex };

export const architectureRecordSchema = z
  .discriminatedUnion("architecture", [
    z.object({ ...recordFields, architecture: z.literal("server"), stack: z.enum(SERVER_STACKS), apiPrefix: apiPrefixSchema.optional(), runtime: runtimeSchema.optional(), migrationTool: migrationToolSchema.optional(), pythonTool: z.enum(PYTHON_TOOLS).optional(), legacyModules: z.array(relativePath).optional(), folder: folderSchema.optional() }).strict(),
    z.discriminatedUnion("platform", [
      z.object({ ...recordFields, architecture: z.literal("serverless"), platform: z.literal("supabase"), folder: folderSchema.optional(), adopted: adoptedSupabase.optional() }).strict(),
      z.object({ ...recordFields, architecture: z.literal("serverless"), platform: z.literal("convex"), folder: folderSchema.optional(), adopted: adoptedConvex.optional() }).strict(),
    ]),
  ])
  .superRefine((record, context) => {
    const ids = record.layers.map((layer) => layer.id);
    const old = record.architecture === "serverless" && record.platform === "supabase" ? record.adopted?.functions : undefined;
    record.features.forEach((feature, index) => {
      if (!FEATURE_NAME.test(feature) && !(old && feature in old)) context.addIssue({ code: "custom", message: `Feature "${feature}" must start with a lowercase letter and use only lowercase letters, digits and underscores.`, path: ["features", index] });
    });
    ids.forEach((id, index) => {
      if (ids.indexOf(id) !== index) context.addIssue({ code: "custom", message: `Layer "${id}" is declared twice.`, path: ["layers", index, "id"] });
    });
    record.layers.forEach((layer, index) => {
      for (const target of layer.mayImport) {
        const id = target.replace(/:public$/, "");
        if (target !== "*" && !ids.includes(id)) {
          context.addIssue({ code: "custom", message: `Layer "${layer.id}" may import "${target}", which is not a declared layer.`, path: ["layers", index, "mayImport"] });
        }
      }
    });
    for (const file of Object.keys(record.anchors)) {
      if (!isRelativePath(file)) context.addIssue({ code: "custom", message: `Anchor file "${file}" must be a relative POSIX path inside the project.`, path: ["anchors"] });
    }
    if (!ids.includes(record.moduleRules.layer)) {
      context.addIssue({ code: "custom", message: `moduleRules.layer "${record.moduleRules.layer}" is not a declared layer.`, path: ["moduleRules", "layer"] });
    }
    record.folderNotes.forEach((note, index) => {
      if (!ids.includes(note.layer)) {
        context.addIssue({ code: "custom", message: `Folder note ${note.path} names layer "${note.layer}", which is not declared.`, path: ["folderNotes", index, "layer"] });
      }
    });
  });

/** What a record says that the configuration does not (RecordedShape), for the foundation composed beside it; nothing when it is absent or malformed. */
export function apiShapeOf(value: unknown): RecordedShape {
  const raw = value && typeof value === "object" ? value as Record<string, unknown> : {};
  const prefix = apiPrefixSchema.safeParse(raw.apiPrefix);
  const runtime = runtimeSchema.safeParse(raw.runtime);
  const tool = migrationToolSchema.safeParse(raw.migrationTool);
  const pythonTool = z.enum(PYTHON_TOOLS).safeParse(raw.pythonTool);
  const legacyModules = z.array(relativePath).min(1).safeParse(raw.legacyModules);
  const folder = folderSchema.safeParse(raw.folder);
  const upgradedFrom = recordFields.upgradedFrom.safeParse(raw.upgradedFrom);
  return {
    ...(prefix.success ? { apiPrefix: prefix.data } : {}),
    ...(runtime.success ? { runtime: runtime.data } : {}),
    ...(tool.success ? { migrationTool: tool.data } : {}),
    ...(pythonTool.success ? { pythonTool: pythonTool.data } : {}),
    ...(legacyModules.success ? { legacyModules: legacyModules.data } : {}),
    ...(folder.success && raw.folder !== undefined ? { folder: folder.data } : {}),
    ...(upgradedFrom.success && raw.upgradedFrom !== undefined ? { upgradedFrom: upgradedFrom.data } : {}),
  };
}

/** What a record says the project had when it was adopted, in the form of this platform; undefined when it says nothing or has another form. */
export function adoptedOn<P extends ServerlessPlatform>(platform: P, value: unknown): AdoptedOn[P] | undefined {
  const adopted = value && typeof value === "object" ? (value as Record<string, unknown>).adopted : undefined;
  return adoptedSchemas[platform].safeParse(adopted).data;
}

const ADOPTED_FORM: Readonly<Record<ServerlessPlatform, { name: string; form: string }>> = {
  supabase: { name: "Supabase", form: '"lastMigration", and "functions" with the "verifyJwt" of each' },
  convex: { name: "Convex", form: '"functions" by file, with what each was made with' },
};

/** Says that `adopted` has the form of the other platform, which zod can only describe key by key. */
function adoptedOfAnother(value: unknown): string | undefined {
  const platform = SERVERLESS_PLATFORMS.find((item) => (value as { platform?: unknown } | null)?.platform === item);
  const other = platform && SERVERLESS_PLATFORMS.find((item) => item !== platform && adoptedOn(item, value));
  if (!platform || !other) return undefined;
  return `adopted: this is what a ${ADOPTED_FORM[other].name} project has (${ADOPTED_FORM[other].form}), and "platform" is "${platform}". A ${ADOPTED_FORM[platform].name} project has ${ADOPTED_FORM[platform].form}.`;
}

/** A Django record for a project with this tool: every command it names. */
export function withPythonTool(record: ArchitectureRecord, tool: PythonTool | undefined): ArchitectureRecord {
  if (tool !== "uv") return record;
  return {
    ...record,
    commands: Object.fromEntries(Object.entries(record.commands).map(([name, command]) => [name, forPythonTool(command, tool)])),
    enforcement: { ...record.enforcement, command: forPythonTool(record.enforcement.command, tool) },
  };
}

/** Parses a record read from disk; throws a readable error when it is invalid. */
export function parseArchitectureRecord(value: unknown): ArchitectureRecord {
  const result = architectureRecordSchema.safeParse(value);
  if (!result.success) {
    const another = adoptedOfAnother(value);
    const issues = [
      ...result.error.issues.filter((issue) => !another || issue.path[0] !== "adopted").map((issue) => `${issue.path.join(".") || "(record)"}: ${issue.message}`),
      ...(another ? [another] : []),
    ];
    throw new ArchitectureInputError(`${ARCHITECTURE_RECORD_FILE} is invalid:\n- ${issues.join("\n- ")}`);
  }
  return canonicalArchitectureRecord(result.data as ArchitectureRecord);
}

/** JSON Schema (draft-07, like praxis.config.schema.json) for praxis.architecture.json. */
export function architectureRecordJsonSchema(): Record<string, unknown> {
  const schema = z.toJSONSchema(architectureRecordSchema, { target: "draft-7", io: "input", unrepresentable: "any" }) as Record<string, unknown>;
  return {
    $schema: schema.$schema,
    $id: "https://unpkg.com/praxiflow/schema/praxis.architecture.schema.json",
    title: "Praxis architecture record",
    description: "praxis.architecture.json: the layers, rules, contracts, anchors, features, capabilities and commands of a Praxis project. Agent files and enforcement configs are written from it; praxiflow sync regenerates them.",
    ...Object.fromEntries(Object.entries(schema).filter(([key]) => key !== "$schema")),
  };
}

// ---------------------------------------------------------------------------
// Stable key order
// ---------------------------------------------------------------------------

const TOP_KEYS = [
  "$schema",
  "architectureVersion",
  "praxisVersion",
  "upgradedFrom",
  "architecture",
  "stack",
  "platform",
  "language",
  "packageManager",
  "root",
  "frontend",
  "layers",
  "moduleRules",
  "contracts",
  "apiPrefix",
  "runtime",
  "migrationTool",
  "pythonTool",
  "legacyModules",
  "folder",
  "adopted",
  "anchors",
  "envAccess",
  "tests",
  "sources",
  "features",
  "capabilities",
  "commands",
  "generators",
  "folderNotes",
  "enforcement",
];
const LAYER_KEYS = ["id", "description", "paths", "mayImport", "generators"];
const MODULE_RULE_KEYS = ["layer", "root", "exclude", "publicEntry", "publicFiles", "internal", "flow", "dataAccess", "tests"];
const RUNTIME_KEYS = ["service", "port", "healthPaths"];
const ENFORCEMENT_KEYS = ["tool", "packages", "config", "command"];

function ordered(value: Record<string, unknown>, keys: readonly string[]): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const key of keys) if (key in value) result[key] = value[key];
  for (const key of Object.keys(value)) if (!keys.includes(key)) result[key] = value[key];
  return result;
}

/** The record with its keys in the documented order. Map entries (contracts, anchors, commands) keep their order. */
export function canonicalArchitectureRecord(record: ArchitectureRecord): ArchitectureRecord {
  const top = ordered(record as unknown as Record<string, unknown>, TOP_KEYS);
  top.layers = record.layers.map((layer) => ordered(layer as unknown as Record<string, unknown>, LAYER_KEYS));
  top.moduleRules = ordered(record.moduleRules as unknown as Record<string, unknown>, MODULE_RULE_KEYS);
  if (record.architecture === "server" && record.runtime) top.runtime = ordered(record.runtime as unknown as Record<string, unknown>, RUNTIME_KEYS);
  top.folderNotes = record.folderNotes.map((note) => ordered(note as unknown as Record<string, unknown>, ["path", "layer"]));
  top.enforcement = ordered(record.enforcement as unknown as Record<string, unknown>, ENFORCEMENT_KEYS);
  return top as unknown as ArchitectureRecord;
}

/** The bytes of praxis.architecture.json: two-space JSON in the stable key order, ending with a newline. */
export function serializeArchitectureRecord(record: ArchitectureRecord): string {
  return `${JSON.stringify(canonicalArchitectureRecord(record), null, 2)}\n`;
}

/** Layer ids a layer may import, without the `:public` suffix and `*`. */
export function importableLayerIds(layer: ArchitectureLayer): string[] {
  return layer.mayImport.filter((target) => target !== "*").map((target) => target.replace(/:public$/, ""));
}

