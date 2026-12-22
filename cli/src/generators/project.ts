import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { ARCHITECTURE_RECORD_FILE, ArchitectureInputError, parseArchitectureRecord } from "../foundation/record";
import { ArchitectureRecord } from "../foundation/types";
import { CONFIG_FILE, findProjectRoot } from "../lifecycle/project";
import { GeneratorError, GeneratorKind } from "./types";

/**
 * What every generator needs to know about the project, read from the
 * architecture record (praxis.architecture.json): where the backend is, where
 * feature modules, the OpenAPI document and the Prisma schema live, and which
 * capabilities are selected. Paths come from the record, never from a
 * guess, so a generator writes where the record says the code belongs.
 */
export interface GeneratorProject {
  /** Absolute path of the project (the folder with praxis.config.json). */
  root: string;
  record: ArchitectureRecord;
  /** The name in praxis.config.json, for the agent files' headings. */
  name: string | undefined;
  /** Project-relative path of a backend-relative one. */
  path(backendPath: string): string;
  /** Absolute path of the backend folder. */
  backendDir: string;
  /** Backend-relative folders: feature modules, the OpenAPI document, the Prisma schema and its migrations. */
  modulesRoot: string;
  openapi: string;
  schema: string;
  migrations: string;
  /** Feature folders that exist now, sorted. */
  features: string[];
}

export async function loadGeneratorProject(start: string, generator: GeneratorKind): Promise<GeneratorProject> {
  const root = findProjectRoot(start);
  if (!root) {
    throw new GeneratorError(
      "project_not_found",
      `No praxis.config.json found in ${start} or the folders above it. Run praxiflow add ${generator} inside a project Praxis generated, or pass --project <dir>.`,
    );
  }
  let raw: string;
  try {
    raw = await readFile(path.join(root, ARCHITECTURE_RECORD_FILE), "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    throw new GeneratorError(
      "not_available",
      `${root} has no ${ARCHITECTURE_RECORD_FILE}, so the generators do not know its layout. Generators work on projects Praxis 2.0 wrote with the architecture record (Express in this build); a project from Praxis 1.x keeps its own layout.`,
    );
  }
  let record: ArchitectureRecord;
  try {
    record = parseArchitectureRecord(JSON.parse(raw));
  } catch (error) {
    const detail = error instanceof ArchitectureInputError ? error.message : `${ARCHITECTURE_RECORD_FILE} is not valid JSON`;
    throw new GeneratorError("usage", `${detail}\nFix the record (praxiflow sync rewrites the agent files from it), then run the generator again.`);
  }
  const convex = record.architecture === "serverless" && record.platform === "convex";
  if (!convex && (record.architecture !== "server" || record.stack !== "express")) {
    const kind = record.architecture === "server" ? record.stack : record.platform;
    throw new GeneratorError(
      "not_available",
      `praxiflow add ${generator} writes Express and Convex code in this build; this project's backend is ${kind}. ${record.architecture === "server" ? "Django and Gin get generators in phase 3" : "Supabase gets generators in phase 4"} of Praxis 2.0.`,
    );
  }
  const own: readonly GeneratorKind[] = convex ? ["resource", "function", "internal", "job", "migration"] : ["resource", "endpoint", "job", "migration"];
  if (!own.includes(generator)) {
    const instead = convex
      ? "On Convex, add a function to a feature with: praxiflow add function <feature> <name> --auth user|webhook|public|operator [--kind query|mutation|action|http]"
      : "praxiflow add function and add internal write Convex functions; on Express, add a route with: praxiflow add endpoint <module> <METHOD> <path>";
    throw new GeneratorError("not_available", `praxiflow add ${generator} does not apply to ${convex ? "a Convex" : "an Express"} project. ${instead}`);
  }
  if (!record.generators.includes(generator) && generator !== "job") {
    throw new GeneratorError("not_available", `${ARCHITECTURE_RECORD_FILE} does not list the ${generator} generator for this project.`);
  }
  let name: string | undefined;
  try {
    const config = JSON.parse(await readFile(path.join(root, CONFIG_FILE), "utf8")) as { name?: unknown };
    name = typeof config.name === "string" ? config.name : undefined;
  } catch {
    name = undefined;
  }
  const backendRoot = record.root;
  const join = (backendPath: string) => (backendRoot ? `${backendRoot}/${backendPath}` : backendPath);
  const project: GeneratorProject = {
    root,
    record,
    name,
    path: join,
    backendDir: path.join(root, ...backendRoot.split("/").filter(Boolean)),
    modulesRoot: record.moduleRules.root,
    openapi: record.contracts.openapi ?? "openapi/openapi.yaml",
    schema: record.contracts.database ?? "prisma/schema.prisma",
    migrations: record.contracts.migrations ?? "prisma/migrations",
    features: [],
  };
  const exclude = new Set(record.moduleRules.exclude);
  project.features = (await folders(path.join(project.backendDir, ...project.modulesRoot.split("/")))).filter((name) => !exclude.has(name));
  return project;
}

/** Is this a Convex project (the generators write convex/ code)? */
export function isConvexProject(project: GeneratorProject): boolean {
  return project.record.architecture === "serverless" && project.record.platform === "convex";
}

/** Sub-folder names, sorted; [] when the folder does not exist. */
export async function folders(directory: string): Promise<string[]> {
  try {
    const entries = await readdir(directory, { withFileTypes: true });
    return entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  } catch (error) {
    const code = (error as NodeJS.ErrnoException).code;
    if (code === "ENOENT" || code === "ENOTDIR") return [];
    throw error;
  }
}
