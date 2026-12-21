import {
  AUTH_PROVIDERS,
  BACKEND_FRAMEWORKS,
  CACHE_PROVIDERS,
  DATABASES,
  DEPLOYMENT_TARGETS,
  FRONTEND_FRAMEWORKS,
  LANGUAGES,
  PACKAGE_MANAGERS,
  STYLINGS,
} from "../config/schema";
import {
  cloudProviders,
  PRO_CAPABILITY_IMPLICATIONS,
  ProCapability,
  proCapabilities,
  proStacks,
  recommendedProCapabilities,
} from "../config/pro";
import { UI_STYLES, UI_TEMPLATE_FRAMEWORKS } from "../ui/catalog";

/**
 * Every question the interactive builder asks, as data: the flag that answers
 * it, the allowed values with a plain-language description of each, the
 * default used when the flag is left out, and which project types it applies
 * to. `praxiflow options`, `--help`, the JSON Schema and the MCP server's
 * list_options tool all read this one table.
 */

export type ProjectKind = "fullstack" | "frontend" | "backend" | "pro";

export interface OptionValue {
  value: string;
  label: string;
  description: string;
}

export interface Question {
  /** Key in the answers object, and in list_options output. */
  key: AnswerKey;
  flag: string;
  /** Where the answer lands in praxis.config.json. */
  configPath: string;
  question: string;
  appliesTo: readonly ProjectKind[];
  /** Whether the flag takes a comma-separated list. */
  multiple: boolean;
  values: readonly OptionValue[];
  /** What a run without this flag uses. */
  defaultDescription: string;
}

export type AnswerKey =
  | "type"
  | "language"
  | "framework"
  | "styling"
  | "ui"
  | "backend"
  | "database"
  | "auth"
  | "cache"
  | "deploy"
  | "packageManager"
  | "stack"
  | "capabilities"
  | "cloud";

const FLOW: readonly ProjectKind[] = ["fullstack", "frontend", "backend"];
const WITH_FRONTEND: readonly ProjectKind[] = ["fullstack", "frontend"];
const WITH_BACKEND: readonly ProjectKind[] = ["fullstack", "backend"];
const PRO: readonly ProjectKind[] = ["pro"];

function values(
  ids: readonly string[],
  details: Record<string, [label: string, description: string]>,
): OptionValue[] {
  return ids.map((value) => {
    const [label, description] = details[value] ?? [value, ""];
    return { value, label, description };
  });
}

export const PRO_CAPABILITY_DETAILS: Record<string, [string, string]> = {
  "jwt-auth": ["JWT authentication", "Sign-up, login and token-protected endpoints."],
  "social-auth": ["Social authentication", "Sign in with Google, GitHub and other OAuth providers; adds JWT auth."],
  "fine-grained-auth": ["Fine-grained authorization", "Roles and per-object permissions; adds JWT auth."],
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
  kubernetes: ["Kubernetes", "Kubernetes manifests for the API and its services."],
  terraform: ["Terraform managed cloud", "Terraform for a managed cluster and database; adds Kubernetes, autoscaling, high availability, cloud secrets, edge protection and database resilience. Needs a cloud."],
  autoscaling: ["Autoscaling", "A HorizontalPodAutoscaler; adds Kubernetes."],
  "high-availability": ["High availability", "Replicas, zone spread and a disruption budget; adds Kubernetes."],
  "edge-protection": ["Edge protection", "Managed edge protection in the Terraform baseline; adds Terraform."],
  "database-resilience": ["Database resilience", "Managed database resilience settings in the Terraform baseline; adds Terraform."],
  "disaster-recovery": ["Multi-region disaster recovery", "Backup and image replication to a second region; adds Terraform."],
  "cloud-secrets": ["Cloud secrets", "Secrets from the cloud provider through External Secrets Operator; adds Kubernetes."],
};

