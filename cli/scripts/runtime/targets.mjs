// The generated projects that runtime verification builds and starts.
//
// Every Flow module appears in at least one target, and every Pro stack is
// covered at its minimal, recommended and all-capability profile. "core"
// targets run on every pull request; "extended" targets run on pushes to main,
// nightly and on demand. Targets in the same group run in one CI job.
//
// This file is plain data (no CLI import), so CI can plan its matrix from a
// checkout without building anything.

import { COMPOSE_PROBE_CAPABILITIES, CORE_PROBE_CAPABILITIES } from "./probes.mjs";

const short = (language) => (language === "typescript" ? "ts" : "js");

function frontend(framework, language, tier = "core") {
  return {
    id: `flow-${framework}-${short(language)}`,
    group: `flow-${framework}`,
    tier,
    kind: "flow",
    mode: "host",
    config: {
      projectType: "frontend",
      language,
      frontend: { framework, styling: "tailwind-shadcn", ui: { mode: "starter" } },
      deployment: [],
    },
  };
}

function backend(id, group, language, backendConfig, { tier = "core", deployment = [] } = {}) {
  return {
    id,
    group,
    tier,
    kind: "flow",
    mode: "host",
    config: {
      projectType: "backend",
      language,
      backend: { framework: "express", ...backendConfig },
      deployment,
    },
  };
}

function fullstack(framework, language, backendConfig, { tier = "core", deployment = [], group } = {}) {
  return {
    id: `flow-fullstack-${framework}-${short(language)}`,
    group: group ?? `flow-fullstack-${framework}`,
    tier,
    kind: "flow",
    mode: "host",
    config: {
      projectType: "fullstack",
      language,
      frontend: { framework, styling: "tailwind-shadcn", ui: { mode: "starter" } },
      backend: { framework: "express", ...backendConfig },
      deployment,
    },
  };
}

function pro(stack, profile, tier, cloud) {
  const short = stack === "go-gin" ? "go" : "django";
  return {
    id: `pro-${short}-${profile}`,
    group: `pro-${short}-${profile}`,
    tier,
    kind: "pro",
    mode: "host",
    profile,
    config: { projectType: "pro-backend", stack, profile, ...(cloud ? { cloud } : {}) },
  };
}

/** A Pro project with every capability whose probe needs no Kafka or Elasticsearch. */
function probed(stack, tier) {
  const short = stack === "go-gin" ? "go" : "django";
  return {
    id: `pro-${short}-capabilities`,
    group: `pro-${short}-capabilities`,
    tier,
    kind: "pro",
    mode: "host",
    profile: "capabilities",
    config: { projectType: "pro-backend", stack, profile: "capabilities", capabilities: [...CORE_PROBE_CAPABILITIES] },
  };
}

/**
 * A Pro project with every capability whose spec runs against the project's own
 * Compose stack (nginx, OpenTelemetry, ELK, synthetic monitoring, load testing).
 * Only the API and the services those specs name are started.
 */
function operations(stack, tier) {
  const short = stack === "go-gin" ? "go" : "django";
  return {
    id: `compose-pro-${short}-operations`,
    group: `compose-pro-${short}-operations`,
    tier,
    kind: "pro",
    mode: "compose",
    profile: "operations",
    composeUp: "specs",
    config: { projectType: "pro-backend", stack, profile: "operations", capabilities: [...COMPOSE_PROBE_CAPABILITIES] },
  };
}

/**
 * The compose-spec capabilities Express composes in this build. Kept as data, as
 * this file imports no CLI code; a slice that brings another one to Express adds it.
 */
export const EXPRESS_COMPOSE_CAPABILITIES = ["nginx", "load-testing"];

