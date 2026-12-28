import { serverlessRefusal, type Capability, type CloudProvider } from "../config/capabilities";
import type { PraxisConfig } from "../config/legacy";
import { normalizeConfig } from "../config/normalize";
import type { Architecture, PraxisConfigV4, ServerlessPlatform, ServerStack } from "../config/v4";

export type OutputScope = "root" | "frontend" | "backend";

/**
 * When a manifest entry applies. Every key given must match; an entry with
 * none applies to every project that composes the module. The rules are in
 * selectorMatches below, which the composer and the agent files share.
 */
export interface ManifestSelector {
  /**
   * The language of the side the entry writes to: the frontend's language in
   * the frontend scope, the backend's in the backend scope (always TypeScript
   * for Express, F1; never typescript or javascript for Django and Gin), and
   * in the root scope the backend's when the project has one, otherwise the
   * frontend's.
   */
  language?: "typescript" | "javascript";
  framework?: "next" | "vite" | "vue" | "astro" | "angular";
  /** The 1.x project type: fullstack, frontend, backend (Express), or pro-backend (Django or Gin on their own). */
  projectType?: "frontend" | "backend" | "fullstack" | "pro-backend";
  /** 1.x Express cache: "redis" when the Express backend resolves redis-cache, "none" otherwise. Express only. */
  cache?: "redis" | "memcached" | "none";
  /** 1.x Express database: always "postgres" in 2.0 ("mongo" and "none" never match). Express only. */
  database?: "postgres" | "mongo" | "none";
  packageManager?: "npm" | "pnpm" | "yarn" | "bun";
  /** server or serverless. */
  architecture?: Architecture;
  /** The server stack: express, django or gin. */
  stack?: ServerStack;
  /** The serverless platform: convex or supabase. */
  platform?: ServerlessPlatform;
  /** Deprecated alias of `stack`, read for the 1.x templates: python-django is django, go-gin is gin. */
  proStack?: "python-django" | "go-gin";
  /** A capability the server backend resolves (Express, Django or Gin). */
  capability?: Capability;
  /** The Terraform cloud of a server backend. */
  cloud?: CloudProvider;
}

export const PRO_STACK_ALIASES: Readonly<Record<"python-django" | "go-gin", ServerStack>> = {
  "python-django": "django",
  "go-gin": "gin",
};

export interface OverlayDefinition extends ManifestSelector {
  scope: OutputScope;
  /**
   * Folder (or single file) copied into the scope, relative to the module. It may name a folder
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
   * Commands that run before scripts other modules write, keyed by script name:
   * `{ "build": "node scripts/fetch-media.mjs" }` turns the framework's
   * `next build` into `node scripts/fetch-media.mjs && next build`. Written into the
   * script itself because pre and post hooks do not run on every package manager
   * (pnpm and Yarn 2 and later skip them). A name the package.json lacks is ignored.
   */
  scriptPrefixes?: Record<string, string>;
  /**
   * Exact versions forced onto transitive dependencies, keyed by package name.
   * The composer writes them where the chosen package manager reads them, at
   * the install root: `overrides` for npm and Bun, `resolutions` for Yarn and
   * `overrides` in pnpm-workspace.yaml for pnpm. A key is a package name or a
   * `parent>child` selector, spelled for each package manager.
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
  /** On a landing-page template (ui.<id>): what the gallery and the selectors show (src/ui/catalog.ts). */
  template?: { name: string; description: string; traits: string[]; theme: "light" | "dark" | "mixed" };
  /**
   * "staged": the template ships and is tested on its own, but the resolver
   * does not select it yet; config/transition.ts keeps serving the module from
   * its 1.x folders (or PENDING). Remove it when the template is wired in.
   */
  status?: "staged";
}

/**
 * The facts selectors are matched against, computed once per configuration
 * from its version 4 form.
 */
export interface SelectionContext {
  projectType: "frontend" | "backend" | "fullstack" | "pro-backend";
  frontendLanguage?: "typescript" | "javascript";
  /** typescript for Express and the serverless platforms, python for Django, go for Gin. */
  backendLanguage?: "typescript" | "python" | "go";
  framework?: string;
  packageManager?: string;
  architecture?: Architecture;
  stack?: ServerStack;
  platform?: ServerlessPlatform;
  capabilities: readonly Capability[];
  cloud?: CloudProvider;
  /** The 1.x Express cache and database values; undefined on every other backend. */
  expressCache?: "redis" | "none";
  expressDatabase?: "postgres";
}

const contexts = new WeakMap<object, { key: string; context: SelectionContext }>();

/**
 * The selection context of an engine view or a version 4 record. It is
 * cached per object and recomputed when the object's contents change.
 */
