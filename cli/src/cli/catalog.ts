import {
  AUTH_CAPABILITIES,
  CAPABILITIES,
  Capability,
  CAPABILITY_IMPLICATIONS,
  CLOUD_PROVIDERS,
  INFRASTRUCTURE_CAPABILITIES,
  RECOMMENDED_CAPABILITIES,
  resolveCapabilities,
  serverlessRefusals,
} from "../config/capabilities";
import { PENDING } from "../config/transition";
import {
  ARCHITECTURES,
  Architecture,
  CLERK_SUPABASE_FRAMEWORKS,
  CLERK_SUPABASE_REFUSALS,
  CONVEX_CLERK_FRAMEWORKS,
  DEPLOYMENT_TARGETS_V4,
  ENVIRONMENTS,
  FRONTEND_FRAMEWORKS_V4,
  FRONTEND_LANGUAGES,
  PACKAGE_MANAGERS_V4,
  SCHEMA_VERSION_4,
  SERVER_AUTH_PROVIDERS,
  SERVER_DATABASES,
  SERVER_STACKS,
  SERVERLESS_AUTH_PROVIDERS,
  SERVERLESS_PLATFORMS,
  SHAPES,
  STYLINGS_V4,
} from "../config/v4";
import { frameworkList, UI_STYLES, uiTemplateFrameworks } from "../ui/catalog";

/**
 * Every question the builder asks, as data: the flag that answers it, the
 * allowed values with a plain-language description of each, the default used
 * when the flag is left out, and which projects it applies to. `praxiflow
 * options`, `--help`, the JSON Schema and the MCP server's list_options tool
 * all read this one table.
 *
 * Values marked `deprecated` are 1.x spellings that are still accepted: the
 * flag parser maps them to their 2.0 value and prints a one-line notice.
 */

/** What a project is: its shape. */
export type ProjectKind = "fullstack" | "frontend" | "backend";

export interface OptionValue {
  value: string;
  label: string;
  description: string;
  /** Set on a 1.x spelling that is still accepted: what to use instead. */
  deprecated?: string;
  /** On a landing-page template (--ui): the frontend frameworks it ships for. */
  frameworks?: readonly string[];
}

export interface Question {
  /** Key in the answers object, and in list_options output. */
  key: AnswerKey;
  flag: string;
  /** Where the answer lands in praxis.config.json (schema version 4). */
  configPath: string;
  question: string;
  /** The project shapes it applies to. */
  appliesTo: readonly ProjectKind[];
  /** The backend architectures it applies to; any (or none) when left out. */
  architectures?: readonly Architecture[];
  /** Whether the flag takes a comma-separated list. */
  multiple: boolean;
  values: readonly OptionValue[];
  /** What a run without this flag uses. */
  defaultDescription: string;
  /** Set on a 1.x flag that is still accepted: what to use instead. */
  deprecated?: string;
}

export type AnswerKey =
  | "type"
  | "architecture"
  | "stack"
  | "platform"
  | "language"
  | "framework"
  | "styling"
  | "ui"
  | "backend"
  | "database"
  | "auth"
  | "authOptions"
  | "cache"
  | "capabilities"
  | "infrastructure"
  | "cloud"
  | "environments"
  | "deploy"
  | "packageManager";

const ALL: readonly ProjectKind[] = ["fullstack", "frontend", "backend"];
const WITH_FRONTEND: readonly ProjectKind[] = ["fullstack", "frontend"];
const WITH_BACKEND: readonly ProjectKind[] = ["fullstack", "backend"];
const SERVER: readonly Architecture[] = ["server"];
const SERVERLESS: readonly Architecture[] = ["serverless"];

function values(
  ids: readonly string[],
  details: Record<string, [label: string, description: string]>,
): OptionValue[] {
  return ids.map((value) => {
    const [label, description] = details[value] ?? [value, ""];
    return { value, label, description };
  });
}

function deprecatedValue(value: string, label: string, description: string, deprecated: string): OptionValue {
  return { value, label, description, deprecated };
}

