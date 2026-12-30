/**
 * Types of the architecture record (`praxis.architecture.json`, spec 10.1)
 * and of the findings the architecture checks return.
 */

import type { PythonTool } from "./pythonTool";

export const SERVER_STACKS = ["express", "django", "gin"] as const;
export type ServerStack = (typeof SERVER_STACKS)[number];

export const SERVERLESS_PLATFORMS = ["convex", "supabase"] as const;
export type ServerlessPlatform = (typeof SERVERLESS_PLATFORMS)[number];

/** A server stack or a serverless platform: the key of a stack descriptor. */
export type BackendKind = ServerStack | ServerlessPlatform;

export const NODE_PACKAGE_MANAGERS = ["npm", "pnpm", "yarn", "bun"] as const;
export type NodePackageManager = (typeof NODE_PACKAGE_MANAGERS)[number];

export type Language = "typescript" | "python" | "go";

export const GENERATOR_IDS = ["resource", "endpoint", "function", "rpc", "internal", "job", "migration"] as const;
export type GeneratorId = (typeof GENERATOR_IDS)[number];

export interface ArchitectureLayer {
  id: string;
  /** One sentence: what the layer is for. */
  description: string;
  /** Globs relative to the record's `root`. A file belongs to the first layer that matches it. */
  paths: string[];
  /**
   * Layers this layer may import. `"*"` allows everything; `"<layer>:public"`
   * allows only the public files of another feature in that layer. A layer
   * may always import its own files.
   */
  mayImport: string[];
  /** Generators that write code into this layer. */
  generators: GeneratorId[];
}

export interface ModuleRules {
  /** The layer that holds feature modules. */
  layer: string;
  /** Folder that holds one folder per feature, relative to `root`. */
  root: string;
  /** Folder names under `root` that are not features. */
  exclude: string[];
  /** The file every feature must have, or null when the language has none (Go packages). */
  publicEntry: string | null;
  /** Files another feature may import. Empty: features never import each other's files. */
  publicFiles: string[];
  /** Files only the feature itself uses. */
  internal: string[];
  /**
   * The call order inside a feature, as stages of file names. A file may
   * import files of the next stage only, never an earlier stage or one
   * further down.
   */
  flow: string[][];
  /** Where data access is allowed, or null when the stack has no single seam for it. */
  dataAccess: { allowedIn: string[]; targets: string[] } | null;
  /** Globs, relative to a feature folder, of which at least one file must exist. */
  tests: string[];
}

export interface EnforcementInfo {
  /** The tool that enforces the layers. */
  tool: string;
  /** Exact versions of the packages that tool needs, by package name. */
  packages: Record<string, string>;
  /** The config file Praxis writes from the record, relative to `root`. */
  config: string;
  /** The command that runs the check, from the project root. */
  command: string;
}

export interface FolderNote {
  /** The note's path, relative to `root`. */
  path: string;
  layer: string;
}

export interface ArchitectureRecordBase {
  $schema: string;
  architectureVersion: 1;
  praxisVersion: string;
  /**
   * The Praxis version the project had before praxiflow upgrade, when that is
   * older than a check that would fail code nothing reported before: the check
   * only warns then. Upgrade writes it; remove it to have the check fail.
   */
  upgradedFrom?: string;
  language: Language;
  packageManager: NodePackageManager;
  /** Folder of the backend relative to the project root ("" for the root). Every other path is relative to it. */
  root: string;
  /** Folder of the frontend relative to the project root, or null when there is none. */
  frontend: string | null;
  /**
   * The project's folder in its repository ("server", "apps/api"), when it is
   * not the repository's root. The agent files name it, because commands run
   * there; every other path in the record is relative to it. Adoption or a
   * person writes it, never create.
   */
  folder?: string;
  layers: ArchitectureLayer[];
  moduleRules: ModuleRules;
  /** The contracts code must match, by kind (`openapi`, `database`, `migrations`, …). */
  contracts: Record<string, string>;
  /** `@praxis:` anchors each file must keep, by file. */
  anchors: Record<string, string[]>;
  /** The only files that may read the environment. */
  envAccess: string[];
  /** Test files: exempt from the environment rule and the layer rules. */
  tests: string[];
  /** Which files count as source for the layer check. */
  sources: { include: string[]; exclude: string[] };
  features: string[];
  capabilities: string[];
  commands: Record<string, string>;
  generators: GeneratorId[];
  folderNotes: FolderNote[];
  enforcement: EnforcementInfo;
}

/**
 * How praxiflow verify reaches the running API, for a project whose Compose
 * file does not follow Praxis's: each field left out keeps its default.
 */