/** Every Gin capability with a host spec, for the batched Compose target (the compose specs run in compose-pro-go-operations). */
export const GIN_COMPOSE_HOST_CAPABILITIES = [
  "jwt-auth", "social-auth", "fine-grained-auth", "redis-cache", "background-jobs", "scheduled-jobs", "email-tasks",
  "object-storage", "search", "realtime", "kafka", "feature-flags", "seed-data", "sentry", "prometheus", "compliance-audit",
];

/**
 * An Express project (JWT accounts) with every compose-spec capability Express
 * composes, chosen as a version 4 record would (`backend.server`). Only the API
 * and the services those specs name are started; --capabilities narrows it.
 */
function expressOperations(tier) {
  const target = backend("compose-express-operations", "compose-express-operations", "typescript", {
    database: "postgres",
    auth: "self-hosted",
    cache: "none",
    server: { requested: [...EXPRESS_COMPOSE_CAPABILITIES], infrastructure: { kubernetes: false, terraform: null } },
  }, { tier, deployment: ["docker"] });
  return { ...target, mode: "compose", profile: "operations", composeUp: "specs" };
}

// Every Express backend has PostgreSQL in 2.0 (F2).
const plain = { database: "postgres", auth: "none", cache: "none" };

/**
 * An Express backend with social sign-in and/or fine-grained permissions. The
 * 1.x backend shape has no field for them: they ride in the engine view's
 * `server` (config/view.ts), which generation reads back as version 4.
 */
const expressAuth = (auth, { social = false, fineGrained = false }) => ({
  database: "postgres",
  auth,
  cache: "none",
  server: { requested: [], infrastructure: { kubernetes: false, terraform: null }, auth: { social, fineGrained } },
});

/**
 * An Express backend with operational capabilities (spec 15, phase 2). The
 * harness generates it from a version 4 record (verify.mjs expressRecord) and
 * runs the capabilities' specs: on the host against harness services, or in
 * Compose mode against the project's own Compose stack (its worker,
 * scheduler, Mailpit and seed service). JWT auth, the Express default.
 */
function expressCapabilities(id, capabilities, { mode = "host", tier = "extended", group, shape = "backend" } = {}) {
  return {
    id,
    group: group ?? id,
    tier,
    kind: "flow",
    mode,
    config: {
      projectType: shape,
      language: "typescript",
      ...(shape === "fullstack" ? { frontend: { framework: "next", styling: "tailwind-shadcn", ui: { mode: "starter" } } } : {}),
      backend: { framework: "express", database: "postgres", auth: "self-hosted", cache: "none" },
      deployment: mode === "compose" ? ["docker"] : [],
      capabilities,
    },
  };
}

/** The jobs capabilities on Express: one project each, and one with all of them. */
const EXPRESS_JOBS = ["background-jobs", "scheduled-jobs", "email-tasks", "seed-data"];

/**
 * An Express backend with capabilities, through the engine view's
 * backend.server (what `--stack express --capabilities ...` composes).
 */
function expressWith(id, capabilities, { tier = "extended", group = id, mode = "host" } = {}) {
  return {
    ...backend(id, group, "typescript", {
      ...plain,
      server: { requested: [...capabilities], infrastructure: { kubernetes: false, terraform: null } },
    }, { tier, deployment: mode === "compose" ? ["docker"] : [] }),
    mode,
  };
}

/**
 * Every capability an Express project chooses in --capabilities (all but authentication,
 * Kubernetes and Terraform, which have their own answers; Terraform implies the rest).
 */
export const EXPRESS_EVERY_CAPABILITY = [
  "redis-cache", "background-jobs", "scheduled-jobs", "email-tasks", "object-storage", "search", "realtime", "kafka",
  "feature-flags", "seed-data", "sentry", "prometheus", "opentelemetry", "elk", "synthetic-monitoring", "load-testing",
  "compliance-audit", "nginx", "disaster-recovery",
];

/** The integration capabilities on Express (object storage, search, realtime, Kafka, feature flags). */
export const EXPRESS_INTEGRATION_CAPABILITIES = ["object-storage", "search", "realtime", "kafka", "feature-flags"];

