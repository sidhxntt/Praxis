import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { CAPABILITIES, CLOUD_PROVIDERS } from "./capabilities";
import { PraxisConfigV4 } from "./v4";

/*
 * Praxis 2.0 names modules after the new model (spec section 4.3), but most
 * of them are still served by the 1.x templates in cli/templates. This file
 * is the one place that says which template folder serves each new module ID
 * today, on which backend, and which modules are not available yet.
 *
 * How a module ID becomes template folders, for one backend:
 *
 *   1. A folder named exactly after the module ID (cli/templates/server.express,
 *      serverless.convex, ...) is used when it exists. This is how a slice that
 *      ships a new template takes over from the mapping without touching it.
 *      A manifest marked "status": "staged" does not take over yet: the template
 *      ships and is tested, but is wired in by a later slice.
 *      It does not apply to IDs that keep a 1.x folder name (database.postgres,
 *      auth.clerk, frontend.next, ...): that folder is the 1.x template, and the
 *      table says on which backends it serves. Nor does it apply on a backend
 *      where PENDING names the module itself (foundation.core on Django).
 *   2. Otherwise TRANSITION names the folders that serve the ID on that backend.
 *      An empty list means another module's template already covers it.
 *   3. Otherwise PENDING says the module is not available yet: generation stops
 *      with NotAvailableYetError (exit code 2, nothing written), or, for a
 *      `skip` entry, the module composes nothing.
 *
 * When a template moves to its new name, delete its TRANSITION row; when a
 * pending module ships, delete its PENDING entry. The tests in
 * cli/tests/config/transition.test.ts check that every module the resolver
 * can produce is covered.
 */

/** Which backend a module is composed for; "none" is a frontend-only project. */
export type BackendKind = "none" | "express" | "django" | "gin" | "convex" | "supabase";

export function backendKind(config: PraxisConfigV4): BackendKind {
  const backend = config.backend;
  if (!backend) return "none";
  return backend.architecture === "server" ? backend.stack : backend.platform;
}

type Row = Partial<Record<BackendKind | "*", readonly string[]>>;

const PRO_STACKS = (folders: readonly string[]): Row => ({ django: folders, gin: folders });

/** New module ID -> the 1.x template folders that serve it, per backend ("*" for every backend). */
export const TRANSITION: Readonly<Record<string, Row>> = {
  // A serverless full-stack project's root (workspace package.json, README,
  // CI) is written by serverless.convex or serverless.supabase themselves:
  // the platform folder sits at the root beside frontend/ (spec 8.1).
  "workspace.fullstack": { express: ["base.workspace"], convex: [], supabase: [] },
  "server.django": { django: ["pro.core", "pro.django"] },
  "server.gin": { gin: ["pro.core", "pro.gin"] },
  // PostgreSQL (Prisma on Express) is part of the server stack templates themselves.
  "database.postgres": { express: [], django: [], gin: [] },
  "auth.jwt": { express: ["auth.self-hosted"], ...PRO_STACKS(["pro.capability.jwt-auth"]) },
  "auth.clerk": { express: ["auth.clerk"] },
  "auth.supabase": { express: ["auth.supabase"] },
  "auth.social": PRO_STACKS(["pro.capability.social-auth"]),
  "auth.fine-grained": PRO_STACKS(["pro.capability.fine-grained-auth"]),
  "capability.redis-cache": { express: ["cache.redis"], ...PRO_STACKS(["pro.capability.redis-cache"]) },
  ...Object.fromEntries(
    CAPABILITIES.filter(
      (capability) =>
        !["jwt-auth", "social-auth", "fine-grained-auth", "redis-cache", "kubernetes", "terraform"].includes(capability),
    ).map((capability) => [`capability.${capability}`, PRO_STACKS([`pro.capability.${capability}`])]),
  ),
  // server.express writes its own Compose file (the API, PostgreSQL, the migrate job and
  // the services capabilities add) until the language-neutral infra templates (spec 7.4).
  "infra.compose": { express: [], ...PRO_STACKS(["pro.compose"]) },
  "infra.kubernetes": PRO_STACKS(["pro.kubernetes"]),
  "infra.terraform.shared": PRO_STACKS(["pro.terraform.shared"]),
  ...Object.fromEntries(
    CLOUD_PROVIDERS.map((cloud) => [`infra.terraform.${cloud}`, PRO_STACKS([`pro.terraform.${cloud}`])]),
  ),
};

/**
 * Families whose IDs did not change: frontend.*, styling.*, ui.* everywhere;
 * deployment.* for Express and frontends, and the frontend hosts (Vercel,
 * Netlify) beside a serverless backend, which its platform deploys.
 */
