import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { EXIT_CODES } from "../cli/exitCodes";
import { ProjectNotFoundError } from "../lifecycle/project";

/**
 * What verify needs to know about a project, read leniently from
 * praxis.config.json (schema versions 1 to 4) and praxis.architecture.json.
 * Verify must run on projects that other Praxis versions wrote, so it does
 * not validate the whole configuration: it reads the fields it uses and
 * leaves the rest to `doctor`.
 */

export const CONFIG_FILE = "praxis.config.json";
export const ARCHITECTURE_FILE = "praxis.architecture.json";

export type ServerStack = "express" | "django" | "gin";
export type ServerlessPlatform = "convex" | "supabase";
export type Shape = "fullstack" | "backend" | "frontend";

export type Backend =
  | { architecture: "server"; stack: ServerStack }
  | { architecture: "serverless"; platform: ServerlessPlatform };

export type PackageManager = "npm" | "pnpm" | "yarn" | "bun";

/** The parts of praxis.architecture.json (spec 10.1) verify reads. */
export interface ArchitectureRecord {
  architectureVersion?: number;
  stack?: string;
  platform?: string;
  contracts?: { openapi?: string; database?: string };
  /** Command lines by purpose: lint, typecheck, format, architecture, test, test:integration, migrate, seed, ... */
  commands?: Record<string, string>;
  capabilities?: string[];
  /** The path the API routes are under; "/api/v1" when absent. */
  apiPrefix?: string;
  /** How the runtime phase reaches the API; defaults in steps/runtime.ts. */
  runtime?: { service?: string; port?: number; healthPaths?: string[] };
  /** Supabase, for a project that was adopted: its last migration and its Edge Functions of that day. */
  adopted?: { lastMigration: string; functions: string[] };
  /** Django: the project's own tool, when it is not PDM. */
  pythonTool?: "pdm" | "uv";
}

export interface VerifyProject {
  root: string;
  name: string;
  /** The praxiflow version that wrote the project, when recorded. */
  praxisVersion?: string;
  shape: Shape;
  backend?: Backend;
  /** Where the backend's own files live: `backend/` in a full-stack server project, else the root. */
  backendDir: string;
  /** Package manager of the Node parts (scripts at the root). */
  packageManager: PackageManager;
  /** The root package.json's scripts, when there is one. */
  scripts?: Record<string, string>;
  /** backend/package.json's scripts in a full-stack Node backend (its integration tests, migrate, seed). */
  backendScripts?: Record<string, string>;
  /** frontend/ in a full-stack project; its lint, type check and tests are steps of their own. */
  frontendDir?: string;
  /** frontend/package.json's scripts. */
  frontendScripts?: Record<string, string>;
  hasPackageJson: boolean;
  record?: ArchitectureRecord;
  /** Set when praxis.architecture.json exists but cannot be read. */
  recordError?: string;
}

/** praxis.config.json exists but is not a JSON object. */
export class VerifyConfigError extends Error {
  readonly exitCode = EXIT_CODES.usage;
  constructor(file: string, detail: string) {
    super(`${file} is not a valid configuration: ${detail}. Check the file, or run praxiflow doctor.`);
    this.name = "VerifyConfigError";
  }
}

export function findProjectRoot(start: string): string | undefined {
  let directory = path.resolve(start);
  for (;;) {
    if (existsSync(path.join(directory, CONFIG_FILE))) return directory;
    const parent = path.dirname(directory);
    if (parent === directory) return undefined;
    directory = parent;
  }
}

type Json = Record<string, unknown>;

function asObject(value: unknown): Json | undefined {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Json) : undefined;
}

function asString(value: unknown): string | undefined {
  return typeof value === "string" ? value : undefined;
}

function readJson(file: string): unknown {
  return JSON.parse(readFileSync(file, "utf8"));
}

const STACK_ALIASES: Readonly<Record<string, ServerStack>> = {
  express: "express",
  django: "django",
  "python-django": "django",
  gin: "gin",
  "go-gin": "gin",
};

/** The backend a configuration describes, for schema versions 1 to 4. */
export function backendOf(config: Json): Backend | undefined {
  const backend = asObject(config.backend);
  // Version 4: backend.architecture with a stack or a platform.
  const architecture = asString(backend?.architecture);
  if (architecture === "serverless") {
    const platform = asString(backend?.platform);
    if (platform === "convex" || platform === "supabase") return { architecture: "serverless", platform };
    return undefined;
  }
  if (architecture === "server") {
    const stack = STACK_ALIASES[asString(backend?.stack) ?? ""];
    return stack ? { architecture: "server", stack } : undefined;
  }
  // Versions 1 to 3.
  const projectType = asString(config.projectType);
  if (projectType === "pro-backend") {
    const stack = STACK_ALIASES[asString(asObject(config.pro)?.stack) ?? ""];
    return stack ? { architecture: "server", stack } : undefined;
  }
  if (projectType === "backend" || projectType === "fullstack") {
    const framework = asString(backend?.framework) ?? "express";
    const stack = STACK_ALIASES[framework];
    return stack ? { architecture: "server", stack } : undefined;
  }
  return undefined;
}

export function shapeOf(config: Json): Shape {
  const shape = asString(config.shape) ?? asString(config.projectType);
  if (shape === "fullstack" || shape === "frontend") return shape;
  return "backend";
}

