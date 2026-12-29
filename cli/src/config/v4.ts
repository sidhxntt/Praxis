import { z } from "zod";
import { createPathMatcher } from "../lifecycle/tree";
import {
  AUTH_CAPABILITIES,
  CAPABILITIES,
  Capability,
  canonicalCapabilities,
  CLOUD_PROVIDERS,
  CloudProvider,
  resolveCapabilities,
  SERVERLESS_PLATFORMS,
  ServerlessPlatform,
  serverlessRefusal,
} from "./capabilities";
import { assertValidProjectName, nameTargetsFor } from "./name";
import { nearestValue, unsupportedUiStyle, unsupportedValue, UnsupportedValueError } from "./suggest";
import { supportsUiTemplate, UI_STYLE_IDS, UiStyleId, unsupportedUiTemplateMessage } from "../ui/catalog";
import { ConfigError } from "./errors";

/*
 * Schema version 4: one record shape for every Praxis project (spec section
 * 4.2). The backend is a discriminated union on `architecture`: a server stack
 * (Express, Django, Gin) or a serverless platform (Convex, Supabase).
 *
 * The Zod schema below is the authority. `parseConfigV4` adds the
 * compatibility checks (each with a one-line reason), recomputes the resolved
 * capabilities and returns the record in canonical form, so the same choices
 * always serialise to the same bytes. `praxiflow schema` prints the JSON
 * Schema generated from it (cli/jsonSchema.ts).
 */

export const SCHEMA_VERSION_4 = 4 as const;

export const SHAPES = ["fullstack", "backend", "frontend"] as const;
export type Shape = (typeof SHAPES)[number];

export const ARCHITECTURES = ["server", "serverless"] as const;
export type Architecture = (typeof ARCHITECTURES)[number];

export const SERVER_STACKS = ["express", "django", "gin"] as const;
export type ServerStack = (typeof SERVER_STACKS)[number];

export { SERVERLESS_PLATFORMS };
export type { ServerlessPlatform };

/** PostgreSQL is the only server database (F2). */
export const SERVER_DATABASES = ["postgres"] as const;
export type ServerDatabase = (typeof SERVER_DATABASES)[number];

export const SERVER_AUTH_PROVIDERS = ["none", "jwt", "clerk", "supabase"] as const;
export type ServerAuthProvider = (typeof SERVER_AUTH_PROVIDERS)[number];

export const SERVERLESS_AUTH_PROVIDERS = ["platform", "clerk"] as const;
/** The frontends Clerk on Convex supports: ConvexProviderWithClerk is a React provider. */
export const CONVEX_CLERK_FRAMEWORKS = ["next", "vite"] as const;
export type ServerlessAuthProvider = (typeof SERVERLESS_AUTH_PROVIDERS)[number];

export const ENVIRONMENTS = ["dev", "prod", "preview"] as const;
export type Environment = (typeof ENVIRONMENTS)[number];

export const FRONTEND_LANGUAGES = ["typescript", "javascript"] as const;
export type FrontendLanguage = (typeof FRONTEND_LANGUAGES)[number];

export const FRONTEND_FRAMEWORKS_V4 = ["next", "vite", "vue", "astro", "angular"] as const;
export type FrontendFrameworkV4 = (typeof FRONTEND_FRAMEWORKS_V4)[number];

export const STYLINGS_V4 = ["tailwind-shadcn"] as const;

export const PACKAGE_MANAGERS_V4 = ["npm", "pnpm", "yarn", "bun"] as const;
export type PackageManagerV4 = (typeof PACKAGE_MANAGERS_V4)[number];

/** Every deployment target, in the order Praxis composes them. */
export const DEPLOYMENT_TARGETS_V4 = ["vercel", "netlify", "railway", "render", "docker"] as const;
export type DeploymentTargetV4 = (typeof DEPLOYMENT_TARGETS_V4)[number];

/** Targets that host a server backend. */
export const BACKEND_DEPLOYMENT_TARGETS = ["railway", "render", "docker"] as const satisfies readonly DeploymentTargetV4[];
/** Targets that host a frontend. */
export const FRONTEND_DEPLOYMENT_TARGETS = ["vercel", "netlify", "docker"] as const satisfies readonly DeploymentTargetV4[];

const CAPABILITY_ENUM = z.enum(CAPABILITIES);

const deploymentList = z
  .array(z.string())
  .default([])
  .describe(
    "Deployment targets, in any order; Praxis writes them in composition order (vercel, netlify, railway, render, docker). An empty list writes no deployment files.",
  );