export interface RuntimeInfo {
  /** The API's service in the Compose file. Default "api". */
  service?: string;
  /** The port the API listens on inside its container. Default: the first port the service publishes. */
  port?: number;
  /** The paths that must answer 200, from the root ("/healthz"). Default: health/live, health/ready and health/startup under the API prefix. */
  healthPaths?: string[];
}

/**
 * The migration tool an adopted Gin project had, which keeps applying its
 * migrations and keeps its own table: Praxis's migrator would not know what a
 * live database has. A generated project has none here.
 */
export interface MigrationToolInfo {
  name: "golang-migrate" | "goose";
  /** The table it records them in, when that is not the tool's own default. */
  table?: string;
  /** The API applies them as it starts, as it did before the adoption. */
  atStart?: boolean;
}

/** Where a generated API serves its routes. */
export const DEFAULT_API_PREFIX = "/api/v1";

export interface ServerArchitectureRecord extends ArchitectureRecordBase {
  architecture: "server";
  stack: ServerStack;
  // The rest describes what Praxis did not lay out. Adoption or a person
  // writes them, never create: a generated project follows every default.
  /**
   * The path every feature route is under, as src/app.ts (or the stack's
   * equivalent) mounts it: "/api", or "" for routes at the root. No trailing
   * slash. Default DEFAULT_API_PREFIX, "/api/v1". The generators write routes,
   * contract paths and tests under it, and the checks read routes with it.
   */
  apiPrefix?: string;
  runtime?: RuntimeInfo;
  /** Gin only. */
  migrationTool?: MigrationToolInfo;
  /** Django: the tool that installs and runs the project, when it is not PDM. An adopted project keeps its own. */
  pythonTool?: PythonTool;
  /**
   * Django: files outside every layer that only import from their new place,
   * because something outside the code names the old one: a migration that was
   * applied, a host's start command, DJANGO_SETTINGS_MODULE.
   */
  legacyModules?: string[];
}

/**
 * What a project had on the day it adopted Praxis, which depends on its
 * platform. It keeps its addresses and its own access rules: the checks give a
 * note about them, and hold only what is new, or was changed, to the rules.
 * Adoption writes it, never create. adopted.ts reads it.
 */
export interface AdoptedOn {
  supabase: AdoptedSupabase;
  convex: AdoptedConvex;
}

export interface AdoptedSupabase {
  /** The file name of the last migration it had. An old migration never changes. */
  lastMigration: string;
  /** Its Edge Functions, by folder, which is their address, and whether the platform checked the caller's JWT. */
  functions: Record<string, { verifyJwt: boolean }>;
}

export interface AdoptedConvex {
  /**
   * The functions of each file and what each was made with,
   * "convex/tools.ts": { "add": "memberMutation" }; a route of convex/http.ts
   * as "POST /hooks/box": "httpAction".
   */
  functions: Record<string, Record<string, string>>;
}

/** What a record says that the configuration does not: how a project Praxis did not lay out is shaped, and what it was upgraded from. What it had before depends on the platform: adoptedOn in record.ts. */
export type RecordedShape = Pick<ServerArchitectureRecord, "apiPrefix" | "runtime" | "migrationTool" | "pythonTool" | "legacyModules" | "folder" | "upgradedFrom">;

export interface SupabaseArchitectureRecord extends ArchitectureRecordBase {
  architecture: "serverless";
  platform: "supabase";
  adopted?: AdoptedSupabase;
}

export interface ConvexArchitectureRecord extends ArchitectureRecordBase {
  architecture: "serverless";
  platform: "convex";
  adopted?: AdoptedConvex;
}

export type ServerlessArchitectureRecord = SupabaseArchitectureRecord | ConvexArchitectureRecord;

export type ArchitectureRecord = ServerArchitectureRecord | ServerlessArchitectureRecord;

/** info is a note: it never fails anything, also not with --strict. */
export type FindingSeverity = "error" | "warning" | "info";

/** One problem an architecture check found (spec 10.3). */
export interface Finding {
  /** Project-root-relative path. */
  file: string;
  /** 1-based line, or null when the problem is the file as a whole (or its absence). */
  line: number | null;
  rule: string;
  severity: FindingSeverity;
  message: string;
  fix: string;
}

/** Project files by project-root-relative POSIX path. */
export type ProjectFiles = ReadonlyMap<string, string> | Readonly<Record<string, string>>;

export function backendKind(record: ArchitectureRecord): BackendKind {
  return record.architecture === "server" ? record.stack : record.platform;
}