export const CAPABILITY_DETAILS: Record<Capability, [string, string]> = {
  "jwt-auth": ["JWT authentication", "Sign-up, login and token-protected endpoints. Chosen with --auth jwt."],
  "social-auth": ["Social authentication", "Sign in with Google, GitHub and other OAuth providers. Chosen with --auth-options social."],
  "fine-grained-auth": ["Fine-grained authorization", "Roles and per-object permissions; adds JWT auth. Chosen with --auth-options fine-grained."],
  "redis-cache": ["Redis caching", "A Redis cache for hot reads and rate limits."],
  "background-jobs": ["Background jobs", "A worker that runs slow work off the request path; adds Redis."],
  "scheduled-jobs": ["Scheduled jobs", "Cron-style recurring tasks; adds background jobs."],
  "email-tasks": ["Asynchronous email", "Send email from a background job; adds background jobs."],
  "object-storage": ["Object storage", "S3-compatible file and image uploads (Versity Gateway locally)."],
  search: ["Elasticsearch search", "Full-text search backed by Elasticsearch."],
  realtime: ["Realtime WebSockets", "Live updates over WebSockets; adds Redis."],
  kafka: ["Kafka event streaming", "Publish and consume events through Kafka."],
  "feature-flags": ["Feature flags", "Turn features on and off without a deploy."],
  "seed-data": ["Development seed data", "A command that fills the database with sample data."],
  sentry: ["Sentry error monitoring", "Report crashes and errors to Sentry."],
  prometheus: ["Prometheus metrics", "A /metrics endpoint for Prometheus."],
  opentelemetry: ["OpenTelemetry tracing", "Distributed traces through OpenTelemetry."],
  elk: ["ELK log aggregation", "Logstash and Filebeat configuration for shipping logs to Elasticsearch and Kibana."],
  "synthetic-monitoring": ["Synthetic uptime checks", "Blackbox probes that check the API from outside; adds Prometheus."],
  "load-testing": ["Load testing", "Load-test scripts (Locust for Django, k6 for Go)."],
  "compliance-audit": ["Compliance audit controls", "An audit log of who changed what."],
  nginx: ["Nginx reverse proxy", "Nginx in front of the API."],
  kubernetes: ["Kubernetes", "Kubernetes manifests for the API and its services. Chosen with --infrastructure kubernetes."],
  terraform: ["Terraform managed cloud", "Terraform for a managed cluster and database; adds Kubernetes, autoscaling, high availability, cloud secrets, edge protection and database resilience. Needs a cloud. Chosen with --infrastructure terraform."],
  autoscaling: ["Autoscaling", "A HorizontalPodAutoscaler; adds Kubernetes."],
  "high-availability": ["High availability", "Replicas, zone spread and a disruption budget; adds Kubernetes."],
  "edge-protection": ["Edge protection", "Managed edge protection in the Terraform baseline; adds Terraform."],
  "database-resilience": ["Database resilience", "Managed database resilience settings in the Terraform baseline; adds Terraform."],
  "disaster-recovery": ["Multi-region disaster recovery", "Backup and image replication to a second region; adds Terraform."],
  "cloud-secrets": ["Cloud secrets", "Secrets from the cloud provider through External Secrets Operator; adds Kubernetes."],
};

/*
 * What praxiflow feature offers a project Praxis did not generate (cli/feature.ts).
 */

/** Backend capabilities it gives as reference code. Infrastructure is not offered: it describes a whole Praxis project. */
export const REFERENCE_FEATURES: readonly Capability[] = CAPABILITIES.filter(
  (capability) => !resolveCapabilities([capability]).includes("kubernetes"),
);
export const FEATURES: readonly string[] = ["seo", "design", ...REFERENCE_FEATURES];
export const FEATURE_STACKS = [...SERVER_STACKS, ...SERVERLESS_PLATFORMS] as const;
export type FeatureStack = (typeof FEATURE_STACKS)[number];

/** One line per feature, for help and the MCP tool. */
export function featureDescription(feature: string): string {
  if (feature === "seo") return "Page tags, JSON-LD, robots.txt, sitemap.xml and llms.txt for a frontend.";
  if (feature === "design") return "The web design, brand, motion and three.js skills, for a coding agent.";
  return CAPABILITY_DETAILS[feature as Capability][1].replace(/\s*Chosen with [^.]*\.$/, "");
}