const capabilities = z
  .strictObject({
    requested: z
      .array(CAPABILITY_ENUM)
      .default([])
      .describe(
        "Capabilities you asked for. The authentication capabilities (jwt-auth, social-auth, fine-grained-auth) are chosen through backend.auth, and kubernetes and terraform through backend.infrastructure. Praxis writes the list in catalog order.",
      ),
    resolved: z
      .array(CAPABILITY_ENUM)
      .optional()
      .describe(
        "What the requested capabilities, the authentication answers and the infrastructure resolve to, with everything they imply, in catalog order. Praxis computes and writes it; when present it must match.",
      ),
  })
  .default({ requested: [] })
  .describe("Operational capabilities.");

const serverAuth = z
  .strictObject({
    provider: z
      .enum(SERVER_AUTH_PROVIDERS)
      .describe("none, jwt (built-in accounts with JWT tokens: capability jwt-auth), clerk or supabase (hosted sign-in)."),
    social: z
      .boolean()
      .default(false)
      .describe("Social sign-in (Google, GitHub, ...): capability social-auth. With provider none or jwt; Clerk and Supabase Auth include it."),
    fineGrained: z
      .boolean()
      .default(false)
      .describe("Roles and per-object permissions: capability fine-grained-auth. Needs provider jwt."),
  })
  .describe("Authentication.");

const serverlessAuth = z
  .strictObject({
    provider: z
      .enum(SERVERLESS_AUTH_PROVIDERS)
      .describe("platform (Convex Auth or Supabase Auth) or clerk."),
    social: z
      .boolean()
      .default(false)
      .describe("Enable social sign-in in the platform's auth or Clerk."),
    fineGrained: z
      .boolean()
      .default(false)
      .describe("Roles and permissions: role checks in Convex model helpers, or RLS policies with role claims on Supabase."),
  })
  .describe("Authentication.");

export const serverBackendSchema = z
  .strictObject({
    architecture: z.literal("server"),
    stack: z
      .enum(SERVER_STACKS)
      .describe("express (TypeScript + Express), django (Python + Django REST Framework) or gin (Go + Gin)."),
    database: z
      .enum(SERVER_DATABASES)
      .default("postgres")
      .describe("PostgreSQL, the only server database."),
    auth: serverAuth,
    capabilities,
    infrastructure: z
      .strictObject({
        kubernetes: z
          .boolean()
          .default(false)
          .describe("Kubernetes manifests, chosen directly. Capabilities that run on Kubernetes (autoscaling, high-availability, cloud-secrets) and Terraform add it to capabilities.resolved on their own."),
        terraform: z
          .enum(CLOUD_PROVIDERS)
          .nullable()
          .default(null)
          .describe("Terraform for a managed cluster and database on aws, azure or gcp; null for none. Required when a capability implies Terraform."),
      })
      .default({ kubernetes: false, terraform: null })
      .describe("Infrastructure beyond Docker Compose, which every server project has."),
    deployment: deploymentList.describe(
      "Targets that host the backend: docker, railway, render. An empty list writes no deployment files.",
    ),
  })
  .describe("A server backend.");

export const serverlessBackendSchema = z
  .strictObject({
    architecture: z.literal("serverless"),
    platform: z.enum(SERVERLESS_PLATFORMS).describe("convex or supabase."),
    auth: serverlessAuth,
    capabilities,
    environments: z
      .array(z.enum(ENVIRONMENTS))
      .default(["dev", "prod"])
      .describe("Deployments of the platform: dev and prod, optionally preview."),
  })
  .describe("A serverless backend.");

export const backendSchema = z.discriminatedUnion("architecture", [serverBackendSchema, serverlessBackendSchema]);

const uiSchema = z
  .discriminatedUnion("mode", [
    z.strictObject({ mode: z.literal("starter") }),
    z.strictObject({ mode: z.literal("template"), style: z.enum(UI_STYLE_IDS) }),
  ])
  .default({ mode: "starter" })
  .describe("Landing page: the plain starter, or a landing-page template (each ships for the frameworks praxiflow options lists for it).");

export const frontendSchema = z
  .strictObject({
    framework: z.enum(FRONTEND_FRAMEWORKS_V4).describe("next, vite (React), vue, astro or angular."),
    language: z
      .enum(FRONTEND_LANGUAGES)
      .default("typescript")
      .describe("typescript or javascript. Angular is TypeScript only. Server backends are always TypeScript (F1)."),
    styling: z.enum(STYLINGS_V4).default("tailwind-shadcn").describe("Tailwind CSS with shadcn/ui."),
    ui: uiSchema,
    deployment: deploymentList.describe(
      "Targets that host the frontend: vercel, netlify, docker. An empty list writes no deployment files.",
    ),
  })
  .describe("The web frontend.");