function sameNameRow(id: string): Row | undefined {
  if (/^(frontend|styling|ui)\./.test(id)) return { "*": [id] };
  if (id === "deployment.vercel" || id === "deployment.netlify") {
    return { express: [id], none: [id], convex: [id], supabase: [id] };
  }
  if (id.startsWith("deployment.")) return { express: [id], none: [id] };
  return undefined;
}

export interface PendingEntry {
  /** A module ID, or a family such as "capability.*". */
  module: string;
  /** The backends it is pending on; every backend when left out. */
  on?: readonly BackendKind[];
  /** Why, and what to choose instead, as the end of one sentence. */
  reason: string;
  /** Compose nothing for it instead of stopping generation. */
  skip?: true;
}

const EXPRESS_CAPABILITY_REASON =
  "Express gains the operational capabilities in phase 2 (redis-cache is available now); choose --stack django or --stack gin for them now";

/** The one list of modules this build cannot compose yet. */
export const PENDING: readonly PendingEntry[] = [
  {
    module: "foundation.core",
    on: ["none", "django", "gin"],
    skip: true,
    reason: "the architecture record and the agent files written from it cover Express in this build; Django and Gin get them with the restructured stacks (phase 3), and frontend-only projects keep the agent files written as in 1.x",
  },
  {
    module: "workspace.fullstack",
    on: ["django", "gin"],
    reason: "full-stack projects pair a frontend with Express, Convex or Supabase in this build; choose --stack express, --architecture serverless, or a backend-only project",
  },
  {
    module: "auth.clerk",
    on: ["django", "gin"],
    reason: "Clerk on Django and Gin arrives with the restructured stacks; choose --auth jwt or --auth none",
  },
  {
    module: "auth.supabase",
    on: ["django", "gin"],
    reason: "Supabase Auth on Django and Gin arrives with the restructured stacks; choose --auth jwt or --auth none",
  },
  {
    module: "auth.social",
    on: ["express"],
    reason: "social sign-in on Express arrives with the Express capabilities; choose --stack django or --stack gin for it now",
  },
  {
    module: "auth.fine-grained",
    on: ["express"],
    reason: "fine-grained permissions on Express arrive with the Express capabilities; choose --stack django or --stack gin for them now",
  },
  // One entry per capability, so the slice that brings a capability to Express
  // deletes only its own line (spec 15, phase 2). An entry naming the module
  // beats the module's own folder, so a capability folder cannot take over
  // before its slice removes the line. redis-cache is served on Express today
  // (cache.redis), so it has none.
  { module: "capability.background-jobs", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  { module: "capability.scheduled-jobs", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  { module: "capability.email-tasks", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  { module: "capability.object-storage", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  { module: "capability.search", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  { module: "capability.realtime", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  { module: "capability.kafka", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  { module: "capability.feature-flags", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  { module: "capability.seed-data", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  { module: "capability.sentry", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  { module: "capability.prometheus", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  { module: "capability.opentelemetry", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  { module: "capability.elk", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  { module: "capability.synthetic-monitoring", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  { module: "capability.load-testing", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  { module: "capability.compliance-audit", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  { module: "capability.nginx", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  { module: "capability.autoscaling", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  { module: "capability.high-availability", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  { module: "capability.edge-protection", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  { module: "capability.database-resilience", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  { module: "capability.disaster-recovery", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  { module: "capability.cloud-secrets", on: ["express"], reason: EXPRESS_CAPABILITY_REASON },
  {
    module: "infra.*",
    on: ["express"],
    reason: "Kubernetes and Terraform for Express arrive with the language-neutral infrastructure templates; choose --stack django or --stack gin for them now",
  },
  {
    module: "auth.clerk",
    on: ["convex", "supabase"],
    reason: "Clerk beside Convex or Supabase needs the Clerk session wired into each frontend's platform client, which arrives with the serverless auth slice; choose --auth platform for now (both platforms accept Clerk-issued tokens later without a migration)",
  },
  {
    module: "auth.social",
    on: ["convex", "supabase"],
    reason: "social sign-in on Convex and Supabase is configured in the auth provider and arrives as a module with the serverless capabilities; leave the social auth option out for now",
  },
  {
    module: "auth.fine-grained",
    on: ["convex", "supabase"],
    reason: "role checks on Convex (requireRole in convex/_shared/auth.ts) and RLS role claims on Supabase arrive as a module with the serverless capabilities; leave the fine-grained auth option out for now",
  },
  {
    module: "capability.*",
    on: ["convex", "supabase"],
    reason: "the capabilities that apply on a serverless platform (spec 6.4) get their Convex and Supabase implementations in a later phase 4 slice; choose no capabilities with --architecture serverless for now",
  },
  {
    module: "deployment.docker",
    on: ["convex", "supabase"],
    reason: "a Docker image of the frontend beside a serverless backend arrives with the full-stack Compose work (phase 5); deploy the frontend with --deploy vercel or --deploy netlify, and the backend with its platform",
  },
  {
    module: "deployment.*",
    on: ["django", "gin"],
    reason: "Docker, Railway and Render targets for Django and Gin arrive with the restructured stacks; Django and Gin projects already ship Docker Compose and a Dockerfile",
  },
];

/** A configuration that needs a module this build cannot compose yet. Nothing is written. */
export class NotAvailableYetError extends Error {
  readonly exitCode = 2;
  constructor(readonly module: string, readonly backend: BackendKind, reason: string) {
    super(
      `${module}${backend === "none" ? "" : ` (on ${backend})`} is not available yet in this build: ${reason}.`,
    );
    this.name = "NotAvailableYetError";
  }
}

export function pendingEntry(id: string, backend: BackendKind): PendingEntry | undefined {
  return PENDING.find((entry) => {
    const matches = entry.module.endsWith(".*")
      ? id.startsWith(entry.module.slice(0, -1))
      : entry.module === id;
    return matches && (!entry.on || entry.on.includes(backend));
  });
}

/**
 * Module IDs that keep a 1.x folder name (database.postgres, auth.clerk,
 * frontend.next, deployment.docker, ...). auth.jwt, auth.social and
 * auth.fine-grained are new names in an old family.
 */
function isLegacyFolderName(id: string): boolean {
  return /^(base|backend|database|auth|cache|deployment|frontend|styling|ui|pro)\./.test(id)
    && !/^auth\.(jwt|social|fine-grained)$/.test(id);
}

/** A folder named after the module ID takes over unless its manifest is marked staged. */
function ownTemplateIsLive(manifestPath: string): boolean {
  if (!existsSync(manifestPath)) return false;
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8")) as { status?: unknown };
  return manifest.status !== "staged";
}

export type Resolution =
  | { kind: "folders"; folders: readonly string[]; via: "own" | "transition" }
  | { kind: "skip"; reason: string };

/**
 * How one module is composed on one backend; throws NotAvailableYetError for
 * pending modules. A PENDING entry that names the module itself (not a family
 * such as capability.*) on this backend wins over the module's own folder:
 * foundation.core ships a folder for Express while Django, Gin and
 * frontend-only projects keep the 1.x agent files.
 */
export function resolveTemplate(id: string, backend: BackendKind, templatesRoot: string): Resolution {
  const pending = pendingEntry(id, backend);
  const named = pending !== undefined && pending.module === id;
  if (!named && !isLegacyFolderName(id) && ownTemplateIsLive(path.join(templatesRoot, id, "manifest.json"))) {
    return { kind: "folders", folders: [id], via: "own" };
  }
  const row = TRANSITION[id] ?? sameNameRow(id);
  const folders = row?.[backend] ?? row?.["*"];
  if (folders && !named) return { kind: "folders", folders, via: "transition" };
  if (pending?.skip) return { kind: "skip", reason: pending.reason };
  if (pending) throw new NotAvailableYetError(id, backend, pending.reason);
  throw new Error(`Praxis has no template for module ${id} on ${backend}; this is a bug in config/transition.ts`);
}

const FRONTEND_FAMILY = /^(frontend|styling|ui)\./;

/**
 * The order the composer applies modules in. The frontend modules come right
 * after the workspace and before the backend, as in 1.x: the server stack,
 * auth.clerk and auth.supabase wire the frontend they serve (its API client,
 * auth provider and pages) by writing and patching files the frontend module
 * writes. The module IDs recorded in praxis.config.json keep the 2.0 order.
 */
export function compositionOrder(modules: readonly string[]): string[] {
  const frontend = modules.filter((id) => FRONTEND_FAMILY.test(id));
  if (frontend.length === 0) return [...modules];
  const rest = modules.filter((id) => !FRONTEND_FAMILY.test(id));
  const workspace = rest[0] === "workspace.fullstack" ? 1 : 0;
  return [...rest.slice(0, workspace), ...frontend, ...rest.slice(workspace)];
}

/** The template folders that compose `modules` on `backend`, in order, without duplicates. */
export function templateFolders(
  modules: readonly string[],
  backend: BackendKind,
  templatesRoot: string,
): string[] {
  // The backend itself first, so a configuration this build cannot compose
  // is refused for its backend (serverless.convex) before anything around it.
  const stack = modules.find((id) => id.startsWith("server.") || id.startsWith("serverless."));
  if (stack) resolveTemplate(stack, backend, templatesRoot);
  const folders: string[] = [];
  for (const id of compositionOrder(modules)) {
    const resolution = resolveTemplate(id, backend, templatesRoot);
    if (resolution.kind === "skip") continue;
    for (const folder of resolution.folders) if (!folders.includes(folder)) folders.push(folder);
  }
  return folders;
}

/** Where the shipped templates live: cli/templates, two levels above src/config and dist/config. */
export function defaultTemplatesRoot(): string {
  return path.resolve(__dirname, "../../templates");
}