/** @deprecated Use CAPABILITY_DETAILS. */
export const PRO_CAPABILITY_DETAILS: Record<string, [string, string]> = CAPABILITY_DETAILS;

export const QUESTIONS: readonly Question[] = [
  {
    key: "type",
    flag: "--type",
    configPath: "shape",
    question: "What are you building?",
    appliesTo: ALL,
    multiple: false,
    values: [
      ...values(SHAPES, {
        fullstack: ["Full-stack", "A web frontend and a backend in one repository."],
        backend: ["Backend", "An API with no frontend."],
        frontend: ["Frontend", "A website or web app with no backend of its own."],
      }),
      deprecatedValue(
        "pro",
        "Production backend (1.x)",
        "The 1.x Django or Go API. Every backend is production-ready in 2.0.",
        "use --type backend --architecture server --stack django|gin",
      ),
    ],
    defaultDescription: "fullstack",
  },
  {
    key: "architecture",
    flag: "--architecture",
    configPath: "backend.architecture",
    question: "Architecture",
    appliesTo: WITH_BACKEND,
    multiple: false,
    values: values(ARCHITECTURES, {
      server: ["Server", "An API you run: Express, Django or Gin, with PostgreSQL and Docker Compose."],
      serverless: ["Serverless", "A managed backend platform: Convex or Supabase."],
    }),
    defaultDescription: "server",
  },
  {
    key: "stack",
    flag: "--stack",
    configPath: "backend.stack",
    question: "Language and framework",
    appliesTo: WITH_BACKEND,
    architectures: SERVER,
    multiple: false,
    values: [
      ...values(SERVER_STACKS, {
        express: ["TypeScript + Express", "A Node.js API in TypeScript; the reference layout."],
        django: ["Python + Django/DRF", "Django REST Framework; quick to build with and widely known."],
        gin: ["Go + Gin", "A compiled Go API; small, fast images and low memory use."],
      }),
      deprecatedValue("python-django", "Python + Django/DRF", "The 1.x name of django.", "use --stack django"),
      deprecatedValue("go-gin", "Go + Gin", "The 1.x name of gin.", "use --stack gin"),
    ],
    defaultDescription: "express (django with the deprecated --type pro)",
  },
  {
    key: "platform",
    flag: "--platform",
    configPath: "backend.platform",
    question: "Serverless platform",
    appliesTo: WITH_BACKEND,
    architectures: SERVERLESS,
    multiple: false,
    values: values(SERVERLESS_PLATFORMS, {
      convex: ["Convex", "A reactive TypeScript backend with its own document database, functions and scheduler."],
      supabase: ["Supabase", "PostgreSQL with row-level security, Edge Functions, Auth, Storage and Realtime."],
    }),
    defaultDescription: "convex",
  },
  {
    key: "language",
    flag: "--language",
    configPath: "frontend.language",
    question: "Frontend language",
    appliesTo: WITH_FRONTEND,
    multiple: false,
    values: values(FRONTEND_LANGUAGES, {
      typescript: ["TypeScript", "Typed JavaScript; catches mistakes before the code runs. Required by Angular."],
      javascript: ["JavaScript", "Plain JavaScript, no type checking. Frontends only: server backends are TypeScript, Python or Go."],
    }),
    defaultDescription: "typescript",
  },
  {
    key: "framework",
    flag: "--framework",
    configPath: "frontend.framework",
    question: "Frontend framework",
    appliesTo: WITH_FRONTEND,
    multiple: false,
    values: values(FRONTEND_FRAMEWORKS_V4, {
      next: ["Next.js", "React with routing and server rendering; the widest-used choice."],
      vite: ["Vite (React)", "A fast single-page React app."],
      vue: ["Vue", "Vue 3 single-page app."],
      astro: ["Astro", "Content-first sites such as blogs and docs; ships little JavaScript."],
      angular: ["Angular", "Google's batteries-included framework; TypeScript only."],
    }),
    defaultDescription: "next",
  },
  {
    key: "styling",
    flag: "--styling",
    configPath: "frontend.styling",
    question: "Styling",
    appliesTo: WITH_FRONTEND,
    multiple: false,
    values: values(STYLINGS_V4, {
      "tailwind-shadcn": ["Tailwind + shadcn/ui", "Utility CSS with copy-in components."],
    }),
    defaultDescription: "tailwind-shadcn",
  },
  {
    key: "ui",
    flag: "--ui",
    configPath: "frontend.ui",
    question: "Landing page template",
    appliesTo: WITH_FRONTEND,
    multiple: false,
    values: [
      { value: "starter", label: "Starter", description: "A plain Tailwind + shadcn starter page." },
      ...UI_STYLES.map((style) => ({
        value: style.id,
        label: style.label,
        description: `${style.description} (${style.theme}; ${style.traits.join(", ")}; ${frameworkList(style.frameworks)})`,
        frameworks: style.frameworks,
      })),
    ],
    defaultDescription: "starter",
  },
  {
    key: "backend",
    flag: "--backend",
    configPath: "backend.stack",
    question: "Backend framework",
    appliesTo: WITH_BACKEND,
    architectures: SERVER,
    multiple: false,
    values: values(["express"], { express: ["Express", "A Node.js HTTP API."] }),
    defaultDescription: "express",
    deprecated: "use --stack express",
  },
  {
    key: "database",
    flag: "--database",
    configPath: "backend.database",
    question: "Database",
    appliesTo: WITH_BACKEND,
    architectures: SERVER,
    multiple: false,
    values: values(SERVER_DATABASES, {
      postgres: ["PostgreSQL", "The only server database: migrations, locks, idempotency and readiness checks build on it."],
    }),
    defaultDescription: "postgres",
  },
  {
    key: "auth",
    flag: "--auth",
    configPath: "backend.auth.provider",
    question: "Authentication",
    appliesTo: WITH_BACKEND,
    multiple: false,
    values: [
      ...values(["none", "jwt", "clerk", "supabase", "platform"], {
        none: ["None", "No sign-in."],
        jwt: ["JWT (built-in)", "Email and password accounts in your database, with JWT tokens (capability jwt-auth). Server backends."],
        clerk: ["Clerk", "Hosted sign-in from Clerk; needs a Clerk account."],
        supabase: ["Supabase Auth", "Hosted sign-in from Supabase; needs a Supabase project. Server backends."],
        platform: ["Platform auth", "The serverless platform's own auth (Convex Auth, Supabase Auth). Serverless backends."],
      }),
      deprecatedValue("self-hosted", "Self-hosted", "The 1.x name of jwt.", "use --auth jwt"),
    ],
    defaultDescription: "jwt on a server backend, platform on a serverless one; with --capabilities and no --auth, jwt when the list has jwt-auth and none otherwise",
  },
  {
    key: "authOptions",
    flag: "--auth-options",
    configPath: "backend.auth.social, backend.auth.fineGrained",
    question: "Authentication options",
    appliesTo: WITH_BACKEND,
    multiple: true,
    values: [
      ...values(["social", "fine-grained"], {
        social: ["Social sign-in", "Google, GitHub and other OAuth providers (capability social-auth). With --auth jwt or none on a server backend."],
        "fine-grained": ["Fine-grained permissions", "Roles and per-object permissions (capability fine-grained-auth). Needs --auth jwt on a server backend."],
      }),
      { value: "none", label: "None", description: "Neither." },
    ],
    defaultDescription: "none (or what --capabilities lists)",
  },
  {
    key: "cache",
    flag: "--cache",
    configPath: "backend.capabilities.requested",
    question: "Cache",
    appliesTo: WITH_BACKEND,
    architectures: SERVER,
    multiple: false,
    values: values(["redis", "none"], {
      redis: ["Redis", "Capability redis-cache."],
      none: ["None", "No cache."],
    }),
    defaultDescription: "none",
    deprecated: "use --capabilities redis-cache",
  },
  {
    key: "capabilities",
    flag: "--capabilities",
    configPath: "backend.capabilities.requested",
    question: "Capabilities",
    appliesTo: WITH_BACKEND,
    multiple: true,
    values: [
      ...values(CAPABILITIES, CAPABILITY_DETAILS),
      { value: "recommended", label: "Recommended", description: "The set the builder pre-ticks: redis-cache, background-jobs, sentry, prometheus, opentelemetry, nginx (plus autoscaling, high-availability and cloud-secrets with kubernetes or terraform)." },
      { value: "none", label: "None", description: "No capabilities; the core API only." },
    ],
    defaultDescription: "recommended on Django and Gin; none on Express, Convex and Supabase (pass --capabilities recommended for the set the builder pre-ticks)",
  },
  {
    key: "infrastructure",
    flag: "--infrastructure",
    configPath: "backend.infrastructure",
    question: "Infrastructure",
    appliesTo: WITH_BACKEND,
    architectures: SERVER,
    multiple: false,
    values: values(["compose", "kubernetes", "terraform"], {
      compose: ["Docker Compose", "Compose only; every server project has it."],
      kubernetes: ["+ Kubernetes", "Kubernetes manifests too (capability kubernetes)."],
      terraform: ["+ Terraform", "A managed cluster and database through Terraform, with its Kubernetes manifests (capability terraform). Needs --cloud."],
    }),
    defaultDescription: "compose (or what --capabilities lists)",
  },
  {
    key: "cloud",
    flag: "--cloud",
    configPath: "backend.infrastructure.terraform",
    question: "Terraform cloud",
    appliesTo: WITH_BACKEND,
    architectures: SERVER,
    multiple: false,
    values: values(CLOUD_PROVIDERS, {
      aws: ["AWS", "Amazon Web Services."],
      azure: ["Azure", "Microsoft Azure."],
      gcp: ["GCP", "Google Cloud."],
    }),
    defaultDescription: "none; required when Terraform is part of the project",
  },
  {
    key: "environments",
    flag: "--environments",
    configPath: "backend.environments",
    question: "Environments",
    appliesTo: WITH_BACKEND,
    architectures: SERVERLESS,
    multiple: true,
    values: values(ENVIRONMENTS, {
      dev: ["Development", "Always included."],
      prod: ["Production", "Always included."],
      preview: ["Preview", "Per-branch preview deployments."],
    }),
    defaultDescription: "dev,prod",
  },
  {
    key: "deploy",
    flag: "--deploy",
    configPath: "frontend.deployment, backend.deployment",
    question: "Deployment targets",
    appliesTo: ALL,
    multiple: true,
    values: [
      ...values(DEPLOYMENT_TARGETS_V4, {
        vercel: ["Vercel", "Hosts the frontend. Needs a frontend."],
        netlify: ["Netlify", "Hosts the frontend. Needs a frontend."],
        railway: ["Railway", "Hosts a server backend. Needs a backend."],
        render: ["Render", "Hosts a server backend. Needs a backend."],
        docker: ["Docker", "Dockerfiles and a Compose file for any host, for every side of the project."],
      }),
      { value: "none", label: "None", description: "No deployment files." },
    ],
    defaultDescription: "none",
  },
  {
    key: "packageManager",
    flag: "--package-manager",
    configPath: "packageManager",
    question: "Package manager",
    appliesTo: ALL,
    multiple: false,
    values: values(PACKAGE_MANAGERS_V4, {
      npm: ["npm", "Ships with Node.js."],
      pnpm: ["pnpm", "Fast and disk-efficient."],
      yarn: ["Yarn", "Yarn 1 (classic). Yarn 2 and later are not supported."],
      bun: ["Bun", "The Bun runtime's package manager."],
    }),
    defaultDescription: "npm, for the Node parts (a Django or Gin backend on its own has none)",
  },
];

