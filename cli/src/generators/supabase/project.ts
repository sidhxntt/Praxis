import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { ARCHITECTURE_RECORD_FILE, ArchitectureInputError, parseArchitectureRecord } from "../../foundation/record";
import { ArchitectureRecord, DEFAULT_API_PREFIX } from "../../foundation/types";
import { CONFIG_FILE, findProjectRoot, ProjectNotFoundError } from "../../lifecycle/project";
import { GeneratorProject } from "../project";
import { GeneratorError, GeneratorKind } from "../types";

/**
 * A Supabase project as the generators see it (patterns 1.2): the folders
 * come from praxis.architecture.json (moduleRules.root for the functions,
 * contracts.migrations, contracts.policyTests, contracts.config and
 * contracts.types), never from a guess.
 */
export interface SupabaseProject {
  root: string;
  record: ArchitectureRecord;
  name: string | undefined;
  /** Who signs users in: Supabase Auth (platform) or Clerk (third-party auth: the user id is auth.jwt() ->> 'sub', text). */
  authProvider: "platform" | "clerk";
  /** Project-relative folders and files. */
  functions: string;
  migrations: string;
  tests: string;
  config: string;
  types: string;
  envExample: string;
  /** Function folders (each with an index.ts), sorted. */
  functionNames: string[];
  /** Migration file names (<timestamp>_<name>.sql), sorted. */
  migrationFiles: string[];
  /** pgTAP suite file names, sorted. */
  testFiles: string[];
}

/** The architecture record of the project around `start`, or undefined when it has none (the Express path reports that). */
export async function readRecord(start: string): Promise<{ root: string; record: ArchitectureRecord } | undefined> {
  const root = findProjectRoot(start);
  if (!root) return undefined;
  let raw: string;
  try {
    raw = await readFile(path.join(root, ARCHITECTURE_RECORD_FILE), "utf8");
  } catch {
    return undefined;
  }
  try {
    return { root, record: parseArchitectureRecord(JSON.parse(raw)) };
  } catch (error) {
    const detail = error instanceof ArchitectureInputError ? error.message : `${ARCHITECTURE_RECORD_FILE} is not valid JSON`;
    throw new GeneratorError("usage", `${detail}\nFix the record (praxiflow sync rewrites the agent files from it), then run the generator again.`);
  }
}

/** Whether the project around `start` is a Supabase project with an architecture record. */
export async function isSupabaseProject(start: string): Promise<boolean> {
  const found = await readRecord(start).catch(() => undefined);
  return found?.record.architecture === "serverless" && found.record.platform === "supabase";
}

async function entries(directory: string, filter: (name: string, isDirectory: boolean) => boolean): Promise<string[]> {
  try {
    const list = await readdir(directory, { withFileTypes: true });
    return list.filter((entry) => filter(entry.name, entry.isDirectory())).map((entry) => entry.name).sort();
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return [];
    throw error;
  }
}

export async function loadSupabaseProject(start: string, generator: GeneratorKind): Promise<SupabaseProject> {
  if (!findProjectRoot(start)) throw new GeneratorError("project_not_found", new ProjectNotFoundError(start).message);
  const found = await readRecord(start);
  if (!found) {
    throw new GeneratorError("project_not_found", `No Supabase project with ${ARCHITECTURE_RECORD_FILE} found in ${start} or above it. Run praxiflow add ${generator} inside a project Praxis generated, or pass --project <dir>.`);
  }
  const { root, record } = found;
  if (!record.generators.includes(generator)) {
    const missing = generator === "job"
      ? new GeneratorError(
        "capability_missing",
        `praxiflow add job writes a pg_cron schedule, which needs the scheduled-jobs capability (it enables pg_cron), and this project does not have it (${ARCHITECTURE_RECORD_FILE} lists: ${record.capabilities.length ? record.capabilities.join(", ") : "no capabilities"}). Generate the project with --capabilities scheduled-jobs. Nothing was written.`,
      )
      : new GeneratorError("not_available", `${ARCHITECTURE_RECORD_FILE} does not list the ${generator} generator for this project.`);
    throw missing;
  }
  let name: string | undefined;
  let authProvider: SupabaseProject["authProvider"] = "platform";
  try {
    const config = JSON.parse(await readFile(path.join(root, CONFIG_FILE), "utf8")) as { name?: unknown; backend?: { auth?: { provider?: unknown } } };
    name = typeof config.name === "string" ? config.name : undefined;
    if (config.backend?.auth?.provider === "clerk") authProvider = "clerk";
  } catch {
    name = undefined;
  }
  const join = (relative: string) => (record.root ? `${record.root}/${relative}` : relative);
  const functions = join(record.moduleRules.root);
  const migrations = join(record.contracts.migrations ?? "supabase/migrations");
  const tests = join(record.contracts.policyTests ?? "supabase/tests");
  const absolute = (relative: string) => path.join(root, ...relative.split("/"));
  return {
    root,
    record,
    name,
    authProvider,
    functions,
    migrations,
    tests,
    config: join(record.contracts.config ?? "supabase/config.toml"),
    types: join(record.contracts.types ?? "types/database.ts"),
    envExample: join("supabase/.env.example"),
    functionNames: await entries(absolute(functions), (entry, directory) => directory && !record.moduleRules.exclude.includes(entry)),
    migrationFiles: await entries(absolute(migrations), (entry, directory) => !directory && /^\d{14}_.+\.sql$/.test(entry)),
    testFiles: await entries(absolute(tests), (entry, directory) => !directory && entry.endsWith(".sql")),
  };
}

/** The shape the shared helpers (recordFeature) take, for a Supabase project. */
export function asGeneratorProject(project: SupabaseProject): GeneratorProject {
  return {
    root: project.root,
    record: project.record,
    name: project.name,
    path: (relative) => (project.record.root ? `${project.record.root}/${relative}` : relative),
    backendDir: path.join(project.root, ...project.record.root.split("/").filter(Boolean)),
    modulesRoot: project.record.moduleRules.root,
    openapi: "",
    schema: "",
    migrations: project.migrations,
    features: project.functionNames,
    // An Edge Function has a path of its own; there is no prefix to follow.
    apiPrefix: DEFAULT_API_PREFIX,
    served: (text) => text,
  };
}
