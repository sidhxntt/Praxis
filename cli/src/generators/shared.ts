import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { generateClient } from "../lifecycle/client/openapi";
import { ChangeSet, insertAtAnchor } from "./changes";
import { defaultPrismaTools, formatWithProjectPrettier, PrismaTools } from "./tools";
import { GeneratorProject } from "./project";
import { GeneratorChange, GeneratorError, GeneratorKind, GeneratorResult, GeneratorSummary } from "./types";

/** Options every generator takes, from the CLI flags or the MCP tool's input. */
export interface GeneratorOptions {
  /** A folder inside the project. Defaults to the current directory. */
  cwd?: string;
  /** Report what would change; write nothing. */
  dryRun?: boolean;
  /** The clock for migration folder names (tests pin it). Defaults to SOURCE_DATE_EPOCH or now. */
  now?: Date;
  /** The Prisma CLI calls (migrate diff, generate); tests replace them. */
  prisma?: PrismaTools;
  /** The Python tools a Django generator runs afterwards (ruff format, pdm run schema); tests replace them. */
  python?: import("./django/tools").PythonTools;
  /** Formats the written code with the project's Prettier; tests replace it. */
  format?: (backendDir: string, files: readonly string[]) => Promise<boolean>;
}

/** The backend-relative folder of a layer: "src/http" from "src/http/**". */
export function layerFolder(project: GeneratorProject, layer: string, fallback: string): string {
  const glob = project.record.layers.find((item) => item.id === layer)?.paths[0];
  if (!glob) return fallback;
  return glob.replace(/\/\*\*$/, "").replace(/\/\*$/, "");
}

/** A relative ES module specifier from one backend file's folder to another backend path. */
export function importPath(fromFile: string, to: string): string {
  const relative = path.posix.relative(path.posix.dirname(fromFile), to);
  return relative.startsWith(".") ? relative : `./${relative}`;
}

/** The backend-relative file that holds an anchor, from the record's anchors. */
export function anchorFile(project: GeneratorProject, anchor: string, fallback: string): string {
  const entry = Object.entries(project.record.anchors).find(([, anchors]) => anchors.includes(anchor));
  return entry ? entry[0] : fallback;
}

/** The anchor line's indentation, so inserted code lines up with it. */
export function anchorIndent(contents: string, anchor: string): string {
  const line = contents.split(/\r?\n/).find((item) => item.trim() === `// @praxis:${anchor}` || item.trim() === `# @praxis:${anchor}`);
  return line ? /^\s*/.exec(line)![0] : "";
}

/** Inserts lines at an anchor in a project file (read through the change set). */
export async function wireAt(changes: ChangeSet, file: string, anchor: string, lines: string[], why: string): Promise<void> {
  const contents = await changes.require(file, why);
  const pad = anchorIndent(contents, anchor);
  const text = lines.map((line) => (line ? `${pad}${line}` : line)).join("\n");
  await changes.update(file, insertAtAnchor(contents, anchor, changes.rendered(text), file));
}

/** Writes the change set (unless dryRun) and builds the result every generator returns. */
export async function finish(
  generator: GeneratorKind,
  project: GeneratorProject,
  changes: ChangeSet,
  options: GeneratorOptions,
  details: { module: string | null; summary: Partial<GeneratorSummary>; notes: string[]; nextSteps: string[]; regenerateClient?: boolean },
): Promise<GeneratorResult> {
  const list: GeneratorChange[] = changes.changes();
  const result: GeneratorResult = {
    ok: true,
    generator,
    status: options.dryRun ? "dry-run" : "written",
    root: project.root,
    module: details.module,
    summary: { routes: [], model: null, migration: null, job: null, functions: [], ...details.summary },
    changes: list,
    notes: details.notes,
    nextSteps: details.nextSteps,
  };
  if (options.dryRun) return result;
  await changes.apply();
  // The project's own formatter, so what was written passes its format check.
  const backendFiles = list
    .map((change) => path.relative(project.backendDir, changes.absolute(change.path)))
    .filter((file) => !file.startsWith("..") && !path.isAbsolute(file))
    .map((file) => file.split(path.sep).join("/"));
  try {
    await (options.format ?? formatWithProjectPrettier)(project.backendDir, backendFiles);
  } catch (error) {
    result.notes.push(`Prettier could not format the written files (${error instanceof Error ? error.message.split("\n")[0] : String(error)}); run the project's format script.`);
  }
  if (details.regenerateClient) {
    try {
      await (options.prisma ?? defaultPrismaTools).generate(project.backendDir);
    } catch (error) {
      throw new GeneratorPostError(result, project, error);
    }
  }
  await refreshTypedClient(project, result);
  return result;
}

/** Where a full-stack server project keeps the frontend's typed client, relative to its root. */
const TYPED_CLIENT_FOLDERS = ["frontend/lib/api-client", "frontend/src/api"];

/**
 * A full-stack server project commits the frontend's typed client, written by
 * praxiflow client from the backend's OpenAPI contract, and CI fails when it
 * is stale (spec 8.2). A generator that changed the contract rewrites it, as
 * the root's api:client script does. A client the project wrote itself (one
 * praxiflow client did not generate) is left alone.
 */
export async function refreshTypedClient(project: GeneratorProject, result: GeneratorResult): Promise<void> {
  const contract = project.path(project.openapi);
  if (!project.record.frontend || !result.changes.some((change) => change.path === contract)) return;
  const folder = TYPED_CLIENT_FOLDERS.find((candidate) => {
    const file = path.join(project.root, ...candidate.split("/"), "index.ts");
    return existsSync(file) && readFileSync(file, "utf8").startsWith("// Generated by praxiflow client.");
  });
  if (!folder) return;
  try {
    await generateClient({ input: contract, outDir: folder, cwd: project.root, force: true });
    result.changes.push({ path: `${folder}/index.ts`, action: "update" });
    result.changes.sort((left, right) => (left.path < right.path ? -1 : left.path > right.path ? 1 : 0));
  } catch (error) {
    result.notes.push(`The typed client in ${folder} could not be regenerated (${error instanceof Error ? error.message.split("\n")[0] : String(error)}); run the root's api:client script.`);
  }
}

/** The files were written, but `prisma generate` afterwards failed. Exit code 5; the result is kept. */
export class GeneratorPostError extends Error {
  readonly exitCode = 5;
  readonly code = "setup_failed";
  /** `message` replaces the Prisma wording (Supabase: the database types could not be regenerated). */
  constructor(readonly result: GeneratorResult, project: GeneratorProject | null, cause: unknown, message?: string) {
    const command = project?.record.root ? `cd ${project.record.root} && npx prisma generate` : "npx prisma generate";
    super(
      message ??
        `The ${result.generator} was written, but regenerating the Prisma client failed: ${cause instanceof Error ? cause.message : String(cause)}\n` +
          `The changes were kept. Finish with: ${command}`,
    );
    this.name = "GeneratorPostError";
  }
}

/** Refuses a second run that would write the same thing: generators are idempotent by refusing. */
export function alreadyExists(what: string, hint: string): GeneratorError {
  return new GeneratorError("conflict", `${what} already exists, so nothing was written (generators never overwrite). ${hint}`.trim());
}
