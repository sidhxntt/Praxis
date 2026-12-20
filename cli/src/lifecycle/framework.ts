import { frontendDirectory } from "../agentDocs/context";
import { appendNextManagedBlocks, nextManagedBlocks, withoutNextManagedBlocks } from "../agentDocs/frameworks";
import { joinPath } from "../agentDocs/project";
import { PraxisConfig } from "../config/schema";
import { sameFile, TreeFile } from "./tree";

/**
 * A file a framework is known to rewrite by itself. Praxis ships these in the
 * form the framework writes them, but the framework may still change them
 * (next dev and next build write different next-env.d.ts files; a newer
 * Next.js writes newer AGENTS.md blocks). doctor, diff and add compare such a
 * file after removing what the framework owns, so a framework run is not
 * reported as drift and add does not throw the framework's content away.
 */
export interface FrameworkFile {
  /** Project-relative path. */
  path: string;
  /** Who rewrites it, for messages. */
  writtenBy: string;
  /** The framework may delete it or recreate it, so a missing file is fine. */
  mayBeAbsent: boolean;
  /** The part of the file that belongs to the project; equal results mean no drift. */
  normalize(contents: string): string;
  /** The new foundation's version of the file, keeping what the framework wrote into `ours`. */
  carry(ours: string, target: string): string;
}

const NEXT_TSCONFIG_INCLUDES = [".next/types/**/*.ts", ".next/dev/types/**/*.ts"];

/**
 * tsconfig.json as Next.js leaves it: Next adds the "next" plugin and its
 * generated type folders when they are missing and reformats the file.
 * Comparing parsed JSON with those additions applied ignores both.
 */
function normalizeNextTsconfig(contents: string): string {
  let value: Record<string, unknown>;
  try {
    value = JSON.parse(contents) as Record<string, unknown>;
  } catch {
    return contents;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return contents;
  const options = (value.compilerOptions ?? {}) as Record<string, unknown>;
  const plugins = Array.isArray(options.plugins) ? [...options.plugins] : [];
  if (!plugins.some((plugin) => (plugin as { name?: unknown })?.name === "next")) plugins.push({ name: "next" });
  const include = Array.isArray(value.include) ? [...value.include] : [];
  for (const pattern of NEXT_TSCONFIG_INCLUDES) if (!include.includes(pattern)) include.push(pattern);
  return JSON.stringify({ ...value, compilerOptions: { ...options, plugins }, include }, null, 2);
}

/** Files the frameworks in this project rewrite. */
export function frameworkFiles(config: PraxisConfig): FrameworkFile[] {
  if (config.projectType === "pro-backend" || config.frontend?.framework !== "next") return [];
  const directory = frontendDirectory(config) ?? "";
  const files: FrameworkFile[] = [
    {
      // Praxis's own AGENTS.md in a frontend project; Next's alone in frontend/.
      path: joinPath(directory, "AGENTS.md"),
      writtenBy: "next dev (its managed AGENTS.md blocks)",
      mayBeAbsent: directory !== "",
      normalize: withoutNextManagedBlocks,
      carry: (ours, target) =>
        appendNextManagedBlocks(
          `${withoutNextManagedBlocks(target)}\n`,
          nextManagedBlocks(ours),
        ),
    },
  ];
  if (config.language === "typescript") {
    files.push(
      {
        path: joinPath(directory, "next-env.d.ts"),
        writtenBy: "next dev and next build",
        mayBeAbsent: true,
        // Next rewrites the whole file on every run and says not to edit it.
        normalize: () => "",
        carry: (ours) => ours,
      },
      {
        path: joinPath(directory, "tsconfig.json"),
        writtenBy: "next build (it adds the next plugin and its type folders)",
        mayBeAbsent: false,
        normalize: normalizeNextTsconfig,
        carry: (_ours, target) => target,
      },
    );
  }
  return files;
}

export function frameworkFile(config: PraxisConfig, file: string): FrameworkFile | undefined {
  return frameworkFiles(config).find((item) => item.path === file);
}

/** True when the two versions of `file` differ only in what a framework owns. */
export function sameUpToFramework(
  config: PraxisConfig,
  file: string,
  left: TreeFile | undefined,
  right: TreeFile | undefined,
): boolean {
  if (sameFile(left, right)) return true;
  const rule = frameworkFile(config, file);
  if (!rule) return false;
  const view = (value: TreeFile | undefined): string | undefined => {
    if (value) return rule.normalize(value.contents.toString("utf8"));
    return rule.mayBeAbsent ? rule.normalize("") : undefined;
  };
  const [a, b] = [view(left), view(right)];
  return a !== undefined && a === b;
}

/**
 * The file add should write when the project's copy matches the old
 * foundation up to framework content: the new foundation's version, carrying
 * what the framework wrote into the project's copy.
 */
export function carryFrameworkContent(
  config: PraxisConfig,
  file: string,
  ours: TreeFile | undefined,
  target: TreeFile | undefined,
): TreeFile | undefined {
  const rule = frameworkFile(config, file);
  if (!rule || !target) return target;
  // The framework removed it (for example agentRules: false); keep it removed.
  if (!ours) return rule.mayBeAbsent ? undefined : target;
  const contents = rule.carry(ours.contents.toString("utf8"), target.contents.toString("utf8"));
  return { contents: Buffer.from(contents), executable: target.executable };
}