/** The engine view's `server` entry: the capabilities an Express backend has beyond auth and cache. */
const server = (requested) => ({ requested, infrastructure: { kubernetes: false, terraform: null } });

/** The observability and audit capabilities on Express (spec 7.3); --capabilities narrows them to one. */
export const EXPRESS_OBSERVABILITY = ["sentry", "prometheus", "opentelemetry", "elk", "compliance-audit"];

export const RUNTIME_TARGETS = [
  // Every Flow frontend starter, in both languages where offered.
  frontend("next", "typescript"),
  frontend("next", "javascript"),
  frontend("vite", "typescript"),
  frontend("vite", "javascript"),
  frontend("vue", "typescript"),
  frontend("vue", "javascript"),
  frontend("astro", "typescript"),
  frontend("astro", "javascript"),
  frontend("angular", "typescript"),

  // Express (server.express: TypeScript and PostgreSQL always, F1 and F2) with every
  // auth provider, with and without the redis-cache capability, and every backend deploy target.
  backend("flow-express-ts", "flow-express", "typescript", plain, { deployment: ["railway"] }),
  backend("flow-express-render", "flow-express", "typescript", plain, { deployment: ["render"] }),
  backend("flow-express-supabase", "flow-express", "typescript",
    { database: "postgres", auth: "supabase", cache: "none" }),
  backend("flow-express-ts-postgres", "flow-express-postgres", "typescript",
    { database: "postgres", auth: "self-hosted", cache: "redis" }),
  backend("flow-express-clerk-redis", "flow-express-postgres", "typescript",
    { database: "postgres", auth: "clerk", cache: "redis" }),
  // The authentication capabilities beyond JWT, together and each on its own
  // (social sign-in also without JWT accounts).
  backend("flow-express-auth-capabilities", "flow-express-auth", "typescript",
    expressAuth("self-hosted", { social: true, fineGrained: true })),
  backend("flow-express-social", "flow-express-auth-each", "typescript",
    expressAuth("none", { social: true }), { tier: "extended" }),
  backend("flow-express-fine-grained", "flow-express-auth-each", "typescript",
    expressAuth("self-hosted", { fineGrained: true }), { tier: "extended" }),
  // Express capabilities: lint, type check, unit and integration tests, the architecture
  // check, then the specs with the worker and scheduler running on the host.
  ...EXPRESS_JOBS.map((capability) => expressCapabilities(`express-${capability}`, [capability], { group: "express-jobs" })),
  expressCapabilities("express-jobs", EXPRESS_JOBS, { tier: "core" }),

  // The Express integration capabilities: one project each (their specs against real
  // services), and one with all five together.
  ...EXPRESS_INTEGRATION_CAPABILITIES.map((capability) => expressWith(`express-${capability}`, [capability])),
  expressWith("express-integrations", EXPRESS_INTEGRATION_CAPABILITIES),
  // The Express capabilities: the host specs (sentry, prometheus, compliance-audit) here,
  // the Compose ones (opentelemetry, elk) in compose-express-observability.
  backend("express-observability", "express-observability", "typescript",
    { ...plain, auth: "self-hosted", server: server(EXPRESS_OBSERVABILITY) }, { tier: "extended" }),

  // Full-stack workspaces: the frontend and the API started side by side.
  fullstack("next", "typescript", { database: "postgres", auth: "self-hosted", cache: "redis" },
    { deployment: ["vercel", "render"] }),
  fullstack("vite", "javascript", { database: "postgres", auth: "self-hosted", cache: "none" },
    { tier: "extended", group: "flow-fullstack-more", deployment: ["netlify"] }),
  fullstack("vue", "typescript", { database: "postgres", auth: "none", cache: "redis" },
    { tier: "extended", group: "flow-fullstack-more" }),
  fullstack("astro", "typescript", plain, { tier: "extended", group: "flow-fullstack-more" }),
  fullstack("angular", "typescript", { database: "postgres", auth: "self-hosted", cache: "none" },
    { tier: "extended", group: "flow-fullstack-more", deployment: ["railway"] }),

  // Praxis Pro: both stacks at the minimal, recommended and all-capability profiles.
  pro("go-gin", "minimal", "core"),
  pro("python-django", "minimal", "core"),
  pro("go-gin", "recommended", "core"),
  pro("python-django", "recommended", "core"),
  // Functional probes of the capabilities on every pull request; Kafka and search
  // (and everything else at once) in the all-capability profiles.
  probed("go-gin", "core"),
  probed("python-django", "core"),
  pro("go-gin", "all", "extended", "aws"),
  pro("python-django", "all", "extended", "gcp"),
];