export function selectionContext(config: PraxisConfig | PraxisConfigV4): SelectionContext {
  const key = JSON.stringify(config);
  const cached = contexts.get(config);
  if (cached?.key === key) return cached.context;
  const record = normalizeConfig(config).config;
  const backend = record.backend;
  const stack = backend?.architecture === "server" ? backend.stack : undefined;
  const resolved = backend?.capabilities.resolved ?? [];
  const context: SelectionContext = {
    projectType: (stack === "django" || stack === "gin") && record.shape === "backend" ? "pro-backend" : record.shape,
    frontendLanguage: record.frontend?.language,
    backendLanguage: !backend
      ? undefined
      : stack === "django" ? "python" : stack === "gin" ? "go" : "typescript",
    framework: record.frontend?.framework,
    packageManager: record.packageManager,
    architecture: backend?.architecture,
    stack,
    platform: backend?.architecture === "serverless" ? backend.platform : undefined,
    capabilities: resolved,
    cloud: backend?.architecture === "server" ? backend.infrastructure.terraform ?? undefined : undefined,
    expressCache: stack === "express" ? (resolved.includes("redis-cache") ? "redis" : "none") : undefined,
    expressDatabase: stack === "express" ? "postgres" : undefined,
  };
  contexts.set(config, { key, context });
  return context;
}

function languageFor(scope: OutputScope | undefined, context: SelectionContext): string | undefined {
  if (scope === "frontend") return context.frontendLanguage;
  if (scope === "backend") return context.backendLanguage;
  return context.backendLanguage ?? context.frontendLanguage;
}

/** Selectors fixed by the project's stack: project type, architecture, stack, platform, language, framework. */
function stackMatches(selector: ManifestSelector & { scope?: OutputScope }, context: SelectionContext): boolean {
  const stack = selector.stack ?? (selector.proStack ? PRO_STACK_ALIASES[selector.proStack] : undefined);
  return (!selector.projectType || selector.projectType === context.projectType)
    && (!selector.architecture || selector.architecture === context.architecture)
    && (!stack || stack === context.stack)
    && (!selector.platform || selector.platform === context.platform)
    && (!selector.language || selector.language === languageFor(selector.scope, context))
    && (!selector.framework || selector.framework === context.framework);
}

/**
 * Capability and cloud selectors apply wherever there is a backend: the server
 * stacks, Supabase and Convex, whose capability entries sit in the same
 * pro.capability.<id> folders (selected by platform "supabase" or "convex";
 * config/transition.ts says which apply). Cloud selectors never match on a
 * serverless platform, which has no Terraform cloud.
 */
function capabilitySelectorsApply(context: SelectionContext): boolean {
  return context.architecture === "server" || context.platform === "supabase" || context.platform === "convex";
}

/** Does this manifest entry apply to this exact configuration? */
export function selectorMatches(
  selector: ManifestSelector & { scope?: OutputScope },
  context: SelectionContext,
): boolean {
  if (!stackMatches(selector, context)) return false;
  if (selector.packageManager && selector.packageManager !== context.packageManager) return false;
  if (selector.cache && selector.cache !== context.expressCache) return false;
  if (selector.database && selector.database !== context.expressDatabase) return false;
  if (selector.capability || selector.cloud) {
    if (!capabilitySelectorsApply(context)) return false;
    if (selector.capability && !context.capabilities.includes(selector.capability)) return false;
    if (selector.cloud && selector.cloud !== context.cloud) return false;
  }
  return true;
}

/**
 * Could this entry apply to a project with this stack once a different module
 * set is chosen? Selectors that pick a module choice (database, cache,
 * capability, cloud, package manager) are ignored, except where they can
 * never apply: capability and cloud off the server stacks, cache and database
 * off Express.
 */
export function selectorFitsStack(
  selector: ManifestSelector & { scope?: OutputScope },
  context: SelectionContext,
): boolean {
  if (!stackMatches(selector, context)) return false;
  if ((selector.capability || selector.cloud) && !capabilitySelectorsApply(context)) return false;
  // On Convex only the capabilities that apply there (spec 6.4) can ever be chosen.
  if (selector.capability && context.platform && serverlessRefusal(selector.capability, context.platform)) return false;
  if ((selector.cache || selector.database) && (context.stack === "django" || context.stack === "gin")) return false;
  return true;
}

const SELECTOR_VALUES: Partial<Record<keyof ManifestSelector, readonly string[]>> = {
  architecture: ["server", "serverless"],
  stack: ["express", "django", "gin"],
  platform: ["convex", "supabase"],
  proStack: ["python-django", "go-gin"],
  projectType: ["frontend", "backend", "fullstack", "pro-backend"],
  language: ["typescript", "javascript"],
};

/** Throws when a selector names a value no project can have (a typo such as stack "djano"). */
export function validateSelector(module: string, selector: ManifestSelector): void {
  for (const [key, allowed] of Object.entries(SELECTOR_VALUES) as Array<[keyof ManifestSelector, readonly string[]]>) {
    const value = selector[key];
    if (value !== undefined && !allowed.includes(value as string)) {
      throw new Error(`${module}: selector ${key} ${JSON.stringify(value)} is not one of ${allowed.join(", ")}`);
    }
  }
  if (selector.stack && selector.proStack && selector.stack !== PRO_STACK_ALIASES[selector.proStack]) {
    throw new Error(`${module}: selector stack ${selector.stack} and proStack ${selector.proStack} disagree`);
  }
}