const provenance = {
  $schema: z.string().optional().describe("URL of this schema, for editors."),
  praxisVersion: z
    .string()
    .regex(/^\d+\.\d+\.\d+[0-9A-Za-z.+-]*$/)
    .optional()
    .describe("Version of Praxis that wrote the record. Rerun with npx praxiflow@<praxisVersion> for an identical result."),
  modules: z
    .array(z.string().regex(/^[a-z0-9][a-z0-9.-]*$/))
    .optional()
    .describe("Provenance: the module IDs this Praxis version resolved, in composition order. Praxis resolves them again when it reads the file and notes any difference."),
  fingerprints: z
    .string()
    .regex(/^sha256:[0-9a-f]{64}$/)
    .optional()
    .describe("Provenance: the SHA-256 of praxis.fingerprints.json, which records a SHA-256 of every file as Praxis wrote it."),
};

/** The records Praxis reads the project from: no exclude pattern may cover one. */
const RECORD_FILES = ["praxis.config.json", "praxis.architecture.json", "praxis.fingerprints.json"];

const excludeSchema = z
  .array(z.string().min(1).regex(/^[^\s\\#][^\n\\]*$/, { message: "must be a gitignore-style pattern with forward slashes, such as .github/workflows/ci.yml" }))
  .superRefine((patterns, context) => {
    const covers = createPathMatcher(patterns);
    for (const file of RECORD_FILES) {
      if (covers(file)) context.addIssue({ code: "custom", message: `no pattern may cover ${file}, which every Praxis command reads` });
    }
  })
  .describe("Foundation files this project does without, or keeps as its own: gitignore-style patterns from the project root, such as .github/workflows/ci.yml or k8s/. doctor, verify, diff, upgrade, sync and add leave the files they cover alone. Praxis writes the list only when it adopts a project; add to it by hand.");

/** Run-time flags: allowed on an in-memory configuration, never written. */
const runTime = {
  installDependencies: z.boolean().optional().describe("Deprecated and ignored when read. A per-run choice: pass --no-install instead."),
  initializeGit: z.boolean().optional().describe("Deprecated and ignored when read. A per-run choice: pass --no-git instead."),
};

/** The structure of a version 4 record, before the compatibility checks. */
export const configV4Shape = z.strictObject({
  ...provenance,
  schemaVersion: z.literal(SCHEMA_VERSION_4).describe("Format version. Praxis writes 4; versions 1, 2 and 3 are still read."),
  name: z
    .string()
    .describe("Project and folder name. Lowercase letters, digits and hyphens work for every target; npm, Docker Compose, Kubernetes and Terraform each add rules that Praxis checks and explains."),
  shape: z.enum(SHAPES).describe("What you are building: fullstack (frontend and backend), backend or frontend."),
  backend: backendSchema.optional().describe("The backend. Required for fullstack and backend projects; not allowed for frontend projects."),
  frontend: frontendSchema.optional().describe("The web frontend. Required for fullstack and frontend projects; not allowed for backend projects."),
  packageManager: z
    .enum(PACKAGE_MANAGERS_V4)
    .optional()
    .describe("npm, pnpm, yarn (Yarn 1) or bun. For the Node parts: required with a frontend, an Express backend or a serverless backend; not used by a Django or Gin backend on its own."),
  packageManagerVersion: z
    .string()
    .regex(/^\d+\.\d+\.\d+$/)
    .optional()
    .describe("Exact release of the package manager, written to package.json's packageManager field and used by the Dockerfiles, CI and deploy files. Yarn must be 1.x."),
  exclude: excludeSchema.optional(),
  ...runTime,
});

export type ConfigV4Input = z.input<typeof configV4Shape>;
type Parsed = z.output<typeof configV4Shape>;

export interface ServerAuth {
  provider: ServerAuthProvider;
  social: boolean;
  fineGrained: boolean;
}

export interface ServerlessAuth {
  provider: ServerlessAuthProvider;
  social: boolean;
  fineGrained: boolean;
}

export interface CapabilitySelection {
  requested: Capability[];
  resolved: Capability[];
}

export interface ServerBackend {
  architecture: "server";
  stack: ServerStack;
  database: ServerDatabase;
  auth: ServerAuth;
  capabilities: CapabilitySelection;
  infrastructure: { kubernetes: boolean; terraform: CloudProvider | null };
  deployment: DeploymentTargetV4[];
}

export interface ServerlessBackend {
  architecture: "serverless";
  platform: ServerlessPlatform;
  auth: ServerlessAuth;
  capabilities: CapabilitySelection;
  environments: Environment[];
}

export type BackendV4 = ServerBackend | ServerlessBackend;

export type FrontendUiV4 = { mode: "starter" } | { mode: "template"; style: UiStyleId };

export interface FrontendV4 {
  framework: FrontendFrameworkV4;
  language: FrontendLanguage;
  styling: "tailwind-shadcn";
  ui: FrontendUiV4;
  deployment: DeploymentTargetV4[];
}

/** A validated, canonical schema version 4 configuration. */
export interface PraxisConfigV4 {
  $schema?: string;
  schemaVersion: 4;
  praxisVersion?: string;
  name: string;
  shape: Shape;
  backend?: BackendV4;
  frontend?: FrontendV4;
  packageManager?: PackageManagerV4;
  packageManagerVersion?: string;
  /**
   * Foundation files the project does without, or keeps as its own, as
   * gitignore-style patterns from the project root (".github/workflows/ci.yml",
   * "k8s/"). doctor, verify, diff, upgrade, sync and add leave the files they
   * cover alone: not missing, not changed, never written. Absent from every
   * project create writes.
   */
  exclude?: string[];
  modules?: string[];
  fingerprints?: string;
  /** Run-time only; never persisted. */
  installDependencies?: boolean;
  /** Run-time only; never persisted. */
  initializeGit?: boolean;
}

/** True when the value looks like a version 4 record (it has "shape", not the 1.x "projectType"). */
export function isConfigV4Like(value: unknown): boolean {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  if ("shape" in record) return true;
  return record.schemaVersion === SCHEMA_VERSION_4 && !("projectType" in record);
}

/**
 * Validates a schema version 4 configuration: structure, then every
 * compatibility rule, each failing with one precise sentence (and the valid
 * values where a value is wrong). Returns the canonical record: defaults
 * filled, lists in catalog order and resolved capabilities recomputed.
 */
export function parseConfigV4(input: unknown): PraxisConfigV4 {
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new ConfigError("configuration must be an object");
  }
  const result = configV4Shape.safeParse(input, { reportInput: true });
  if (!result.success) throw issueError(result.error.issues[0], input as Record<string, unknown>);
  return checkCompatibility(result.data);
}

/* ---------------------------------------------------------------------------
 * Compatibility rules
 * ------------------------------------------------------------------------- */

function checkCompatibility(parsed: Parsed): PraxisConfigV4 {
  const shape = parsed.shape;
  if (shape !== "frontend" && !parsed.backend) {
    throw new ConfigError(`backend configuration is required for a ${shape} project`);
  }
  if (shape === "frontend" && parsed.backend) {
    throw new ConfigError("backend configuration is not allowed in a frontend project");
  }
  if (shape !== "backend" && !parsed.frontend) {
    throw new ConfigError(`frontend configuration is required for a ${shape} project`);
  }
  if (shape === "backend" && parsed.frontend) {
    throw new ConfigError("frontend configuration is not allowed in a backend project");
  }

  const frontend = parsed.frontend ? checkFrontend(parsed.frontend, parsed.backend !== undefined) : undefined;
  const backend = parsed.backend
    ? parsed.backend.architecture === "server"
      ? checkServer(parsed.backend, frontend !== undefined)
      : checkServerless(parsed.backend)
    : undefined;
  if (backend?.architecture === "serverless" && backend.platform === "supabase" && backend.auth.provider === "clerk") {
    checkClerkOnSupabase(backend, frontend?.framework);
  }
  if (
    backend?.architecture === "serverless" && backend.platform === "convex" && backend.auth.provider === "clerk"
    && frontend && !(CONVEX_CLERK_FRAMEWORKS as readonly string[]).includes(frontend.framework)
  ) {
    throw new ConfigError(
      `Clerk on Convex is wired through ConvexProviderWithClerk, which Clerk and Convex ship for React (Next.js and Vite); ${frontend.framework} has no official Clerk binding for the Convex client yet. Choose --framework next or vite, or --auth platform (any OIDC provider, Clerk included, through convex/auth.config.ts)`,
    );
  }

  const nodeParts = Boolean(frontend) || backend?.architecture === "serverless"
    || (backend?.architecture === "server" && backend.stack === "express");
  if (nodeParts && parsed.packageManager === undefined) {
    throw unsupportedValue(
      "packageManager is required for the Node parts of this project",
      undefined,
      PACKAGE_MANAGERS_V4,
    );
  }
  if (!nodeParts && parsed.packageManager !== undefined) {
    const stack = backend?.architecture === "server" ? backend.stack : "backend";
    throw new ConfigError(
      `packageManager applies to Node parts, and a ${stack} backend on its own has none: remove packageManager (${stack === "django" ? "Django uses PDM" : "Gin uses Go modules"})`,
    );
  }
  if (parsed.packageManagerVersion !== undefined) {
    if (parsed.packageManager === undefined) {
      throw new ConfigError("packageManagerVersion is only allowed with packageManager");
    }
    if (parsed.packageManager === "yarn" && !parsed.packageManagerVersion.startsWith("1.")) {
      throw new ConfigError(
        `packageManagerVersion ${parsed.packageManagerVersion} is not Yarn 1: Praxis supports Yarn 1 (classic) only`,
      );
    }
  }

  const config: PraxisConfigV4 = {
    ...(parsed.$schema !== undefined ? { $schema: parsed.$schema } : {}),
    schemaVersion: SCHEMA_VERSION_4,
    ...(parsed.praxisVersion !== undefined ? { praxisVersion: parsed.praxisVersion } : {}),
    name: parsed.name,
    shape,
    ...(backend ? { backend } : {}),
    ...(frontend ? { frontend } : {}),
    ...(parsed.packageManager !== undefined ? { packageManager: parsed.packageManager } : {}),
    ...(parsed.packageManagerVersion !== undefined ? { packageManagerVersion: parsed.packageManagerVersion } : {}),
    ...(parsed.exclude !== undefined ? { exclude: [...parsed.exclude] } : {}),
    ...(parsed.modules !== undefined ? { modules: [...parsed.modules] } : {}),
    ...(parsed.fingerprints !== undefined ? { fingerprints: parsed.fingerprints } : {}),
    ...(parsed.installDependencies !== undefined ? { installDependencies: parsed.installDependencies } : {}),
    ...(parsed.initializeGit !== undefined ? { initializeGit: parsed.initializeGit } : {}),
  };
  assertValidProjectName(config.name, nameTargetsFor(config));
  return config;
}

function checkFrontend(frontend: NonNullable<Parsed["frontend"]>, hasBackend: boolean): FrontendV4 {
  if (frontend.framework === "angular" && frontend.language !== "typescript") {
    throw new ConfigError("Angular templates require TypeScript: set frontend.language to typescript");
  }
  if (frontend.ui.mode === "template" && !supportsUiTemplate(frontend.ui.style, frontend.framework)) {
    throw new ConfigError(unsupportedUiTemplateMessage(frontend.ui.style, frontend.framework));
  }
  const deployment = checkTargets(frontend.deployment, "frontend", FRONTEND_DEPLOYMENT_TARGETS, (target) =>
    hasBackend
      ? `${target} hosts a backend: list it in backend.deployment`
      : `${target} requires a backend project`,
  );
  return {
    framework: frontend.framework,
    language: frontend.language,
    styling: frontend.styling,
    ui: frontend.ui.mode === "template" ? { mode: "template", style: frontend.ui.style } : { mode: "starter" },
    deployment,
  };
}

function checkTargets(
  targets: readonly string[],
  side: "frontend" | "backend",
  allowed: readonly DeploymentTargetV4[],
  otherSide: (target: string) => string,
): DeploymentTargetV4[] {
  for (const target of targets) {
    if ((allowed as readonly string[]).includes(target)) continue;
    if ((DEPLOYMENT_TARGETS_V4 as readonly string[]).includes(target)) throw new ConfigError(otherSide(target));
    throw unsupportedValue(`${side}.deployment contains an unsupported target`, target, allowed);
  }
  if (new Set(targets).size !== targets.length) {
    throw new ConfigError(`${side}.deployment targets must be unique`);
  }
  return DEPLOYMENT_TARGETS_V4.filter((target) => targets.includes(target));
}

const AUTH_FIELD: Record<(typeof AUTH_CAPABILITIES)[number], string> = {
  "jwt-auth": 'set backend.auth.provider to "jwt"',
  "social-auth": "set backend.auth.social to true",
  "fine-grained-auth": "set backend.auth.fineGrained to true",
};

function checkRequested(requested: readonly Capability[], where: string): Capability[] {
  for (const capability of requested) {
    if ((AUTH_CAPABILITIES as readonly string[]).includes(capability)) {
      throw new ConfigError(
        `${capability} is chosen through the authentication question, not ${where}: ${AUTH_FIELD[capability as (typeof AUTH_CAPABILITIES)[number]]}`,
      );
    }
    if (capability === "kubernetes") {
      throw new ConfigError(`kubernetes is chosen through the infrastructure question, not ${where}: set backend.infrastructure.kubernetes to true`);
    }
    if (capability === "terraform") {
      throw new ConfigError(
        `terraform is chosen through the infrastructure question, not ${where}: set backend.infrastructure.terraform to ${CLOUD_PROVIDERS.join(", ")}`,
      );
    }
  }
  if (new Set(requested).size !== requested.length) throw new ConfigError(`${where} must be unique`);
  return canonicalCapabilities(requested);
}

/** The first capability among `roots` whose closure brings in `target`, for error messages. */
function introducedBy(target: Capability, roots: readonly Capability[], keep?: (implied: Capability) => boolean): Capability | undefined {
  return roots.find((root) => root !== target && resolveCapabilities([root], keep).includes(target));
}

function checkResolved(given: Capability[] | undefined, expected: Capability[]): void {
  if (given === undefined) return;
  if (JSON.stringify(given) !== JSON.stringify(expected)) {
    throw new ConfigError(
      "backend.capabilities.resolved does not match what the requested capabilities, authentication and infrastructure resolve to; "
        + `expected resolved: ${JSON.stringify(expected)}. Leave it out and Praxis computes it.`,
    );
  }
}

/** The capabilities a server backend's answers select directly, before implications. */
export function serverRoots(backend: Pick<ServerBackend, "auth" | "capabilities" | "infrastructure">): Capability[] {
  const roots: Capability[] = [];
  if (backend.auth.provider === "jwt") roots.push("jwt-auth");
  if (backend.auth.social) roots.push("social-auth");
  if (backend.auth.fineGrained) roots.push("fine-grained-auth");
  roots.push(...backend.capabilities.requested);
  if (backend.infrastructure.kubernetes) roots.push("kubernetes");
  if (backend.infrastructure.terraform !== null) roots.push("terraform");
  return canonicalCapabilities(roots);
}

function checkServer(backend: Extract<NonNullable<Parsed["backend"]>, { architecture: "server" }>, hasFrontend: boolean): ServerBackend {
  const requested = checkRequested(backend.capabilities.requested, "backend.capabilities.requested");
  const { provider, social, fineGrained } = backend.auth;
  if (social && (provider === "clerk" || provider === "supabase")) {
    throw new ConfigError(
      `${provider === "clerk" ? "Clerk" : "Supabase Auth"} includes social sign-in: backend.auth.social applies to the built-in jwt provider (or none); set it to false`,
    );
  }
  if (fineGrained && provider !== "jwt") {
    throw new ConfigError('fine-grained permissions build on the built-in JWT accounts: set backend.auth.provider to "jwt"');
  }
  const infrastructure = {
    kubernetes: backend.infrastructure.kubernetes,
    terraform: backend.infrastructure.terraform,
  };
  const roots = serverRoots({ auth: backend.auth, capabilities: { requested, resolved: [] }, infrastructure });
  const resolved = resolveCapabilities(roots);
  if (resolved.includes("terraform") && infrastructure.terraform === null) {
    const by = introducedBy("terraform", roots);
    throw unsupportedValue(
      `${by ?? "a capability"} needs Terraform, which needs a cloud: set backend.infrastructure.terraform`,
      undefined,
      CLOUD_PROVIDERS,
    );
  }
  checkResolved(backend.capabilities.resolved, resolved);
  const deployment = checkTargets(backend.deployment, "backend", BACKEND_DEPLOYMENT_TARGETS, (target) =>
    hasFrontend
      ? `${target} hosts a frontend: list it in frontend.deployment`
      : `${target} requires a frontend project`,
  );
  // Railway runs Python and Go services (Dockerfile builds), but Praxis describes
  // the Railway project as code in .railway/railway.ts, which the railway npm
  // package runs: a Django or Gin backend on its own has no Node toolchain for it.
  if (deployment.includes("railway") && backend.stack !== "express" && !hasFrontend) {
    throw new ConfigError(
      `railway needs Node beside a ${backend.stack === "django" ? "Django" : "Gin"} backend: Praxis writes the Railway project as code (.railway/railway.ts, run by the railway npm package), and a ${backend.stack === "django" ? "Django" : "Gin"} backend on its own has no package.json. Choose --deploy render or docker, or a full-stack project (--type fullstack), where the workspace root carries it`,
    );
  }
  return {
    architecture: "server",
    stack: backend.stack,
    database: backend.database,
    auth: { provider, social, fineGrained },
    capabilities: { requested, resolved },
    infrastructure,
    deployment,
  };
}

/** Frontends whose Clerk SDK the Supabase client takes the session token from (auth.clerk). */
export const CLERK_SUPABASE_FRAMEWORKS = ["next", "vite"] as const;

/**
 * Capabilities that key rows to Supabase Auth users (auth.uid(), auth.users,
 * the access token hook): with Clerk the user id is auth.jwt() ->> 'sub', so
 * they are not offered beside Clerk in this build.
 */
export const CLERK_SUPABASE_REFUSALS: Readonly<Partial<Record<Capability, string>>> = {
  search: "search keys its documents to Supabase Auth users (auth.uid()); with --auth clerk on Supabase it is not offered yet",
  realtime: "realtime keys its messages to Supabase Auth users (auth.uid()); with --auth clerk on Supabase it is not offered yet",
  "object-storage": "object-storage keys its folder policies to Supabase Auth users (auth.uid()); with --auth clerk on Supabase it is not offered yet",
  "fine-grained-auth": "fine-grained-auth puts roles into Supabase Auth tokens (an access token hook); with Clerk, put roles in the Clerk session token instead (backend.auth.fineGrained false)",
};

function checkClerkOnSupabase(backend: ServerlessBackend, framework: string | undefined): void {
  // backend.auth.social turns on Supabase Auth's own providers, a second way
  // to sign in beside Clerk; the server stacks refuse it for the same reason.
  if (backend.auth.social) {
    throw new ConfigError("Clerk includes social sign-in: backend.auth.social applies to the platform's own auth (--auth platform); set it to false and enable social connections in Clerk");
  }
  if (framework !== undefined && !(CLERK_SUPABASE_FRAMEWORKS as readonly string[]).includes(framework)) {
    throw new ConfigError(
      `Clerk on Supabase needs a frontend whose Clerk SDK hands the session token to the Supabase client (${CLERK_SUPABASE_FRAMEWORKS.join(" or ")}); ${framework} has none in this build: choose --auth platform (Supabase Auth), or --framework next or vite`,
    );
  }
  for (const capability of backend.capabilities.resolved) {
    const reason = CLERK_SUPABASE_REFUSALS[capability];
    if (reason) throw new ConfigError(reason);
  }
}

function checkServerless(backend: Extract<NonNullable<Parsed["backend"]>, { architecture: "serverless" }>): ServerlessBackend {
  const platform = backend.platform;
  const requested = checkRequested(backend.capabilities.requested, "backend.capabilities.requested");
  for (const capability of requested) {
    const reason = serverlessRefusal(capability, platform);
    if (reason) throw new ConfigError(reason);
  }
  if (platform === "convex" && backend.auth.social && backend.auth.provider === "clerk") {
    throw new ConfigError("Clerk includes social sign-in (configure the connections in the Clerk dashboard): backend.auth.social applies to platform auth on Convex; set it to false");
  }
  const roots: Capability[] = [...requested];
  if (backend.auth.social) roots.push("social-auth");
  if (backend.auth.fineGrained) roots.push("fine-grained-auth");
  // On a platform, an implication whose target does not apply is provided by
  // the platform itself (its scheduler, its realtime, its identity).
  const keep = (implied: Capability) => !serverlessRefusal(implied, platform);
  const resolved = resolveCapabilities(roots, keep);
  checkResolved(backend.capabilities.resolved, resolved);
  const environments = backend.environments;
  if (new Set(environments).size !== environments.length) throw new ConfigError("backend.environments must be unique");
  for (const required of ["dev", "prod"] as const) {
    if (!environments.includes(required)) {
      throw new ConfigError(`backend.environments must include ${required} (dev and prod, optionally preview)`);
    }
  }
  return {
    architecture: "serverless",
    platform,
    auth: { provider: backend.auth.provider, social: backend.auth.social, fineGrained: backend.auth.fineGrained },
    capabilities: { requested, resolved },
    environments: ENVIRONMENTS.filter((environment) => environments.includes(environment)),
  };
}

/** The capability whose implication brought `capability` in, for plan screens and messages. */
export function impliedBy(capability: Capability, backend: BackendV4): Capability | undefined {
  const roots = backend.architecture === "server"
    ? serverRoots(backend)
    : [...backend.capabilities.requested,
      ...(backend.auth.social ? ["social-auth" as const] : []),
      ...(backend.auth.fineGrained ? ["fine-grained-auth" as const] : [])];
  if (roots.includes(capability)) return undefined;
  const keep = backend.architecture === "serverless"
    ? (implied: Capability) => !serverlessRefusal(implied, backend.platform)
    : undefined;
  return introducedBy(capability, roots, keep);
}

/* ---------------------------------------------------------------------------
 * Zod issues to errors a person or an agent can act on
 * ------------------------------------------------------------------------- */

type Issue = z.core.$ZodIssue;

function dotted(path: readonly PropertyKey[]): string {
  return path.map(String).join(".");
}

function valueAt(input: Record<string, unknown>, path: readonly PropertyKey[]): unknown {
  let current: unknown = input;
  for (const key of path) {
    if (!current || typeof current !== "object") return undefined;
    current = (current as Record<PropertyKey, unknown>)[key];
  }
  return current;
}

/** The keys an object at `path` may have, for "unknown key" messages. */
function allowedKeys(path: readonly PropertyKey[], input: Record<string, unknown>): string[] {
  const shapeKeys = (schema: z.ZodType): string[] => {
    const unwrapped = schema as unknown as { def: { innerType?: z.ZodType; shape?: Record<string, unknown> } };
    let current = unwrapped;
    while (current.def.innerType) current = current.def.innerType as unknown as typeof unwrapped;
    return Object.keys((current as unknown as { shape?: Record<string, unknown> }).shape ?? current.def.shape ?? {});
  };
  const key = path.map(String).join(".");
  const architecture = (valueAt(input, ["backend", "architecture"]) as string | undefined) ?? "server";
  const backend = architecture === "serverless" ? serverlessBackendSchema : serverBackendSchema;
  switch (key) {
    case "":
      return shapeKeys(configV4Shape);
    case "backend":
      return shapeKeys(backend);
    case "backend.auth":
      return shapeKeys(architecture === "serverless" ? serverlessAuth : serverAuth);
    case "backend.capabilities":
      return shapeKeys(capabilities);
    case "backend.infrastructure":
      return ["kubernetes", "terraform"];
    case "frontend":
      return shapeKeys(frontendSchema);
    case "frontend.ui":
      return valueAt(input, ["frontend", "ui", "mode"]) === "template" ? ["mode", "style"] : ["mode"];
    default:
      return [];
  }
}

function issueError(issue: Issue, input: Record<string, unknown>): Error {
  const where = dotted(issue.path);
  const received = valueAt(input, issue.path);
  switch (issue.code) {
    case "unrecognized_keys": {
      const key = issue.keys[0];
      const allowed = allowedKeys(issue.path, input);
      const section = where ? `${where} ` : "";
      const nearest = nearestValue(key, allowed);
      const error = new UnsupportedValueError(`unknown ${section}configuration key`, key, allowed, nearest);
      error.message = `unknown ${section}configuration key "${key}".${nearest ? ` Did you mean "${nearest}"?` : ""} Valid keys: ${allowed.join(", ")}`;
      return error;
    }
    case "invalid_value": {
      const values = issue.values.map((value) => String(value));
      if (where === "schemaVersion") return schemaVersionError(received);
      if (where === "frontend.ui.style") return unsupportedUiStyle(received, UI_STYLE_IDS);
      if (where === "backend.database" && received === "mongo") {
        return new UnsupportedValueError(
          "backend.database \"mongo\" is no longer offered: PostgreSQL is the only server database. For document-style data, use the serverless Convex backend",
          undefined,
          values,
          "postgres",
        );
      }
      return unsupportedValue(`${where} is unsupported`, received, values);
    }
    case "invalid_union": {
      const discriminator = (issue as { discriminator?: string }).discriminator;
      const options = ((issue as { options?: unknown[] }).options ?? []).map(String);
      if (discriminator) {
        const value = valueAt(input, [...issue.path]);
        if (value === undefined) {
          return unsupportedValue(`${where} is required`, undefined, options);
        }
        return unsupportedValue(`${where} must be ${options.join(" or ")}`, value, options);
      }
      return new ConfigError(`${where} is invalid`);
    }
    case "invalid_type":
      if (received === undefined) return new ConfigError(`${where} is required`);
      return new ConfigError(`${where} must be ${article(issue.expected)}; got ${JSON.stringify(received)}`);
    case "invalid_format":
      return new ConfigError(`${where} is malformed: ${formatHint(where)}; got ${JSON.stringify(received)}`);
    default:
      return new ConfigError(`${where || "configuration"}: ${issue.message}`);
  }
}

function article(expected: string): string {
  if (expected === "array") return "a list";
  if (expected === "object") return "an object";
  return `a ${expected}`;
}

function formatHint(where: string): string {
  if (where === "praxisVersion") return "a version string such as 2.0.0";
  if (where === "packageManagerVersion") return "an exact release such as 11.6.2";
  if (where === "fingerprints") return "\"sha256:\" followed by 64 hexadecimal digits";
  if (where.startsWith("modules")) return "Praxis module IDs such as \"server.express\"";
  if (where.startsWith("exclude")) return "a gitignore-style pattern with forward slashes, such as .github/workflows/ci.yml";
  return "see praxiflow schema";
}

function schemaVersionError(version: unknown): Error {
  if (typeof version === "number" && version > SCHEMA_VERSION_4) {
    return new ConfigError(
      `schemaVersion must be 4; this configuration uses schemaVersion ${version}, written by a newer Praxis. Run it with the version in its praxisVersion field: npx praxiflow@<praxisVersion>`,
    );
  }
  return new ConfigError(
    `schemaVersion must be 4 for a configuration with "shape" (versions 1 to 3 use "projectType"); got ${JSON.stringify(version) ?? "nothing"}`,
  );
}