/**
 * The Compose path: `docker compose up --build --wait`, then the same HTTP
 * checks. Express (backend-only and full-stack) and one Pro project per stack.
 * Every Express project has its Compose file (server.express); docker adds the
 * frontend image.
 */
export const COMPOSE_TARGETS = [
  {
    ...fullstack("next", "typescript", { database: "postgres", auth: "self-hosted", cache: "redis" },
      { deployment: ["docker"] }),
    id: "compose-flow-fullstack-postgres",
    group: "compose-flow-postgres",
    mode: "compose",
  },
  {
    // A pnpm workspace: both images build from the root, where the lockfile
    // and pnpm-workspace.yaml (allowBuilds) live. Angular brings its own
    // build scripts (esbuild, lmdb, @parcel/watcher).
    ...fullstack("angular", "typescript", { database: "postgres", auth: "self-hosted", cache: "none" },
      { tier: "extended", deployment: ["docker"] }),
    id: "compose-flow-fullstack-pnpm",
    group: "compose-flow-pnpm",
    mode: "compose",
    config: {
      ...fullstack("angular", "typescript", { database: "postgres", auth: "self-hosted", cache: "none" },
        { deployment: ["docker"] }).config,
      packageManager: "pnpm",
    },
  },
  {
    ...backend("compose-flow-express", "compose-flow-express", "typescript",
      { database: "postgres", auth: "self-hosted", cache: "redis" }, { deployment: ["docker"] }),
    mode: "compose",
  },
  // The five integration capabilities in the project's own Compose stack: Versity Gateway,
  // Elasticsearch, Redpanda (with kafka-init) and Redis beside the API, and their specs run
  // against the published ports.
  expressWith("compose-express-integrations", EXPRESS_INTEGRATION_CAPABILITIES, { mode: "compose" }),
  {
    // The auth capability specs against the production-mode stack (NODE_ENV=production).
    ...backend("compose-flow-express-auth", "compose-flow-express-auth", "typescript",
      expressAuth("self-hosted", { social: true, fineGrained: true }), { tier: "extended", deployment: ["docker"] }),
    mode: "compose",
    hostSpecsInCompose: ["jwt-auth", "social-auth", "fine-grained-auth"],
  },
  {
    ...frontend("vue", "typescript"),
    id: "compose-flow-vue",
    group: "compose-flow-frontend",
    config: { ...frontend("vue", "typescript").config, deployment: ["docker"] },
    mode: "compose",
  },
  { ...pro("go-gin", "minimal", "core"), id: "compose-pro-go-minimal", group: "compose-pro-go-minimal", mode: "compose" },
  { ...pro("python-django", "minimal", "core"), id: "compose-pro-django-minimal", group: "compose-pro-django-minimal", mode: "compose" },
  { ...pro("go-gin", "recommended", "extended"), id: "compose-pro-go-recommended", group: "compose-pro-go-recommended", mode: "compose" },
  { ...pro("python-django", "recommended", "extended"), id: "compose-pro-django-recommended", group: "compose-pro-django-recommended", mode: "compose" },
  operations("go-gin", "extended"),
  // Every Gin capability against the project's own Compose stack: the host specs the stack can
  // serve (programs, HTTP, WebSockets, SQL, seed) and the compose specs.
  { ...pro("go-gin", "all", "extended", "aws"), id: "compose-pro-go-all", group: "compose-pro-go-all", mode: "compose" },
  // The same in two batches, for a machine without the memory for every service at once
  // (two Elasticsearch nodes, Logstash, Kibana and Redpanda): the host specs here, the
  // compose specs in compose-pro-go-operations.
  {
    ...pro("go-gin", "integrations", "extended"),
    id: "compose-pro-go-integrations",
    group: "compose-pro-go-integrations",
    mode: "compose",
    config: { projectType: "pro-backend", stack: "go-gin", profile: "integrations", capabilities: [...GIN_COMPOSE_HOST_CAPABILITIES] },
  },
  operations("python-django", "extended"),
  // Django with every capability in its own Compose stack: the host specs Compose can serve
  // (programs in a one-off API container, SQL, service stops) and the compose specs, then
  // readiness without PostgreSQL and a clean SIGTERM. --capabilities batches it on a small machine.
  { ...pro("python-django", "all", "extended", "gcp"), id: "compose-pro-django-all", group: "compose-pro-django-all", mode: "compose", hostSpecsInCompose: "all" },
  // The Express capabilities' specs against the project's own Compose stack.
  ...EXPRESS_JOBS.map((capability) => expressCapabilities(`compose-express-${capability}`, [capability], { mode: "compose", group: "compose-express-jobs" })),
  expressCapabilities("compose-express-jobs", EXPRESS_JOBS, { mode: "compose", tier: "core" }),
  // The builder's recommended project: full-stack Next.js and Express, which pre-ticks background jobs.
  expressCapabilities("compose-fullstack-express-jobs", EXPRESS_JOBS, { mode: "compose", group: "compose-express-jobs", shape: "fullstack" }),
  {
    // Only the API and the services the compose specs name start (not Kibana).
    ...backend("compose-express-observability", "compose-express-observability", "typescript",
      { ...plain, server: server(EXPRESS_OBSERVABILITY) }, { tier: "extended", deployment: ["docker"] }),
    mode: "compose",
    composeUp: "specs",
  },
  expressOperations("extended"),
  // All 29 capabilities on Express in one project (JWT with social sign-in and fine-grained
  // permissions, Kubernetes and Terraform on AWS): the host specs Compose can serve and the
  // compose specs, against the project's whole Compose stack. --capabilities narrows it.
  {
    ...backend("compose-express-all", "compose-express-all", "typescript", {
      database: "postgres",
      auth: "self-hosted",
      cache: "none",
      server: {
        requested: [...EXPRESS_EVERY_CAPABILITY],
        infrastructure: { kubernetes: true, terraform: "aws" },
        auth: { social: true, fineGrained: true },
      },
    }, { tier: "extended", deployment: ["docker"] }),
    mode: "compose",
  },
];

