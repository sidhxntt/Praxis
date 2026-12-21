// The generated projects that runtime verification builds and starts.
//
// Every Flow module appears in at least one target, and every Pro stack is
// covered at its minimal, recommended and all-capability profile. "core"
// targets run on every pull request; "extended" targets run on pushes to main,
// nightly and on demand. Targets in the same group run in one CI job.
//
// This file is plain data (no CLI import), so CI can plan its matrix from a
// checkout without building anything.

import { CORE_PROBE_CAPABILITIES } from "./probes.mjs";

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

const none = { database: "none", auth: "none", cache: "none" };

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

  // Express in both languages, with every database, auth provider and cache.
  backend("flow-express-ts", "flow-express", "typescript", none, { deployment: ["railway"] }),
  backend("flow-express-js", "flow-express", "javascript", none, { deployment: ["render"] }),
  backend("flow-express-js-supabase", "flow-express", "javascript",
    { database: "postgres", auth: "supabase", cache: "none" }),
  backend("flow-express-ts-postgres", "flow-express-postgres", "typescript",
    { database: "postgres", auth: "self-hosted", cache: "redis" }),
  backend("flow-express-js-postgres", "flow-express-postgres", "javascript",
    { database: "postgres", auth: "self-hosted", cache: "memcached" }),
  backend("flow-express-ts-mongo", "flow-express-mongo", "typescript",
    { database: "mongo", auth: "clerk", cache: "memcached" }),
  backend("flow-express-js-mongo", "flow-express-mongo", "javascript",
    { database: "mongo", auth: "self-hosted", cache: "redis" }),

  // Full-stack workspaces: the frontend and the API started side by side.
  fullstack("next", "typescript", { database: "postgres", auth: "self-hosted", cache: "redis" },
    { deployment: ["vercel", "render"] }),
  fullstack("vite", "javascript", { database: "mongo", auth: "self-hosted", cache: "none" },
    { tier: "extended", group: "flow-fullstack-more", deployment: ["netlify"] }),
  fullstack("vue", "typescript", { database: "postgres", auth: "none", cache: "memcached" },
    { tier: "extended", group: "flow-fullstack-more" }),
  fullstack("astro", "typescript", none, { tier: "extended", group: "flow-fullstack-more" }),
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
 * checks. At least one Flow project per database and one Pro project per stack.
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
    ...backend("compose-flow-express-mongo", "compose-flow-mongo", "typescript",
      { database: "mongo", auth: "self-hosted", cache: "memcached" }, { deployment: ["docker"] }),
    mode: "compose",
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
];

export const ALL_TARGETS = [...RUNTIME_TARGETS, ...COMPOSE_TARGETS];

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

/** Flow template modules a configuration selects, for the coverage check. */
export function flowModules(config) {
  const modules = ["base.workspace"];
  if (config.frontend) modules.push(`frontend.${config.frontend.framework}`, `styling.${config.frontend.styling}`);
  if (config.backend) {
    modules.push(`backend.${config.backend.framework}`);
    for (const [kind, value] of [["database", config.backend.database], ["auth", config.backend.auth], ["cache", config.backend.cache]]) {
      if (value && value !== "none") modules.push(`${kind}.${value}`);
    }
  }
  for (const target of config.deployment ?? []) modules.push(`deployment.${target}`);
  return modules;
}