/** Combinations the validator rejects, in plain language. */
export const RULES: readonly string[] = [
  "Angular requires TypeScript.",
  "A landing-page template (--ui <style>) ships for the frameworks it lists (questions.ui values[].frameworks); the others get the starter.",
  "Server backends are TypeScript (Express), Python (Django) or Go (Gin): --language sets the frontend's language only.",
  "PostgreSQL is the only server database. MongoDB and Memcached are no longer offered: for document-style data choose the serverless Convex backend, for caching the redis-cache capability.",
  "Vercel and Netlify host a frontend; Railway and Render host a server backend (Express, Django or Gin); Docker serves every side the project has. Railway needs Node parts for its project file (.railway/railway.ts), so a Django or Gin backend on its own takes Render or Docker.",
  "Terraform requires --cloud aws, azure or gcp; --cloud is only allowed with Terraform.",
  "Some capabilities add others: see each capability's description. The added ones are written to backend.capabilities.resolved.",
  "jwt-auth, social-auth and fine-grained-auth are chosen with --auth and --auth-options (or listed in --capabilities); fine-grained permissions need --auth jwt. kubernetes and terraform are chosen with --infrastructure (or listed in --capabilities).",
  "A serverless platform refuses the capabilities it manages itself, each with a reason (constraints.serverlessRefusals).",
  `Not available yet in this build (constraints.notAvailableYet lists each with the reason): ${PENDING.filter((entry) => !entry.skip).map((entry) => `${entry.module}${entry.on ? ` on ${entry.on.join(" and ")}` : ""}`).join("; ")}. The builder shows each one disabled with its reason. Clerk on Convex needs a Next.js or Vite frontend (ConvexProviderWithClerk is a React provider).`,
  "The project name must be lowercase letters, digits and hyphens for most targets (npm, Docker Compose, Kubernetes); errors suggest a valid slug.",
];