/** The capabilities that apply on Convex (spec 6.4) and are chosen as capabilities, not auth options. */
const CONVEX_CAPABILITIES = [
  "background-jobs",
  "scheduled-jobs",
  "email-tasks",
  "object-storage",
  "search",
  "realtime",
  "feature-flags",
  "seed-data",
  "sentry",
  "synthetic-monitoring",
  "load-testing",
];

function convex(id, { tier = "core", shape = "backend", frontend, auth = { provider: "platform" }, capabilities = [], ...extra } = {}) {
  return {
    id,
    group: id,
    tier,
    kind: "convex",
    mode: "host",
    config: {
      schemaVersion: 4,
      shape,
      packageManager: "npm",
      backend: { architecture: "serverless", platform: "convex", auth, capabilities: { requested: capabilities } },
      ...(frontend ? { frontend } : {}),
    },
    ...extra,
  };
}

/**
 * Convex on an anonymous local backend (no account, no secrets): a fresh
 * project plus every generator then praxiflow verify (full); every applicable
 * capability with its spec; and the React frontends wired to the Convex
 * client, with Clerk.
 */
export const CONVEX_TARGETS = [
  convex("convex-backend", {
    generators: [
      ["resource", "tasks", "--fields", "title:string,done:boolean,dueAt:datetime?"],
      ["resource", "comments", "--fields", "body:text,taskId:ref(tasks)"],
      ["function", "tasks", "archive", "--auth", "user"],
      ["function", "tasks", "summary", "--auth", "user", "--kind", "query"],
      ["function", "tasks", "delivered", "--auth", "webhook"],
      ["function", "tasks", "signup", "--auth", "public"],
      ["internal", "tasks", "recount"],
      ["migration", "add_task_status"],
    ],
  }),
  convex("convex-capabilities", {
    auth: { provider: "platform", social: true, fineGrained: true },
    capabilities: CONVEX_CAPABILITIES,
    specs: true,
    generators: [["job", "notes", "digest"], ["job", "notes", "cleanup", "--schedule", "17 3 * * *"]],
  }),
  convex("convex-fullstack-next-clerk", {
    tier: "extended",
    shape: "fullstack",
    auth: { provider: "clerk" },
    frontend: { framework: "next", language: "typescript", styling: "tailwind-shadcn", ui: { mode: "starter" }, deployment: [] },
    build: true,
  }),
  convex("convex-fullstack-vite", {
    tier: "extended",
    shape: "fullstack",
    frontend: { framework: "vite", language: "typescript", styling: "tailwind-shadcn", ui: { mode: "starter" }, deployment: [] },
    build: true,
  }),
];

