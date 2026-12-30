import { existsSync, readFileSync } from "node:fs";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { PraxisConfig } from "../config/schema";
import { generatorClock, nextMigrationTimestamp } from "../generators/prisma";
import { ARCHITECTURE_RECORD_FILE } from "../foundation";
import { DEFAULT_API_PREFIX, RuntimeInfo } from "../foundation/types";
import { composeFoundation } from "../lifecycle/project";
import type { Tree, TreeFile } from "../lifecycle/tree";
import type { Detected } from "./detect";

/*
 * What Praxis would add to a repository, taken from a project composed with
 * today's templates. Stage 2 adds only code nothing runs yet: the config,
 * platform and http layers, the OpenAPI file and one migration. A file that
 * changes how the project is built, tested, started or deployed waits, because
 * every stage may be merged and released on its own: a Dockerfile that appears
 * too early would change how some hosts build the project.
 */

/** A file a stage adds, or the reason it is left for a later one. */
export interface LaterFile {
  path: string;
  stage: 3 | 4;
  reason: string;
}

export interface FoundationPlan {
  /** Everything a new project with this configuration has. */
  tree: Tree;
  /** The files stage 2 writes. None of them exists. */
  files: Map<string, TreeFile>;
  later: LaterFile[];
  /** package.json with the missing packages added, or undefined when none is missing. */
  packageJson?: TreeFile;
  /** "pino@10.4.0": what was added to it. */
  dependencies: string[];
  /** Packages the project has in another major version than the files are written for: "zod ^3.23.0 (written for 4.6.7)". */
  versions: string[];
  /** What prisma/schema.prisma needs, as text to add. */
  schema: string;
  /** The PostgreSQL image Praxis projects run. */
  postgresImage: string;
}

const STAGE_TWO = /^src\/(?:config|platform|http)\/.+\.ts$|^openapi\/openapi\.yaml$/;
const RECORDS = /^praxis\.|^(?:AGENTS|ARCHITECTURE|CLAUDE)\.md$|(?:^|\/)README\.md$|^docs\/decisions\/|^\.github\/|^\.(?:mcp\.json$|cursor\/|agents\/|codex\/|checkov\.yaml$|gitleaks\.toml$|gitattributes$)/;
/** Files that describe a finished adoption or change nothing in the code; stage 4 writes them. */
export const isRecordFile = (file: string): boolean => RECORDS.test(file);
export const MIGRATION = /^prisma\/migrations\/\d+_(\w+)\/migration\.sql$/;
/** Mounts the feature modules, so it belongs with the composition root. */
const ROUTER = "src/http/router.ts";

/** What the architecture record says about an API Praxis did not lay out. */
export interface ApiShape {
  apiPrefix: string;
  runtime?: RuntimeInfo;
  /** The project's folder in its repository, when it is not the root. */
  folder?: string;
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
      await writeFile(record, JSON.stringify({ ...(shape.apiPrefix === DEFAULT_API_PREFIX ? {} : { apiPrefix: shape.apiPrefix }), ...(shape.runtime ? { runtime: shape.runtime } : {}), ...(shape.folder ? { folder: shape.folder } : {}) }));
    }
    const foundation = await composeFoundation(config, { templatesRoot, projectRoot: scratch });
    await foundation.dispose();
    return foundation.tree;
  } finally {
    if (!root) await rm(scratch, { recursive: true, force: true });
  }
}

export async function planFoundation(root: string, config: PraxisConfig, detected: Detected, shape: ApiShape, templatesRoot?: string): Promise<FoundationPlan> {
  const tree = await composeServed(config, shape, undefined, templatesRoot);
  const files = new Map<string, TreeFile>();
  const later: LaterFile[] = [];
  const taken = (file: string) => existsSync(path.join(root, file));

  for (const [file, written] of tree) {
    const migration = MIGRATION.exec(file);
    if (migration) {
      // After every migration the project has, whatever today's date is.
      const existing = detected.migrations.map((name) => `${/^\d{14}/.exec(name)?.[0] ?? "00000000000000"}_x`);
      files.set(`prisma/migrations/${nextMigrationTimestamp(existing, generatorClock())}_${migration[1]}/migration.sql`, written);
    } else if (STAGE_TWO.test(file) && file !== ROUTER) {
      if (taken(file)) later.push({ path: file, stage: 3, reason: "the project has its own; the two are merged then" });
      else files.set(file, written);
    } else if (file !== "package.json" && file !== "prisma/schema.prisma" && !(file === "README.md" && taken(file)) && !file.startsWith("prisma/migrations/")) {
      const stage = RECORDS.test(file) ? 4 : 3;
      later.push({ path: file, stage, reason: taken(file) ? "the project has its own; the two are merged then" : stage === 4 ? "it describes a finished adoption" : "it changes how the project is built, tested, started or deployed" });
    }
  }

  // A file that imports one the project wrote itself would not compile: it waits too.
  for (let changed = true; changed;) {
    changed = false;
    for (const [file, written] of files) {
      const missing = localImports(file, written).find((target) => !files.has(target) && !target.startsWith("src/generated/"));
      if (!missing) continue;
      files.delete(file);
      later.push({ path: file, stage: 3, reason: `it uses ${missing}, which waits` });
      changed = true;
    }
  }
  later.sort((left, right) => left.stage - right.stage || (left.path < right.path ? -1 : 1));

  const packages = new Set([...files].flatMap(([file, written]) => (file.endsWith(".ts") ? packageImports(written) : [])));
  if (packages.has("@prisma/adapter-pg")) packages.add("@prisma/client");
  return { tree, files: new Map([...files].sort(([a], [b]) => (a < b ? -1 : 1))), later, ...withPackages(root, tree, packages), schema: schemaAdditions(root, tree), postgresImage: imageIn(tree) };
}