/**
 * The capability questions the interactive builder asks, in order. A group
 * with `offeredWhen` is asked only when the earlier answers include `selected`
 * and none of `notSelected`, so the reliability capabilities are offered only
 * where they write something.
 */
export interface CapabilityGroup {
  id: string;
  question: string;
  capabilities: readonly Capability[];
  offeredWhen?: { selected: Capability; notSelected?: readonly Capability[] };
}

export const CAPABILITY_GROUPS: readonly CapabilityGroup[] = [
  {
    id: "authentication",
    question: "Authentication and access",
    capabilities: ["jwt-auth", "social-auth", "fine-grained-auth"],
  },
  {
    id: "application",
    question: "Application services",
    capabilities: [
      "redis-cache",
      "background-jobs",
      "scheduled-jobs",
      "email-tasks",
      "object-storage",
      "search",
      "realtime",
      "kafka",
      "feature-flags",
      "seed-data",
    ],
  },
  {
    id: "observability",
    question: "Observability and operations",
    capabilities: [
      "sentry",
      "prometheus",
      "opentelemetry",
      "elk",
      "synthetic-monitoring",
      "load-testing",
      "compliance-audit",
    ],
  },
  {
    id: "deployment",
    question: "Deployment and reliability",
    capabilities: ["nginx", "kubernetes", "terraform"],
  },
  {
    id: "cloud-reliability",
    question: "Cloud reliability",
    capabilities: ["disaster-recovery"],
    offeredWhen: { selected: "terraform" },
  },
  {
    id: "kubernetes-reliability",
    question: "Kubernetes reliability",
    capabilities: ["autoscaling", "high-availability", "cloud-secrets"],
    offeredWhen: { selected: "kubernetes", notSelected: ["terraform"] },
  },
];

