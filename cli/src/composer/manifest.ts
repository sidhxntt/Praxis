export type OutputScope = "root" | "frontend" | "backend";

export interface ManifestSelector {
  language?: "typescript" | "javascript";
  framework?: "next" | "vite" | "vue" | "astro" | "angular";
  projectType?: "frontend" | "backend" | "fullstack" | "pro-backend";
  cache?: "redis" | "memcached" | "none";
  database?: "postgres" | "mongo" | "none";
  packageManager?: "npm" | "pnpm" | "yarn" | "bun";
  proStack?: "python-django" | "go-gin";
  capability?: import("../config/pro").ProCapability;
  cloud?: "aws" | "azure" | "gcp";
}

export interface OverlayDefinition extends ManifestSelector {
  scope: OutputScope;
  /**
   * Folder copied into the scope, relative to the module. It may name a folder
   * elsewhere in the templates tree (`../ui.catalog/fonts/inter-tight`) so that
   * files several modules ship are stored once; it never leaves the templates root.
   */
  source: string;
  /** Subfolder of the scope the files land in; the scope root when omitted. */
  target?: string;
  replace?: boolean;
}

export interface PackageContribution extends ManifestSelector {
  scope: OutputScope;
  dependencies?: Record<string, string>;
  devDependencies?: Record<string, string>;
  scripts?: Record<string, string>;
  /**
   * Exact versions forced onto transitive dependencies, keyed by package name.
   * The composer writes them where the chosen package manager reads them, at
   * the install root: `overrides` for npm and Bun, `resolutions` for Yarn and
   * `overrides` in pnpm-workspace.yaml for pnpm.
   */
  overrides?: Record<string, string>;
  /**
   * Which dependencies may run install scripts (true) or must not (false).
   * Written as `allowScripts` for npm, `allowBuilds` (and the pnpm 10
   * `onlyBuiltDependencies` / `ignoredBuiltDependencies` lists) for pnpm and
   * `trustedDependencies` for Bun. Yarn 1 runs every script and needs none.
   */
  allowBuilds?: Record<string, boolean>;
}

export interface EnvironmentContribution extends ManifestSelector {
  scope: OutputScope;
  keys: string[];
}

export interface PatchDefinition extends ManifestSelector {
  scope: OutputScope;
  file: string;
  find: string;
  replace: string;
}

/**
 * How a framework treats a file it writes by itself:
 * - owned: the framework writes the whole file (or folder) and may delete it,
 *   so any content, and its absence, is the framework's;
 * - next-tsconfig: Next.js adds its plugin and type folders to tsconfig.json
 *   and reformats it; anything else in the file is the project's;
 * - next-agents-blocks: next dev keeps its <!-- BEGIN:nextjs-agent-* -->
 *   blocks in AGENTS.md; the rest of the file is the project's.
 */
export type RewriteRule = "owned" | "next-tsconfig" | "next-agents-blocks";

export const REWRITE_RULES: readonly RewriteRule[] = ["owned", "next-tsconfig", "next-agents-blocks"];

/**
 * A file a framework rewrites on its own during install, dev or build.
 * praxiflow doctor, diff and add do not report what the framework owns in it
 * as drift, and add keeps it.
 */
export interface RewriteDefinition extends ManifestSelector {
  scope: OutputScope;
  /** File relative to the scope, or a gitignore-style pattern (`.astro/`, `*.tsbuildinfo`) with rule "owned". */
  path: string;
  rule: RewriteRule;
  /** The command that writes it, for messages (`next dev and next build`). */
  writtenBy: string;
}

export interface TemplateManifest {
  id: string;
  overlays?: OverlayDefinition[];
  packages?: PackageContribution[];
  env?: EnvironmentContribution[];
  patches?: PatchDefinition[];
  rewrites?: RewriteDefinition[];
}