const IMPORT = /(?:from|import)\s+["']([^"']+)["']/g;
const importsOf = (written: TreeFile) => [...written.contents.toString("utf8").matchAll(IMPORT)].map((match) => match[1]);

function localImports(file: string, written: TreeFile): string[] {
  if (!file.endsWith(".ts")) return [];
  return importsOf(written)
    .filter((specifier) => specifier.startsWith("."))
    .map((specifier) => path.posix.join(path.posix.dirname(file), specifier).replace(/\.js$/, ".ts"));
}

function packageImports(written: TreeFile): string[] {
  return importsOf(written)
    .filter((specifier) => !specifier.startsWith(".") && !specifier.startsWith("node:"))
    .map((specifier) => specifier.split("/").slice(0, specifier.startsWith("@") ? 2 : 1).join("/"));
}

type Packages = Record<string, string>;

/** package.json with what the files import and the project lacks. No entry that is there changes. */
function withPackages(root: string, tree: Tree, packages: ReadonlySet<string>): Pick<FoundationPlan, "packageJson" | "dependencies" | "versions"> {
  const text = readFileSync(path.join(root, "package.json"), "utf8");
  const ours = JSON.parse(text) as Record<string, any>;
  const theirs = JSON.parse(tree.get("package.json")!.contents.toString("utf8")) as Record<string, Packages>;
  const declared: Packages = { ...ours.peerDependencies, ...ours.optionalDependencies, ...ours.devDependencies, ...ours.dependencies };
  const dependencies: string[] = [];
  const versions: string[] = [];
  for (const field of ["dependencies", "devDependencies"] as const) {
    const wanted = Object.entries(theirs[field]).filter(([name]) => packages.has(name.replace(/^@types\//, "")) || packages.has(name));
    const missing = wanted.filter(([name]) => !(name in declared));
    for (const [name, version] of wanted) {
      const major = /\d+/.exec(declared[name] ?? "")?.[0];
      if (major && major !== version.split(".")[0]) versions.push(`${name} ${declared[name]} (written for ${version})`);
    }
    if (missing.length === 0) continue;
    const current: Packages = ours[field] ?? {};
    const names = Object.keys(current);
    const sorted = names.every((name, index) => index === 0 || names[index - 1] < name);
    const merged = [...Object.entries(current), ...missing];
    if (sorted) merged.sort(([a], [b]) => (a < b ? -1 : 1));
    ours[field] = Object.fromEntries(merged);
    dependencies.push(...missing.map(([name, version]) => `${name}@${version}`));
  }
  if (dependencies.length === 0) return { dependencies, versions };
  const indent = /^\s*\{\s*\n([ \t]+)"/.exec(text)?.[1] ?? "  ";
  return { packageJson: { contents: Buffer.from(`${JSON.stringify(ours, null, indent)}\n`), executable: false }, dependencies: dependencies.sort(), versions };
}

/** The generator and the model Praxis's database code needs, unless the schema has them. */
function schemaAdditions(root: string, tree: Tree): string {
  const template = tree.get("prisma/schema.prisma")!.contents.toString("utf8");
  const file = path.join(root, "prisma/schema.prisma");
  const ours = existsSync(file) ? readFileSync(file, "utf8") : "";
  const generator = /^generator client \{[\s\S]*?^\}/m.exec(template)?.[0];
  const model = /^(?:\/\/\/.*\n)*model IdempotencyKey \{[\s\S]*?^\}/m.exec(template)?.[0];
  if (!generator || !model) throw new Error("The Express template's prisma/schema.prisma no longer has the generator and model praxiflow adopt quotes.");
  const generated = /provider\s*=\s*"prisma-client"/.test(ours) && /output\s*=\s*"\.\.\/src\/generated\/prisma"/.test(ours);
  return [...(generated ? [] : [generator.replace("generator client", "generator praxis")]), model].join("\n\n");
}

function imageIn(tree: Tree): string {
  const image = /image:\s*(postgres:\S+)/.exec(tree.get("docker-compose.yml")?.contents.toString("utf8") ?? "")?.[1];
  if (!image) throw new Error("The templates' docker-compose.yml no longer names a postgres image.");
  return image;
}
