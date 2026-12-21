import { appendNextManagedBlocks, nextManagedBlocks, withoutNextManagedBlocks } from "../agentDocs/frameworks";
import { resolveRewrites, ResolvedRewrite } from "../composer/compose";
import { RewriteRule } from "../composer/manifest";
import { resolveModules } from "../config/resolver";
import { PraxisConfig } from "../config/schema";
import { createPathMatcher, sameFile, TreeFile } from "./tree";

/**
 * A file a framework is known to rewrite by itself. Praxis ships these in the
 * form the framework writes them, but the framework may still change them
 * (next dev and next build write different next-env.d.ts files; a newer
 * Next.js writes newer AGENTS.md blocks; Astro and Angular keep caches in
 * .astro/ and .angular/). doctor, diff and add compare such a file after
 * removing what the framework owns, so a framework run is not reported as
 * drift and add does not throw the framework's content away.
 *
 * Each frontend module declares its files in its manifest (`rewrites`); the
 * rule names below say how much of the file the framework owns.
 */
export interface FrameworkFile {
  /** Project-relative path, or a gitignore-style pattern for files a framework owns outright. */
  path: string;
  /** Who rewrites it, for messages. */
  writtenBy: string;
  /** The module whose manifest declares it. */
  module: string;
  rule: RewriteRule;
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

/** How each rule named in a manifest compares and carries a file. */
const RULES: Record<RewriteRule, (rewrite: ResolvedRewrite) => Omit<FrameworkFile, "path" | "writtenBy" | "module" | "rule">> = {
  // The framework writes the whole file (next-env.d.ts says not to edit it) or
  // folder (caches), and may delete it again.
  owned: () => ({
    mayBeAbsent: true,
    normalize: () => "",
    carry: (ours) => ours,
  }),
  "next-tsconfig": () => ({
    mayBeAbsent: false,
    normalize: normalizeNextTsconfig,
    carry: (_ours, target) => target,
  }),
  // Praxis's own AGENTS.md at the root of a Next.js frontend project; Next's
  // alone in frontend/ of a full-stack project, where next dev may remove it.
  "next-agents-blocks": (rewrite) => ({
    mayBeAbsent: rewrite.path !== "AGENTS.md",
    normalize: withoutNextManagedBlocks,
    carry: (ours, target) =>
      appendNextManagedBlocks(`${withoutNextManagedBlocks(target)}\n`, nextManagedBlocks(ours)),
  }),
};

function isPattern(file: string): boolean {
  return /[*?[]/.test(file) || file.endsWith("/");
}

/** The framework rewrites of one project, from its modules' manifests. */
export class FrameworkRewrites {
  private readonly exact = new Map<string, FrameworkFile>();
  private readonly patterns: Array<{ file: FrameworkFile; matches: (relative: string) => boolean }> = [];

  constructor(rewrites: readonly ResolvedRewrite[]) {
    for (const rewrite of rewrites) {
      const file: FrameworkFile = {
        path: rewrite.path,
        writtenBy: rewrite.writtenBy,
        module: rewrite.module,
        rule: rewrite.rule,
        ...RULES[rewrite.rule](rewrite),
      };
      if (isPattern(rewrite.path)) this.patterns.push({ file, matches: createPathMatcher([rewrite.path]) });
      else if (!this.exact.has(rewrite.path)) this.exact.set(rewrite.path, file);
    }
  }

  /** Every declared rewrite, for messages and tests. */
  get files(): FrameworkFile[] {
    return [...this.exact.values(), ...this.patterns.map((item) => item.file)];
  }

  /** The rule for `file`, if a framework rewrites it. */
  rule(file: string): FrameworkFile | undefined {
    return this.exact.get(file) ?? this.patterns.find((item) => item.matches(file))?.file;
  }

  /** The framework writes the whole file: any content, or none, is the framework's. */
  owns(file: string): boolean {
    return this.rule(file)?.rule === "owned";
  }

  /** A missing copy of `file` is not drift: the framework deletes and recreates it. */
  mayBeAbsent(file: string): boolean {
    return this.rule(file)?.mayBeAbsent === true;
  }

  /** True when the two versions of `file` differ only in what a framework owns. */
  same(file: string, left: TreeFile | undefined, right: TreeFile | undefined): boolean {
    if (sameFile(left, right)) return true;
    const rule = this.rule(file);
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
  carry(file: string, ours: TreeFile | undefined, target: TreeFile | undefined): TreeFile | undefined {
    const rule = this.rule(file);
    if (!rule || !target) return target;
    // The framework removed it (for example agentRules: false); keep it removed.
    if (!ours) return rule.mayBeAbsent ? undefined : target;
    const contents = rule.carry(ours.contents.toString("utf8"), target.contents.toString("utf8"));
    return { contents: Buffer.from(contents), executable: target.executable };
  }
}

/** Reads the rewrites the project's modules declare. */
export async function loadFrameworkRewrites(
  config: PraxisConfig,
  templatesRoot: string,
  modules: string[] = resolveModules(config),
): Promise<FrameworkRewrites> {
  return new FrameworkRewrites(await resolveRewrites(config, modules, templatesRoot));
}