const PACKAGE_MANAGERS: readonly PackageManager[] = ["npm", "pnpm", "yarn", "bun"];

export function loadVerifyProject(start: string): VerifyProject {
  const root = findProjectRoot(start);
  if (!root) throw new ProjectNotFoundError(start);
  const configFile = path.join(root, CONFIG_FILE);
  let config: Json | undefined;
  try {
    config = asObject(readJson(configFile));
  } catch (error) {
    throw new VerifyConfigError(configFile, (error as Error).message);
  }
  if (!config) throw new VerifyConfigError(configFile, "it must contain a JSON object");

  const shape = shapeOf(config);
  const backend = shape === "frontend" ? undefined : backendOf(config);
  const packageManager = PACKAGE_MANAGERS.find((item) => item === config!.packageManager) ?? "npm";
  const backendDir =
    shape === "fullstack" && backend?.architecture === "server" && existsSync(path.join(root, "backend"))
      ? path.join(root, "backend")
      : root;

  const readScripts = (file: string): Record<string, string> => {
    try {
      const raw = asObject(asObject(readJson(file))?.scripts);
      return raw
        ? Object.fromEntries(Object.entries(raw).filter((entry): entry is [string, string] => typeof entry[1] === "string"))
        : {};
    } catch {
      return {};
    }
  };
  const packageFile = path.join(root, "package.json");
  const hasPackageJson = existsSync(packageFile);
  const scripts = hasPackageJson ? readScripts(packageFile) : undefined;
  const backendPackage = path.join(backendDir, "package.json");
  const backendScripts = backendDir !== root && existsSync(backendPackage) ? readScripts(backendPackage) : undefined;

  const frontendPackage = path.join(root, "frontend", "package.json");
  const frontend = shape === "fullstack" && existsSync(frontendPackage)
    ? { frontendDir: path.dirname(frontendPackage), frontendScripts: readScripts(frontendPackage) }
    : {};

  let record: ArchitectureRecord | undefined;
  let recordError: string | undefined;
  const recordFile = path.join(root, ARCHITECTURE_FILE);
  if (existsSync(recordFile)) {
    try {
      const raw = asObject(readJson(recordFile));
      if (!raw) recordError = "it must contain a JSON object";
      else record = normaliseRecord(raw);
    } catch (error) {
      recordError = (error as Error).message;
    }
  }

  return {
    root,
    name: asString(config.name) ?? path.basename(root),
    praxisVersion: asString(config.praxisVersion),
    shape,
    backend,
    backendDir,
    packageManager,
    scripts,
    ...(backendScripts ? { backendScripts } : {}),
    ...frontend,
    hasPackageJson,
    record,
    recordError,
  };
}

/** Keeps the fields verify uses, with the types it expects; anything else is ignored. */
function normaliseRecord(raw: Json): ArchitectureRecord {
  const record: ArchitectureRecord = {};
  if (typeof raw.architectureVersion === "number") record.architectureVersion = raw.architectureVersion;
  if (asString(raw.stack)) record.stack = raw.stack as string;
  if (asString(raw.platform)) record.platform = raw.platform as string;
  const contracts = asObject(raw.contracts);
  if (contracts) {
    record.contracts = {};
    if (asString(contracts.openapi)) record.contracts.openapi = contracts.openapi as string;
    if (asString(contracts.database)) record.contracts.database = contracts.database as string;
  }
  const commands = asObject(raw.commands);
  if (commands) {
    record.commands = Object.fromEntries(
      Object.entries(commands).filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].trim() !== ""),
    );
  }
  if (Array.isArray(raw.capabilities)) record.capabilities = raw.capabilities.filter((item): item is string => typeof item === "string");
  if (asString(raw.apiPrefix) !== undefined) record.apiPrefix = raw.apiPrefix as string;
  const adopted = asObject(raw.adopted);
  // Convex has another form of this field, which nothing here reads.
  if (record.platform === "supabase" && adopted && asString(adopted.lastMigration)) record.adopted = { lastMigration: adopted.lastMigration as string, functions: Object.keys(asObject(adopted.functions) ?? {}) };
  if (raw.pythonTool === "uv" || raw.pythonTool === "pdm") record.pythonTool = raw.pythonTool;
  const runtime = asObject(raw.runtime);
  if (runtime) {
    record.runtime = {};
    if (asString(runtime.service)) record.runtime.service = runtime.service as string;
    if (typeof runtime.port === "number") record.runtime.port = runtime.port;
    if (Array.isArray(runtime.healthPaths)) {
      record.runtime.healthPaths = runtime.healthPaths.filter((item): item is string => typeof item === "string");
    }
  }
  return record;
}

/** "Express", "Django", "Gin", "Convex", "Supabase", or "frontend". */
export function describeStack(project: VerifyProject): string {
  const backend = project.backend;
  if (!backend) return "frontend";
  const id = backend.architecture === "server" ? backend.stack : backend.platform;
  return id.charAt(0).toUpperCase() + id.slice(1);
}

/** The id the human summary and the step notes use: express, django, gin, convex, supabase or frontend. */
export function stackId(project: VerifyProject): string {
  const backend = project.backend;
  if (!backend) return "frontend";
  return backend.architecture === "server" ? backend.stack : backend.platform;
}
