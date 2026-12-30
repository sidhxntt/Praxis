import { existsSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PraxisConfig } from "../config/schema";
import { ARCHITECTURE_RECORD_FILE } from "../foundation";
import { AdoptedConvex, AdoptedSupabase, DEFAULT_API_PREFIX, MigrationToolInfo, RecordedShape, RuntimeInfo } from "../foundation/types";
import { composeFoundation } from "../lifecycle/project";
import type { Tree, TreeFile } from "../lifecycle/tree";
import type { FoundationPlan, LaterFile } from "./stack";

/*
 * What Praxis would add to a repository, taken from a project composed with
 * today's templates. Stage 2 adds only code nothing runs yet. A file that
 * changes how the project is built, tested, started or deployed waits, because
 * every stage may be merged and released on its own: a Dockerfile that appears
 * too early would change how some hosts build the project.
 */

const RECORDS = /^praxis\.|^(?:AGENTS|ARCHITECTURE|CLAUDE)\.md$|(?:^|\/)README\.md$|^docs\/decisions\/|^\.github\/|^\.(?:mcp\.json$|cursor\/|agents\/|codex\/|checkov\.yaml$|gitleaks\.toml$|gitattributes$)|^backend\/\.checkov\.yaml$/;
/** Files that describe a finished adoption or change nothing in the code; stage 4 writes them. */
export const isRecordFile = (file: string): boolean => RECORDS.test(file);

/** What the architecture record says about an API Praxis did not lay out. */
export interface ApiShape {
  /** Left out by a stack without one. */
  apiPrefix?: string;
  runtime?: RuntimeInfo;
  /** Gin: the project's own migration tool. */
  migrationTool?: MigrationToolInfo;
  /** Django: the project's own tool, and the files that stay at old addresses. */
  pythonTool?: RecordedShape["pythonTool"];
  legacyModules?: RecordedShape["legacyModules"];
  /** The project's folder in its repository, when it is not the root. */
  folder?: string;
  /** Supabase and Convex: what the project had on the day it was adopted. */
  adopted?: AdoptedSupabase | AdoptedConvex;
}

/**
 * The foundation with the API under the project's own prefix, and with the
 * features `root` has. The composer reads both from the project it composes
 * for, so without one it gets an empty folder that has only the prefix.
 */
export async function composeServed(config: PraxisConfig, shape: ApiShape, root?: string, templatesRoot?: string): Promise<Tree> {
  const scratch = root ?? await mkdtemp(path.join(os.tmpdir(), "praxis-adopt-shape-"));
  try {
    const record = path.join(scratch, ARCHITECTURE_RECORD_FILE);
    if (!existsSync(record)) {
      await writeFile(record, JSON.stringify({ ...(shape.apiPrefix === undefined || shape.apiPrefix === DEFAULT_API_PREFIX ? {} : { apiPrefix: shape.apiPrefix }), ...(shape.runtime ? { runtime: shape.runtime } : {}), ...(shape.migrationTool ? { migrationTool: shape.migrationTool } : {}), ...(shape.pythonTool ? { pythonTool: shape.pythonTool } : {}), ...(shape.legacyModules?.length ? { legacyModules: shape.legacyModules } : {}), ...(shape.folder ? { folder: shape.folder } : {}), ...(shape.adopted ? { adopted: shape.adopted } : {}) }));
    }
    const foundation = await composeFoundation(config, { templatesRoot, projectRoot: scratch });
    await foundation.dispose();
    return foundation.tree;
  } finally {
    if (!root) await rm(scratch, { recursive: true, force: true });
  }
}

/**
 * Which files stage 2 writes and which wait. `now` says what to do with a file
 * of the template: true for code nothing runs yet, another path to write it
 * there (a migration, dated after the project's last), false to wait for stage
 * 3 or 4, null to leave it out (the agent merges it by hand). `imports` gives
 * the project files one needs, so it waits with a file the project has itself.
 */
export function planFiles(root: string, tree: Tree, now: (file: string) => boolean | string | null, imports: (file: string, written: TreeFile) => string[]): Pick<FoundationPlan, "files" | "later"> {
  const files = new Map<string, TreeFile>();
  const later: LaterFile[] = [];
  const taken = (file: string) => existsSync(path.join(root, file));

  for (const [file, written] of tree) {
    const wanted = now(file);
    if (typeof wanted === "string") files.set(wanted, written);
    else if (wanted) {
      if (taken(file)) later.push({ path: file, stage: 3, reason: "the project has its own; the two are merged then" });
      else files.set(file, written);
    } else if (wanted === false && !(file === "README.md" && taken(file))) {
      const stage = isRecordFile(file) ? 4 : 3;
      later.push({ path: file, stage, reason: taken(file) ? "the project has its own; the two are merged then" : stage === 4 ? "it describes a finished adoption" : "it changes how the project is built, tested, started or deployed" });
    }
  }

  // A file that imports one the project wrote itself would not compile: it waits too.
  for (let changed = true; changed;) {
    changed = false;
    for (const [file, written] of files) {
      const missing = imports(file, written).find((target) => !files.has(target));
      if (!missing) continue;
      files.delete(file);
      later.push({ path: file, stage: 3, reason: `it uses ${missing}, which waits` });
      changed = true;
    }
  }
  later.sort((left, right) => left.stage - right.stage || (left.path < right.path ? -1 : 1));
  return { files: new Map([...files].sort(([a], [b]) => (a < b ? -1 : 1))), later };
}

/** The PostgreSQL image Praxis projects run. */
export function postgresImageOf(tree: Tree, file = "docker-compose.yml"): string {
  const image = /image:\s*(postgres:\S+)/.exec(tree.get(file)?.contents.toString("utf8") ?? "")?.[1];
  if (!image) throw new Error("The templates' docker-compose.yml no longer names a postgres image.");
  return image;
}
