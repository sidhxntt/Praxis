import { mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { appendReadmeSection, frameworkAgentFiles } from "../agentDocs";
import { hasDesignKit } from "../agentDocs/designKit";
import { code } from "../agentDocs/markdown";
import { CAPABILITY_IMPLICATIONS, Capability } from "../config/capabilities";
import { asConfigV4 } from "../config/resolver";
import { PraxisConfig } from "../config/schema";
import { PraxisConfigV4, ServerBackend, ServerlessBackend } from "../config/v4";
import {
  ARCHITECTURE_RECORD_FILE,
  ArchitectureRecord,
  buildArchitectureRecord,
  DecisionReason,
  enforcementFiles,
  DECISION_FILE,
  DECISIONS_DIRECTORY,
  FIRST_DECISION_FILE,
  mergeTomlSection,
  renderFoundationDocs,
  serializeArchitectureRecord,
  stackDescriptor,
} from "../foundation";
import { withAdoptedFunctions } from "../foundation/adopted";
import { withMigrationTool } from "../foundation/model";
import { forPythonTool, PythonTool } from "../foundation/pythonTool";
import { adoptedOn, apiShapeOf, canonicalArchitectureRecord, FEATURE_NAME, withPythonTool } from "../foundation/record";
import { AdoptedOn, AdoptedSupabase, backendKind, RecordedShape } from "../foundation/types";
import { createPathMatcher, readTree } from "../lifecycle/tree";

/**
 * foundation.core (spec 10.1, 10.5, 10.6): the architecture record and every
 * file written from it, in the composer's staging folder, so they are part of
 * the atomic publish and fingerprinted with the rest of the project:
 *
 *   praxis.architecture.json      the record (layers, rules, contracts, anchors, commands)
 *   AGENTS.md ARCHITECTURE.md CLAUDE.md
 *   folder notes: <backend>/src/{modules,platform,http}/README.md (Express),
 *     convex/README.md and convex/_shared/README.md (Convex),
 *     supabase/{migrations,functions,functions/_shared}/README.md (Supabase)
 *   docs/decisions/0001-architecture.md + template.md
 *   the enforcement config written from the record: <backend>/.dependency-cruiser.cjs
 *     (Express), eslint.architecture.mjs (Convex); Supabase has none of its own
 *
 * Every backend (Express, Django, Gin, Convex, Supabase); frontend-only
 * projects keep the agent files written as in 1.x (config/transition.ts PENDING).
 * Gin: internal/{modules,platform,http}/README.md and .go-arch-lint.yml.
 */

export const FOUNDATION_MODULE = "foundation.core";

export interface FoundationOptions {
  praxisVersion: string;
  /**
   * The date decision record 0001 carries (YYYY-MM-DD). Defaults to today, in
   * UTC (or SOURCE_DATE_EPOCH). doctor, diff and add pass the project's own,
   * so the foundation they compose matches the file the project has.
   */
  decisionDate?: string;
  /**
   * Feature modules the project already has, as its record lists them. doctor,
   * diff and add pass the project's own (recordedFeatures), so the record and
   * agent files they compose list the resources the generators added and match
   * the files the project has. Joined with the feature folders the templates
   * write (auth); without it, only those.
   */
  features?: readonly string[];
  /**
   * The project this foundation is composed for (doctor, diff, add). Its
   * feature folders become the record's features, so the agent files match
   * what praxiflow sync writes for it. A fresh project has none.
   */
  projectRoot?: string;
  /** praxiflow upgrade: the version the record names as upgradedFrom, when it names none yet. */
  upgradedFrom?: string;
}

/** Does this module list compose foundation.core? */
export function composesFoundation(modules: readonly string[]): boolean {
  return modules.includes(FOUNDATION_MODULE);
}

export async function writeFoundation(staging: string, config: PraxisConfig, options: FoundationOptions): Promise<ArchitectureRecord> {
  const v4 = asConfigV4(config);
  // What an existing project serves where, and what it was upgraded from, is its own: kept, as its features are.
  const { upgradedFrom = options.upgradedFrom, ...shape } = options.projectRoot ? await recordedApiShape(options.projectRoot) : {} as RecordedShape;
  const adopted = options.projectRoot ? await recordedAdoption(options.projectRoot, v4) : {};
  const features = [...(options.features ?? []), ...(options.projectRoot ? await projectFeatures(options.projectRoot, v4, adopted.supabase) : [])];
  const composed = await foundationRecord(staging, v4, options.praxisVersion, features, adopted.supabase);
  const record = canonicalArchitectureRecord({
    ...(composed.architecture === "serverless" && composed.platform === "convex" && adopted.convex
      ? await withAdoptedFunctions(composed, adopted.convex, features, (folder) => hasFile(options.projectRoot!, folder, composed.moduleRules.publicEntry))
      : withPythonTool(composed, shape.pythonTool)),
    ...(composed.architecture === "server" ? shape : shape.folder ? { folder: shape.folder } : {}),
    ...(adopted.supabase ? { adopted: adopted.supabase } : {}),
    // Supabase has no check that reads it.
    ...(upgradedFrom && backendKind(composed) !== "supabase" ? { upgradedFrom } : {}),
  } as ArchitectureRecord);
  if (record.architecture === "server" && record.migrationTool) record.layers = record.layers.map((layer) => ({ ...layer, description: withMigrationTool(layer.description, record) }));
  const backend = v4.backend!;
  const files: Record<string, string> = {
    [ARCHITECTURE_RECORD_FILE]: serializeArchitectureRecord(record),
    ...renderFoundationDocs(record, {
      projectName: v4.name,
      designKit: hasDesignKit(v4.exclude),
      decision: {
        date: options.decisionDate ?? generationDate(),
        reasons: backend.architecture === "server" ? decisionReasons(v4, backend) : serverlessDecisionReasons(v4, backend),
      },
    }),
  };
  for (const file of enforcementFiles(record)) {
    if (file.kind === "file") files[file.path] = file.contents;
    // Django's import-linter contracts are a section of pyproject.toml, which the stack template wrote.
    else files[file.path] = mergeTomlSection(await readFile(path.join(staging, ...file.path.split("/")), "utf8"), file.section!, file.contents);
  }
  for (const [file, contents] of Object.entries(frameworkAgentFiles(config))) files[file] = contents;
  // Decision records are written once (0001 at generation, later ones by add) and
  // then belong to the project: doctor, diff and add compose them as the project has them.
  if (options.projectRoot) Object.assign(files, await recordedDecisions(options.projectRoot));
  for (const [file, contents] of Object.entries(files)) {
    const target = path.join(staging, ...file.split("/"));
    await mkdir(path.dirname(target), { recursive: true });
    await writeFile(target, contents);
  }
  await appendReadmeSection(staging, config, foundationReadmeSection(record), options.praxisVersion);
  if (shape.pythonTool === "uv") await rewriteForPythonTool(staging, shape.pythonTool);
  return record;
}

const hasFile = (...parts: Array<string | null>): Promise<boolean> =>
  readFile(path.join(...parts.map((part) => part ?? ""))).then(() => true, () => false);

/** The templates are written for PDM: every file of a project with another tool names that one. */
async function rewriteForPythonTool(staging: string, tool: PythonTool): Promise<void> {
  for (const [file, { contents }] of await readTree(staging)) {
    const text = contents.toString("utf8");
    const written = forPythonTool(text, tool, file);
    if (written !== text) await writeFile(path.join(staging, ...file.split("/")), written);
  }
}

/**
 * The architecture record of the project in `staging`. Express keeps its
 * backend in backend/ beside a frontend; Convex and Supabase keep their
 * platform folder at the root in every shape (spec 8.1), so the frontend is
 * frontend/ in a full-stack project and the record's root is "".
 */
async function foundationRecord(
  staging: string,
  v4: PraxisConfigV4,
  praxisVersion: string,
  recorded: readonly string[],
  adopted?: AdoptedSupabase,
): Promise<ArchitectureRecord> {
  const backend = v4.backend;
  const packageManager = v4.packageManager ?? "npm";
  if (backend?.architecture === "server") {
    const root = v4.shape === "fullstack" ? "backend" : "";
    const modules = stackDescriptor(backend.stack).moduleRules.root;
    return buildArchitectureRecord({
      stack: backend.stack,
      capabilities: backend.capabilities.resolved,
      features: [...new Set([...(await featureFolders(path.join(staging, root, modules))), ...recorded])].sort(),
      praxisVersion,
      packageManager,
      root,
      frontend: v4.frontend ? (root ? "frontend" : "") : null,
    });
  }
  if (backend?.architecture === "serverless") {
    const leftOut = createPathMatcher(v4.exclude ?? []);
    return buildArchitectureRecord({
      platform: backend.platform,
      capabilities: backend.capabilities.resolved,
      // A function the project does without (exclude in praxis.config.json) is none of its features.
      features: [...new Set([...(await serverlessFeatures(staging, backend.platform)).filter((name) => !leftOut(`${stackDescriptor(backend.platform).moduleRules.root}/${name}/index.ts`)), ...recorded])],
      adopted,
      praxisVersion,
      packageManager,
      root: "",
      frontend: v4.frontend ? "frontend" : null,
    });
  }
  throw new Error("foundation.core writes the architecture record for server and serverless backends only");
}

/**
 * Features of a serverless project: Convex feature folders under convex/
 * (every folder but _generated and _shared), Supabase Edge Function folders
 * under supabase/functions (every folder but _shared). A folder whose name is
 * not a feature name (a hyphenated folder) stays a function folder only and is
 * left out of the record's features.
 */
async function serverlessFeatures(staging: string, platform: ServerlessBackend["platform"]): Promise<string[]> {
  const folder = platform === "convex" ? path.join(staging, "convex") : path.join(staging, "supabase", "functions");
  const exclude = platform === "convex" ? ["_generated", "_shared"] : ["_shared"];
  return (await featureFolders(folder)).filter((name) => !exclude.includes(name) && /^[a-z][a-z0-9_]*$/.test(name));
}

/**
 * The feature folders an existing project has (doctor, diff, add pass its
 * root), so the record and agent files they compose list the features
 * praxiflow sync writes for it. Read with the stack's module rules from the
 * project's backend folder (backend/ for a full-stack Express project, the
 * root otherwise); none for a stack without a foundation record.
 */
async function projectFeatures(projectRoot: string, v4: PraxisConfigV4, adopted?: AdoptedSupabase): Promise<string[]> {
  const backend = v4.backend;
  if (backend?.architecture === "server") {
    const root = v4.shape === "fullstack" ? "backend" : "";
    return (await discoverFeatures(path.join(projectRoot, root), stackDescriptor(backend.stack).moduleRules)).features;
  }
  if (backend?.architecture === "serverless") {
    return (await discoverFeatures(projectRoot, stackDescriptor(backend.platform).moduleRules, adopted)).features;
  }
  return [];
}

/** Feature module folders under src/modules, sorted. */
async function featureFolders(directory: string): Promise<string[]> {
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    // Python caches (__pycache__) and other non-feature names are not features.
    return entries.filter((entry) => entry.isDirectory() && FEATURE_FOLDER_NAME.test(entry.name)).map((entry) => entry.name).sort();
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

/** A folder name that can be a feature: it becomes a folder and, on Django and Gin, a package name. */
export const FEATURE_FOLDER_NAME = /^[a-z][a-z0-9_]*$/;

export interface DiscoveredFeatures {
  /** Feature names, sorted. */
  features: string[];
  /** Folders under the modules root that cannot be features (the name is not a valid feature name). */
  ignored: string[];
}

/** Python keeps a cache beside the code, which stays behind when Git takes the code away: such a folder is no feature. */
export async function onlyPythonCache(folder: string): Promise<boolean> {
  let cached = false;
  for (const entry of await readdir(folder, { withFileTypes: true }).catch(() => [])) {
    if (entry.name !== "__pycache__" && !(entry.isDirectory() && (await onlyPythonCache(path.join(folder, entry.name))))) return false;
    cached = true;
  }
  return cached;
}

/**
 * The feature folders of a backend: the folders directly under
 * `rules.root` (relative to `backendDirectory`), minus `rules.exclude`,
 * sorted. Folders whose names cannot be feature names (dot folders,
 * capitals, hyphens) are listed apart, unless the project had them when it was
 * adopted: an Edge Function's folder is its address.
 */
export async function discoverFeatures(
  backendDirectory: string,
  rules: { root: string; exclude: readonly string[] },
  adopted?: AdoptedSupabase,
): Promise<DiscoveredFeatures> {
  let entries;
  try {
    entries = await readdir(path.join(backendDirectory, ...rules.root.split("/").filter(Boolean)), { withFileTypes: true });
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return { features: [], ignored: [] };
    throw error;
  }
  const features: string[] = [];
  const ignored: string[] = [];
  for (const entry of entries) {
    if (!entry.isDirectory() || rules.exclude.includes(entry.name)) continue;
    if (FEATURE_FOLDER_NAME.test(entry.name) || (adopted && entry.name in adopted.functions)) {
      if (!(await onlyPythonCache(path.join(backendDirectory, ...rules.root.split("/").filter(Boolean), entry.name)))) features.push(entry.name);
    }
    else if (!entry.name.startsWith(".") && !entry.name.startsWith("_")) ignored.push(entry.name);
  }
  return { features: features.sort(), ignored: ignored.sort() };
}

/** Today's date in UTC, or the date of SOURCE_DATE_EPOCH (reproducible builds). */
export function generationDate(now: Date = new Date(), env: NodeJS.ProcessEnv = process.env): string {
  const epoch = env.SOURCE_DATE_EPOCH;
  const date = epoch && /^\d+$/.test(epoch) ? new Date(Number(epoch) * 1000) : now;
  return date.toISOString().slice(0, 10);
}

/** A project's decision records (docs/decisions/NNNN-*.md), by project-relative path. */
export async function recordedDecisions(projectRoot: string): Promise<Record<string, string>> {
  const records: Record<string, string> = {};
  let names: string[];
  try {
    names = await readdir(path.join(projectRoot, ...DECISIONS_DIRECTORY.split("/")));
  } catch {
    return records;
  }
  for (const name of names.sort()) {
    if (!DECISION_FILE.test(name)) continue;
    try {
      records[`${DECISIONS_DIRECTORY}/${name}`] = await readFile(path.join(projectRoot, ...DECISIONS_DIRECTORY.split("/"), name), "utf8");
    } catch {
      // A folder or an unreadable entry is not a record.
    }
  }
  return records;
}

/** The date in a project's docs/decisions/0001-architecture.md, when it has one. */
export async function recordedDecisionDate(projectRoot: string): Promise<string | undefined> {
  try {
    const text = await readFile(path.join(projectRoot, ...FIRST_DECISION_FILE.split("/")), "utf8");
    return /^- Date: (\d{4}-\d{2}-\d{2})$/m.exec(text)?.[1];
  } catch {
    return undefined;
  }
}

/**
 * The `features` in a project's praxis.architecture.json, when it has a record
 * with a features list. Names that are not feature names are dropped (the
 * record's own checks report them); undefined when there is no record or it is
 * not JSON, so the foundation lists only the template's feature folders.
 */
export async function recordedFeatures(projectRoot: string): Promise<string[] | undefined> {
  let record: unknown;
  try {
    record = JSON.parse(await readFile(path.join(projectRoot, ARCHITECTURE_RECORD_FILE), "utf8"));
  } catch {
    return undefined;
  }
  const features = (record as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) return undefined;
  const adopted = adoptedOn("supabase", record);
  return features.filter((feature): feature is string => typeof feature === "string" && (FEATURE_NAME.test(feature) || (adopted !== undefined && feature in adopted.functions)));
}

/** The apiPrefix, runtime, folder and upgradedFrom of a project's praxis.architecture.json, when it has them. */
export async function recordedApiShape(projectRoot: string): Promise<RecordedShape> {
  try {
    return apiShapeOf(JSON.parse(await readFile(path.join(projectRoot, ARCHITECTURE_RECORD_FILE), "utf8")));
  } catch {
    return {};
  }
}

/** What the project had when it was adopted, under the platform its configuration names. */
async function recordedAdoption(projectRoot: string, { backend }: PraxisConfigV4): Promise<Partial<AdoptedOn>> {
  if (backend?.architecture !== "serverless") return {};
  try {
    const record: unknown = JSON.parse(await readFile(path.join(projectRoot, ARCHITECTURE_RECORD_FILE), "utf8"));
    return backend.platform === "supabase" ? { supabase: adoptedOn("supabase", record) } : { convex: adoptedOn("convex", record) };
  } catch {
    return {};
  }
}

const AUTH_CHOICES: Readonly<Record<ServerBackend["auth"]["provider"], string>> = {
  none: "No authentication",
  jwt: "Authentication: the API's own JWTs (auth.jwt)",
  clerk: "Authentication: Clerk (auth.clerk)",
  supabase: "Authentication: Supabase Auth (auth.supabase)",
};

/** Why each part of the architecture is there, as the plan states it. */
export function decisionReasons(config: PraxisConfigV4, backend: ServerBackend): DecisionReason[] {
  const chosen = (field: string) => `Chosen at generation (${code(`${field}`)} in ${code("praxis.config.json")})`;
  const reasons: DecisionReason[] = [
    { choice: `Server architecture, ${stackDescriptor(backend.stack).name}`, reason: chosen("backend.stack") },
    {
      choice: backend.stack === "django"
        ? "PostgreSQL with Django migrations"
        : backend.stack === "gin" ? "PostgreSQL with SQL migrations (cmd/migrate)" : "PostgreSQL with Prisma migrations",
      reason: "The one server database: migrations, idempotency keys, advisory locks and the readiness check are built on it",
    },
    { choice: AUTH_CHOICES[backend.auth.provider], reason: chosen("backend.auth") },
  ];
  const requested = new Set<Capability>(backend.capabilities.requested);
  if (backend.auth.provider === "jwt") requested.add("jwt-auth");
  for (const capability of backend.capabilities.resolved) {
    if (capability === "jwt-auth") continue;
    if (requested.has(capability)) {
      reasons.push({ choice: `Capability ${capability}`, reason: chosen("backend.capabilities.requested") });
      continue;
    }
    const by = backend.capabilities.resolved.filter((other) => CAPABILITY_IMPLICATIONS[other]?.includes(capability));
    reasons.push({ choice: `Capability ${capability}`, reason: by.length ? `Needed by ${by.join(", ")}` : "Implied by the selected capabilities" });
  }
  reasons.push({ choice: "Docker Compose for the local stack", reason: "Every server backend runs locally the way it deploys: the API image, PostgreSQL and a one-shot migrate job" });
  if (config.frontend) {
    reasons.push({ choice: `Frontend: ${config.frontend.framework} (${config.frontend.language})`, reason: chosen("frontend.framework") });
  }
  const targets = [...backend.deployment, ...(config.frontend?.deployment ?? []).filter((target) => !backend.deployment.includes(target))];
  for (const target of targets) reasons.push({ choice: `Deploy target ${target}`, reason: chosen("deployment") });
  return reasons;
}

const SERVERLESS_AUTH_CHOICES: Readonly<Record<ServerlessBackend["auth"]["provider"], string>> = {
  platform: "Authentication: the platform's own auth",
  clerk: "Authentication: Clerk (auth.clerk)",
};

const PLATFORM_NAMES: Readonly<Record<ServerlessBackend["platform"], string>> = {
  convex: "Convex",
  supabase: "Supabase",
};

/** Why each part of a serverless architecture is there, as the plan states it. */
export function serverlessDecisionReasons(config: PraxisConfigV4, backend: ServerlessBackend): DecisionReason[] {
  const chosen = (field: string) => `Chosen at generation (${code(field)} in ${code("praxis.config.json")})`;
  const platform = PLATFORM_NAMES[backend.platform];
  const convex = backend.platform === "convex";
  const reasons: DecisionReason[] = [
    { choice: `Serverless architecture on ${platform}`, reason: chosen("backend.platform") },
    {
      choice: convex
        ? "convex/schema.ts as the data contract, with handler.ts as the only data access"
        : "Forward-only SQL migrations with row level security on every table",
      reason: convex
        ? "The schema validates every document, and one data-access file per feature keeps authorization in one place"
        : "The database is the authority: RLS, constraints and triggers hold whatever client or function writes",
    },
    {
      choice: "Rate limiting and idempotency enforced in the database",
      reason: "A limit or a replay check kept in the database holds across every function instance and retry",
    },
    { choice: SERVERLESS_AUTH_CHOICES[backend.auth.provider], reason: chosen("backend.auth") },
  ];
  for (const capability of backend.capabilities.resolved) {
    reasons.push({ choice: `Capability ${capability}`, reason: chosen("backend.capabilities.requested") });
  }
  reasons.push({
    choice: `Environments: ${backend.environments.join(", ")}`,
    reason: `${chosen("backend.environments")}; each is its own ${platform} deployment with its own variables`,
  });
  if (config.frontend) {
    reasons.push({ choice: `Frontend: ${config.frontend.framework} (${config.frontend.language})`, reason: chosen("frontend.framework") });
    for (const target of config.frontend.deployment) {
      reasons.push({ choice: `Deploy target ${target}`, reason: chosen("frontend.deployment") });
    }
  }
  return reasons;
}

function foundationReadmeSection(record: ArchitectureRecord): string {
  const praxis = `npx praxiflow@${record.praxisVersion}`;
  return `- ${code("AGENTS.md")} has the commands, the layer rules CI enforces, the \`@praxis:\` anchors and the generators to use. Coding agents such as Codex and Cursor read it automatically, and ${code("CLAUDE.md")} points Claude Code at it.
- ${code("ARCHITECTURE.md")} maps the layers, the request flow and the contracts; ${code(ARCHITECTURE_RECORD_FILE)} is the same architecture as data, and the agent files, the folder notes and ${code(record.enforcement.config)} are written from it.
- ${code("docs/decisions/")} records why the architecture is what it is; add a record when you change it.
- ${code(`${praxis} verify`)} runs the checks an agent should pass before it finishes; ${code(`${praxis} explain <path>`)} says what belongs in a file.
`;
}