export const ALL_TARGETS = [...RUNTIME_TARGETS, ...COMPOSE_TARGETS, ...CONVEX_TARGETS];

export const TIERS = ["core", "extended"];

/** Targets of a tier; "extended" includes the core set, "all" is everything. */
export function targetsForTier(tier, targets = ALL_TARGETS) {
  if (tier === "all" || tier === "extended") return targets;
  if (tier === "core") return targets.filter((target) => target.tier === "core");
  throw new Error(`unknown tier "${tier}" (use core, extended or all)`);
}

/** CI matrix entries: one per group, listing its targets. */
export function plan(tier, mode) {
  const groups = new Map();
  for (const target of targetsForTier(tier)) {
    if (mode && target.mode !== mode) continue;
    const entry = groups.get(target.group) ?? { group: target.group, targets: [] };
    entry.targets.push(target.id);
    groups.set(target.group, entry);
  }
  return [...groups.values()].map(({ group, targets }) => ({ group, targets: targets.join(",") }));
}

/**
 * Template folders a Flow configuration composes today, for the coverage check.
 * Express is server.express plus foundation.core; PostgreSQL is part of it, a
 * 1.x MongoDB or no database reads as PostgreSQL and Memcached as Redis.
 */
export function flowModules(config) {
  const modules = [];
  if (config.projectType === "fullstack") modules.push("base.workspace");
  if (config.frontend) modules.push(`frontend.${config.frontend.framework}`, `styling.${config.frontend.styling}`, "foundation.design");
  if (config.backend) {
    modules.push("server.express", "infra.compose", "foundation.core");
    if (config.backend.auth && config.backend.auth !== "none") modules.push(`auth.${config.backend.auth}`);
    if (config.backend.cache && config.backend.cache !== "none") modules.push("cache.redis");
    if (config.backend.server?.auth?.social) modules.push("pro.capability.social-auth");
    if (config.backend.server?.auth?.fineGrained) modules.push("pro.capability.fine-grained-auth");
    // Express capabilities keep their pro.capability.* folders, with Express overlays.
    for (const capability of config.capabilities ?? []) modules.push(`pro.capability.${capability}`);
  }
  for (const target of config.deployment ?? []) modules.push(`deployment.${target}`);
  return modules;
}