/** @deprecated Use CAPABILITY_GROUPS. */
export const PRO_CAPABILITY_GROUPS = CAPABILITY_GROUPS;

/** Pre-ticked only once Kubernetes or Terraform is chosen, because they write Kubernetes manifests. */
export const CLUSTER_ONLY_RECOMMENDED: readonly Capability[] = [
  "autoscaling",
  "high-availability",
  "cloud-secrets",
];

/**
 * The combination rules in RULES, as data, for tools that ask the questions
 * themselves (the website's questionnaire reads a projection of them, see
 * scripts/export-cli-options.mjs). cli/tests/cli/webQuestionnaire.test.ts
 * checks them against the validator.
 */
export const CONSTRAINTS = {
  /** Frameworks that require frontend.language "typescript". */
  typescriptOnlyFrameworks: ["angular"],
  /** Frameworks at least one landing-page template ships for (--ui <style>); each template lists its own in questions.ui. */
  heroFrameworks: uiTemplateFrameworks(),
  /** Deployment targets and the part of the project each one needs. */
  deployRequires: { vercel: "frontend", netlify: "frontend", railway: "backend", render: "backend" },
  /** Deployment targets a server backend can use; a serverless backend deploys with its platform. */
  serverDeployTargets: ["railway", "render", "docker"],
  /** The capability that requires --cloud; --cloud is rejected without it. */
  cloudRequiredBy: "terraform",
  /** Capabilities each capability adds directly; the closure applies them recursively. */
  capabilityImplications: CAPABILITY_IMPLICATIONS,
  /** Capabilities chosen through the authentication answer, and the answer that chooses each. */
  authCapabilities: {
    "jwt-auth": "--auth jwt",
    "social-auth": "--auth-options social",
    "fine-grained-auth": "--auth-options fine-grained (with --auth jwt)",
  } satisfies Record<(typeof AUTH_CAPABILITIES)[number], string>,
  /** Capabilities chosen through the infrastructure answer. */
  infrastructureCapabilities: INFRASTRUCTURE_CAPABILITIES,
  /** The --auth providers each architecture takes. */
  authProviders: { server: SERVER_AUTH_PROVIDERS, serverless: SERVERLESS_AUTH_PROVIDERS },
  /**
   * Clerk on a serverless platform: the frontends it needs, that it brings
   * its own social sign-in (so --auth-options social is refused beside it),
   * and the capabilities it refuses there, each with the reason.
   */
  clerkOnServerless: {
    convex: { frameworks: CONVEX_CLERK_FRAMEWORKS, includesSocial: true, refusals: {} },
    supabase: { frameworks: CLERK_SUPABASE_FRAMEWORKS, includesSocial: true, refusals: CLERK_SUPABASE_REFUSALS },
  },
  /** What the builder pre-ticks; CLUSTER_ONLY_RECOMMENDED only with Kubernetes or Terraform. */
  recommendedCapabilities: RECOMMENDED_CAPABILITIES,
  clusterOnlyRecommended: CLUSTER_ONLY_RECOMMENDED,
  /** Per serverless platform, the capabilities it refuses and why (spec section 6.4). */
  serverlessRefusals: serverlessRefusals(),
  /** Modules this build cannot compose yet, the backends where that holds, and why. */
  notAvailableYet: PENDING.filter((entry) => !entry.skip).map((entry) => ({
    module: entry.module,
    ...(entry.on ? { on: entry.on } : {}),
    reason: entry.reason,
  })),
} as const;