export const QUESTIONS: readonly Question[] = [
  {
    key: "type",
    flag: "--type",
    configPath: "projectType",
    question: "Project type",
    appliesTo: ["fullstack", "frontend", "backend", "pro"],
    multiple: false,
    values: values(["fullstack", "frontend", "backend", "pro"], {
      fullstack: ["Fullstack", "A web frontend and an Express API in one workspace."],
      frontend: ["Frontend", "A website or web app with no server of its own."],
      backend: ["Backend", "An Express API with no frontend."],
      pro: ["Production Backend (Pro)", "A Django or Go API with production wiring: Docker Compose, CI, and optional Kubernetes and Terraform. Written as projectType \"pro-backend\"."],
    }),
    defaultDescription: "fullstack",
  },
  {
    key: "language",
    flag: "--language",
    configPath: "language",
    question: "Language",
    appliesTo: FLOW,
    multiple: false,
    values: values(LANGUAGES, {
      typescript: ["TypeScript", "Typed JavaScript; catches mistakes before the code runs. Required by Angular."],
      javascript: ["JavaScript", "Plain JavaScript, no type checking."],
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
    values: values(FRONTEND_FRAMEWORKS, {
      next: ["Next.js", "React with routing and server rendering; the widest-used choice. Supports the landing-page heroes."],
      vite: ["Vite (React)", "A fast single-page React app. Supports the landing-page heroes."],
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
    values: values(STYLINGS, {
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
        description: `${style.description} (${style.theme}; ${style.traits.join(", ")}; next or vite only)`,
      })),
    ],
    defaultDescription: "starter",
  },
  {
    key: "backend",
    flag: "--backend",
    configPath: "backend.framework",
    question: "Backend framework",
    appliesTo: WITH_BACKEND,
    multiple: false,
    values: values(BACKEND_FRAMEWORKS, {
      express: ["Express", "A Node.js HTTP API."],
    }),
    defaultDescription: "express",
  },
  {
    key: "database",
    flag: "--database",
    configPath: "backend.database",
    question: "Database",
    appliesTo: WITH_BACKEND,
    multiple: false,
    values: values(DATABASES, {
      postgres: ["PostgreSQL", "A relational database; the safe default for users, orders and anything with relations. Uses Prisma."],
      mongo: ["MongoDB", "A document database for loosely structured data. Uses Prisma."],
      none: ["None", "No database."],
    }),
    defaultDescription: "postgres",
  },
  {
    key: "auth",
    flag: "--auth",
    configPath: "backend.auth",
    question: "Authentication",
    appliesTo: WITH_BACKEND,
    multiple: false,
    values: values(AUTH_PROVIDERS, {
      "self-hosted": ["Self-hosted", "Email and password accounts stored in your database, with JWT tokens. Needs a database."],
      clerk: ["Clerk", "Hosted sign-in from Clerk; needs a Clerk account."],
      supabase: ["Supabase Auth", "Hosted sign-in from Supabase; needs a Supabase project."],
      none: ["None", "No sign-in."],
    }),
    defaultDescription: "self-hosted when there is a database, otherwise none",
  },
  {
    key: "cache",
    flag: "--cache",
    configPath: "backend.cache",
    question: "Cache",
    appliesTo: WITH_BACKEND,
    multiple: false,
    values: values(CACHE_PROVIDERS, {
      redis: ["Redis", "An in-memory cache for hot reads."],
      memcached: ["Memcached", "A simple in-memory cache."],
      none: ["None", "No cache."],
    }),
    defaultDescription: "none",
  },
  {
    key: "deploy",
    flag: "--deploy",
    configPath: "deployment",
    question: "Deployment targets",
    appliesTo: FLOW,
    multiple: true,
    values: [
      ...values(DEPLOYMENT_TARGETS, {
        vercel: ["Vercel", "Hosts the frontend. Needs a frontend."],
        netlify: ["Netlify", "Hosts the frontend. Needs a frontend."],
        railway: ["Railway", "Hosts the API. Needs a backend."],
        render: ["Render", "Hosts the API. Needs a backend."],
        docker: ["Docker", "Dockerfiles and a Compose file for any host."],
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
    appliesTo: FLOW,
    multiple: false,
    values: values(PACKAGE_MANAGERS, {
      npm: ["npm", "Ships with Node.js."],
      pnpm: ["pnpm", "Fast and disk-efficient."],
      yarn: ["Yarn", "Yarn 1 (classic). Yarn 2 and later are not supported."],
      bun: ["Bun", "The Bun runtime's package manager."],
    }),
    defaultDescription: "npm",
  },
  {
    key: "stack",
    flag: "--stack",
    configPath: "pro.stack",
    question: "Backend stack",
    appliesTo: PRO,
    multiple: false,
    values: values(proStacks, {
      "python-django": ["Python + Django/DRF", "Django REST Framework; quick to build with and widely known."],
      "go-gin": ["Go + Gin", "A compiled Go API; small, fast images and low memory use."],
    }),
    defaultDescription: "python-django",
  },
  {
    key: "capabilities",
    flag: "--capabilities",
    configPath: "pro.requestedCapabilities",
    question: "Capabilities",
    appliesTo: PRO,
    multiple: true,
    values: [
      ...values(proCapabilities, PRO_CAPABILITY_DETAILS),
      { value: "recommended", label: "Recommended", description: "The set the builder pre-ticks: redis-cache, background-jobs, sentry, prometheus, opentelemetry, nginx (plus autoscaling, high-availability and cloud-secrets with kubernetes or terraform)." },
      { value: "none", label: "None", description: "No capabilities; the core API only." },
    ],
    defaultDescription: "recommended",
  },
  {
    key: "cloud",
    flag: "--cloud",
    configPath: "pro.cloud",
    question: "Terraform cloud",
    appliesTo: PRO,
    multiple: false,
    values: values(cloudProviders, {
      aws: ["AWS", "Amazon Web Services."],
      azure: ["Azure", "Microsoft Azure."],
      gcp: ["GCP", "Google Cloud."],
    }),
    defaultDescription: "none; required when terraform is selected",
  },
];

/** Combinations the validator rejects, in plain language. */
export const RULES: readonly string[] = [
  "Angular requires TypeScript.",
  "Landing-page heroes (--ui <style>) require next or vite.",
  "Self-hosted authentication requires a database.",
  "Vercel and Netlify require a frontend (fullstack or frontend).",
  "Railway and Render require a backend (fullstack or backend).",
  "Terraform requires --cloud aws, azure or gcp; --cloud is only allowed with Terraform.",
  "Some capabilities add others: see each capability's description. The added ones are written to pro.resolvedCapabilities.",
  "The project name must be lowercase letters, digits and hyphens for most targets (npm, Docker Compose, Kubernetes); errors suggest a valid slug.",
];

/**
 * The Pro capability questions the interactive builder asks, in order. A group
 * with `offeredWhen` is asked only when the earlier answers include `selected`
 * and none of `notSelected`, so the reliability capabilities are offered only
 * where they write something.
 */
export interface CapabilityGroup {
  id: string;
  question: string;
  capabilities: readonly ProCapability[];
  offeredWhen?: { selected: ProCapability; notSelected?: readonly ProCapability[] };
}

export const PRO_CAPABILITY_GROUPS: readonly CapabilityGroup[] = [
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

/** Pre-ticked only once Kubernetes or Terraform is chosen, because they write Kubernetes manifests. */
export const CLUSTER_ONLY_RECOMMENDED: readonly ProCapability[] = [
  "autoscaling",
  "high-availability",
  "cloud-secrets",
];

/**
 * The combination rules in RULES, as data, for tools that ask the questions
 * themselves: the website's questionnaire reads them from `praxiflow options
 * --json`. cli/tests/cli/webQuestionnaire.test.ts checks them against the
 * validator.
 */
export const CONSTRAINTS = {
  /** Frameworks that require language "typescript". */
  typescriptOnlyFrameworks: ["angular"],
  /** Frameworks that offer the landing-page heroes (--ui <style>). */
  heroFrameworks: UI_TEMPLATE_FRAMEWORKS,
  /** Auth providers that require a database other than "none". */
  authRequiresDatabase: ["self-hosted"],
  /** Deployment targets and the part of the project each one needs. */
  deployRequires: { vercel: "frontend", netlify: "frontend", railway: "backend", render: "backend" },
  /** The capability that requires --cloud; --cloud is rejected without it. */
  cloudRequiredBy: "terraform",
  /** Capabilities each capability adds directly; the closure applies them recursively. */
  capabilityImplications: PRO_CAPABILITY_IMPLICATIONS,
  /** What the builder pre-ticks; CLUSTER_ONLY_RECOMMENDED only with Kubernetes or Terraform. */
  recommendedCapabilities: recommendedProCapabilities,
  clusterOnlyRecommended: CLUSTER_ONLY_RECOMMENDED,
} as const;

export function questionFor(key: AnswerKey): Question {
  const question = QUESTIONS.find((item) => item.key === key);
  if (!question) throw new Error(`unknown question ${key}`);
  return question;
}

export function allowedValues(key: AnswerKey): string[] {
  return questionFor(key).values.map((item) => item.value);
}

/** The catalog as plain JSON, for `praxiflow options --json` and list_options. */
export function optionsCatalog(): Record<string, unknown> {
  return {
    questions: QUESTIONS.map((question) => ({
      key: question.key,
      flag: question.flag,
      configPath: question.configPath,
      question: question.question,
      appliesTo: question.appliesTo,
      multiple: question.multiple,
      default: question.defaultDescription,
      values: question.values,
    })),
    rules: RULES,
    constraints: CONSTRAINTS,
    capabilityGroups: PRO_CAPABILITY_GROUPS,
  };
}