export function questionFor(key: AnswerKey): Question {
  const question = QUESTIONS.find((item) => item.key === key);
  if (!question) throw new Error(`unknown question ${key}`);
  return question;
}

/** Every value the flag accepts, including the deprecated 1.x spellings. */
export function allowedValues(key: AnswerKey): string[] {
  return questionFor(key).values.map((item) => item.value);
}

/** The values to offer: what the flag accepts, without the deprecated spellings. */
export function currentValues(key: AnswerKey): string[] {
  return questionFor(key).values.filter((item) => !item.deprecated).map((item) => item.value);
}

/** The catalog as plain JSON, for `praxiflow options --json` and list_options. */
export function optionsCatalog(): Record<string, unknown> {
  return {
    schemaVersion: SCHEMA_VERSION_4,
    questions: QUESTIONS.map((question) => ({
      key: question.key,
      flag: question.flag,
      configPath: question.configPath,
      question: question.question,
      appliesTo: question.appliesTo,
      ...(question.architectures ? { architectures: question.architectures } : {}),
      multiple: question.multiple,
      default: question.defaultDescription,
      ...(question.deprecated ? { deprecated: question.deprecated } : {}),
      values: question.values,
    })),
    rules: RULES,
    constraints: CONSTRAINTS,
    capabilityGroups: CAPABILITY_GROUPS,
  };
}
