import { access, readFile, readdir } from "node:fs/promises";
import path from "node:path";

export async function loadContextMap(repositoryRoot) {
  const map = JSON.parse(await readFile(path.join(repositoryRoot, "docs/template-context.json"), "utf8"));
  const uiCatalog = JSON.parse(await readFile(path.join(repositoryRoot, "cli/templates/ui.catalog/catalog.json"), "utf8"));
  // Without a prototype, so that a name like "constructor" is unknown too.
  const byId = (entries) => Object.assign(Object.create(null), entries);
  return { ...map, bundles: byId(map.bundles), capabilityBundles: byId(map.capabilityBundles), uiStyles: uiCatalog.map(({ id }) => id) };
}

function assertSelection(value, supported, label) {
  if (!supported.includes(value)) throw new Error(`Unsupported ${label}: ${value}`);
}

/** A schema version 4 record (Praxis 2.0): shape, a server or serverless backend, a frontend. */
function isV4(input) {
  return input.schemaVersion === 4 || (input.shape !== undefined && input.projectType === undefined);
}

function validateV4Selections(map, input) {
  assertSelection(input.shape, map.selections.shapes, "shape");
  const { frontend, backend } = input;
  if (frontend) {
    assertSelection(frontend.framework, map.selections.frontends, "frontend framework");
    if (frontend.ui?.mode === "template") assertSelection(frontend.ui.style, map.uiStyles, "UI style");
  }
  if (backend?.architecture === "server") assertSelection(backend.stack, map.selections.stacks, "server stack");
  else if (backend?.architecture === "serverless") assertSelection(backend.platform, map.selections.platforms, "serverless platform");
  else if (backend) throw new Error(`Unsupported backend architecture: ${backend.architecture}`);
  for (const capability of backend?.capabilities?.resolved ?? backend?.capabilities?.requested ?? []) {
    if (!map.capabilityBundles[capability]) throw new Error(`Unsupported capability: ${capability}`);
  }
  const cloud = backend?.infrastructure?.terraform;
  if (cloud) assertSelection(typeof cloud === "string" ? cloud : cloud.cloud, map.selections.clouds, "Terraform cloud");
  for (const deployment of [...(backend?.deployment ?? []), ...(frontend?.deployment ?? [])]) {
    assertSelection(deployment, map.selections.deployments, "deployment target");
  }
}

function v4Capabilities(backend) {
  return backend?.capabilities?.resolved ?? backend?.capabilities?.requested ?? [];
}

function v4Cloud(backend) {
  const terraform = backend?.infrastructure?.terraform;
  return typeof terraform === "string" ? terraform : terraform?.cloud;
}

const SERVER_BUNDLES = { express: "standard-express", django: "server-django", gin: "server-gin" };

function requestedV4Bundles(map, config) {
  const { frontend, backend } = config;
  const ids = [];
  if (frontend) ids.push("standard-frontend");
  if (backend?.architecture === "server") {
    ids.push(SERVER_BUNDLES[backend.stack], "infra-compose");
    if (backend.stack === "express") {
      ids.push("standard-database");
      if (backend.auth?.provider && backend.auth.provider !== "none") ids.push("standard-auth");
      if (v4Capabilities(backend).includes("redis-cache")) ids.push("standard-cache");
    }
  }
  if (backend?.architecture === "serverless") ids.push(backend.platform === "convex" ? "serverless-convex" : "serverless-supabase");
  for (const capability of v4Capabilities(backend)) ids.push(map.capabilityBundles[capability]);
  const cloud = v4Cloud(backend);
  if (cloud) ids.push(`infra-terraform-${cloud}`);
  if (backend) ids.push("agent-foundation");
  if (frontend) ids.push("standard-ui", "design-kit");
  if (config.shape === "fullstack" && backend?.architecture === "server") ids.push("standard-fullstack");
  for (const deployment of new Set([...(backend?.deployment ?? []), ...(frontend?.deployment ?? [])])) {
    ids.push(deployment === "docker" ? "standard-docker" : "standard-deployment");
  }
  return ids.filter(Boolean);
}

/** The template folders a version 4 record composes (some keep their 1.x names in 2.0). */
function selectedV4Sources(config) {
  const { frontend, backend } = config;
  const sources = [];
  if (config.shape === "fullstack" && backend?.architecture === "server") sources.push("cli/templates/base.workspace");
  if (frontend) {
    sources.push(`cli/templates/frontend.${frontend.framework}`, "cli/templates/styling.tailwind-shadcn");
    if (frontend.ui?.mode === "template") sources.push(`cli/templates/ui.${frontend.ui.style}`);
  }
  if (backend?.architecture === "server") {
    sources.push(`cli/templates/server.${backend.stack}`);
    if (backend.stack === "express") {
      const auth = { jwt: "auth.self-hosted", clerk: "auth.clerk", supabase: "auth.supabase" }[backend.auth?.provider];
      if (auth) sources.push(`cli/templates/${auth}`);
      if (v4Capabilities(backend).includes("redis-cache")) sources.push("cli/templates/cache.redis");
    }
  }
  if (backend?.architecture === "serverless") {
    sources.push(`cli/templates/serverless.${backend.platform}`);
    if (backend.auth?.provider === "clerk") sources.push("cli/templates/auth.clerk");
  }
  for (const capability of v4Capabilities(backend)) {
    if (capability === "kubernetes" || capability === "terraform") continue;
    if (backend.stack === "express" && capability === "redis-cache") continue;
    sources.push(`cli/templates/pro.capability.${capability}`);
  }
  if (backend?.architecture === "server") {
    sources.push("cli/templates/infra.compose");
    if (v4Capabilities(backend).includes("kubernetes")) sources.push("cli/templates/infra.kubernetes");
    const cloud = v4Cloud(backend);
    if (cloud) sources.push("cli/templates/infra.terraform.shared", `cli/templates/infra.terraform.${cloud}`);
  }
  if (backend) sources.push("cli/templates/foundation.core");
  if (frontend) sources.push("cli/templates/foundation.design");
  for (const deployment of new Set([...(backend?.deployment ?? []), ...(frontend?.deployment ?? [])])) {
    sources.push(`cli/templates/deployment.${deployment}`);
  }
  return sources;
}

function validateSelections(map, input) {
  if (input.bundles) return;
  if (isV4(input)) return validateV4Selections(map, input);
  assertSelection(input.projectType, map.selections.projectTypes, "project type");
  if (input.projectType === "pro-backend") {
    assertSelection(input.pro?.stack, map.selections.proStacks, "Pro stack");
    for (const capability of input.pro?.resolvedCapabilities ?? []) {
      if (!map.capabilityBundles[capability]) throw new Error(`Unsupported Pro capability: ${capability}`);
    }
    if (input.pro?.resolvedCapabilities?.includes("terraform")) {
      assertSelection(input.pro?.cloud, map.selections.clouds, "Terraform cloud");
    }
    return;
  }
  if (input.frontend) {
    assertSelection(input.frontend.framework, map.selections.frontends, "frontend framework");
    if (input.frontend.ui?.mode === "template") assertSelection(input.frontend.ui.style, map.uiStyles, "UI style");
  }
  if (input.backend) {
    if (input.backend.framework !== "express") throw new Error(`Unsupported backend framework: ${input.backend.framework}`);
    assertSelection(input.backend.database, map.selections.databases, "database");
    assertSelection(input.backend.auth, map.selections.auth, "authentication provider");
    assertSelection(input.backend.cache, map.selections.cache, "cache provider");
  }
  for (const deployment of input.deployment ?? []) assertSelection(deployment, map.selections.deployments, "deployment target");
}

function requestedBundles(map, input) {
  if (input.bundles) return input.bundles;
  if (isV4(input)) return requestedV4Bundles(map, input);
  const config = input;
  if (config.projectType === "pro-backend") {
    const ids = [
      config.pro?.stack === "python-django" ? "server-django" : config.pro?.stack === "go-gin" ? "server-gin" : undefined,
      "infra-compose",
      ...(config.pro?.resolvedCapabilities ?? []).map((capability) => map.capabilityBundles[capability]),
    ];
    if (config.pro?.resolvedCapabilities?.includes("terraform")) {
      if (!config.pro.cloud) throw new Error("Terraform context requires config.pro.cloud");
      ids.push(`infra-terraform-${config.pro.cloud}`);
    }
    return ids.filter(Boolean);
  }
  const ids = [];
  if (config.frontend) ids.push("standard-frontend");
  if (config.backend) {
    ids.push("standard-express", "infra-compose");
    if (config.backend.database !== "none") ids.push("standard-database");
    if (config.backend.auth !== "none") ids.push("standard-auth");
    if (config.backend.cache !== "none") ids.push("standard-cache");
  }
  if (config.frontend) ids.push("standard-ui", "design-kit");
  if (config.projectType === "fullstack") ids.push("standard-fullstack");
  for (const deployment of config.deployment ?? []) {
    ids.push(deployment === "docker" ? "standard-docker" : "standard-deployment");
  }
  return ids;
}

/**
 * The template folders a 1.x record (schema versions 1 to 3) composes in 2.0, which reads
 * it as version 4: pro.core, pro.django and pro.gin became server.django and server.gin,
 * backend.express became server.express (with PostgreSQL built in).
 */
function selectedTemplateSources(input) {
  if (input.bundles) return [];
  if (isV4(input)) return selectedV4Sources(input);
  if (input.projectType === "pro-backend") {
    const sources = [
      input.pro?.stack === "python-django" ? "cli/templates/server.django" : "cli/templates/server.gin",
      ...((input.pro?.resolvedCapabilities ?? [])
        .filter((capability) => capability !== "kubernetes" && capability !== "terraform")
        .map((capability) => `cli/templates/pro.capability.${capability}`)),
      "cli/templates/infra.compose",
    ];
    if (input.pro?.resolvedCapabilities?.includes("kubernetes")) sources.push("cli/templates/infra.kubernetes");
    if (input.pro?.resolvedCapabilities?.includes("terraform")) {
      sources.push("cli/templates/infra.terraform.shared", `cli/templates/infra.terraform.${input.pro.cloud}`);
    }
    sources.push("cli/templates/foundation.core");
    return sources;
  }
  const sources = [];
  if (input.projectType === "fullstack") sources.push("cli/templates/base.workspace");
  if (input.frontend) {
    sources.push(`cli/templates/frontend.${input.frontend.framework}`, "cli/templates/styling.tailwind-shadcn");
    if (input.frontend.ui?.mode === "template") sources.push(`cli/templates/ui.${input.frontend.ui.style}`);
  }
  if (input.backend) {
    sources.push("cli/templates/server.express", "cli/templates/infra.compose");
    if (input.backend.auth !== "none") sources.push(`cli/templates/auth.${input.backend.auth}`);
    // 2.0 reads Memcached as redis-cache, which Express composes from cache.redis.
    if (input.backend.cache !== "none") sources.push("cli/templates/cache.redis");
    sources.push("cli/templates/foundation.core");
  }
  if (input.frontend) sources.push("cli/templates/foundation.design");
  for (const deployment of input.deployment ?? []) sources.push(`cli/templates/deployment.${deployment}`);
  return sources;
}

export function resolveContext(map, input) {
  if (input === null || typeof input !== "object" || Array.isArray(input)) throw new Error("the configuration must be a JSON object");
  validateSelections(map, input);
  const ordered = [];
  const visiting = new Set();
  const visited = new Set();
  const add = (id) => {
    const bundle = map.bundles[id];
    if (!bundle) throw new Error(`Unknown context bundle: ${id}`);
    if (visited.has(id)) return;
    if (visiting.has(id)) throw new Error(`Context bundle dependency cycle at ${id}`);
    visiting.add(id);
    for (const required of bundle.requires ?? []) add(required);
    visiting.delete(id);
    visited.add(id);
    ordered.push(id);
  };
  for (const id of requestedBundles(map, input)) add(id);

  const unique = (field) => [...new Set(ordered.flatMap((id) => map.bundles[id][field] ?? []))];
  return {
    schemaVersion: map.schemaVersion,
    bundleIds: ordered,
    bundles: ordered.map((id) => ({ id, title: map.bundles[id].title })),
    pages: unique("pages").map((localPath) => ({
      localPath,
      wikiUrl: `${map.wikiBaseUrl}/${path.basename(localPath, ".md").split("-").map((part) => part === "ui" ? "UI" : part[0].toUpperCase() + part.slice(1)).join("-")}`,
    })),
    sources: [...new Set([...unique("sources"), ...selectedTemplateSources(input)])],
    tests: unique("tests"),
    verify: unique("verify"),
  };
}

export function formatResolvedContext(result, format = "text") {
  if (format === "json") return `${JSON.stringify(result, null, 2)}\n`;
  const section = (title, values, render = (value) => value) =>
    `\n${title}:\n${values.map((value) => `- ${render(value)}`).join("\n") || "- none"}\n`;
  return [
    "Praxis template context",
    section("Bundles", result.bundleIds),
    section("Architecture pages", result.pages, (page) => `${page.localPath} (${page.wikiUrl})`),
    section("Authoritative sources", result.sources),
    section("Contract tests", result.tests),
    section("Verification commands", result.verify),
  ].join("");
}

async function exists(candidate) {
  try { await access(candidate); return true; } catch { return false; }
}

export async function validateContextMap(map, repositoryRoot) {
  const failures = [];
  if (map.schemaVersion !== 1) failures.push("template-context.json schemaVersion must be 1");
  for (const [id, bundle] of Object.entries(map.bundles ?? {})) {
    for (const dependency of bundle.requires ?? []) {
      if (!map.bundles[dependency]) failures.push(`${id} requires unknown bundle ${dependency}`);
    }
    for (const field of ["pages", "sources", "tests"]) {
      if (!Array.isArray(bundle[field]) || bundle[field].length === 0) failures.push(`${id} must declare ${field}`);
      for (const candidate of bundle[field] ?? []) {
        if (!await exists(path.join(repositoryRoot, candidate))) failures.push(`${id} references missing ${field} path ${candidate}`);
      }
    }
  }
  for (const [capability, bundle] of Object.entries(map.capabilityBundles ?? {})) {
    if (!map.bundles[bundle]) failures.push(`${capability} maps to unknown bundle ${bundle}`);
  }
  // The capability catalog moved from config/pro.ts to config/capabilities.ts in Praxis 2.0.
  const capabilitySource = await readFile(path.join(repositoryRoot, "cli/src/config/capabilities.ts"), "utf8");
  const capabilityBlock = capabilitySource.match(/export const CAPABILITIES = \[([\s\S]*?)\] as const;/)?.[1] ?? "";
  const capabilities = [...capabilityBlock.matchAll(/"([a-z0-9-]+)"/g)].map((match) => match[1]);
  if (capabilities.length === 0) failures.push("cannot read the capability list (CAPABILITIES) from cli/src/config/capabilities.ts");
  for (const capability of capabilities) {
    if (!map.capabilityBundles?.[capability]) failures.push(`missing context coverage for Pro capability ${capability}`);
  }
  const templateRoot = path.join(repositoryRoot, "cli/templates");
  for (const entry of await readdir(templateRoot, { withFileTypes: true })) {
    if (!entry.isDirectory() || !await exists(path.join(templateRoot, entry.name, "manifest.json"))) continue;
    if (!map.moduleFamilies?.some(({ prefix }) => entry.name.startsWith(prefix))) {
      failures.push(`missing context coverage for template module ${entry.name}`);
    }
  }
  try {
    for (const id of Object.keys(map.bundles ?? {})) resolveContext(map, { bundles: [id] });
  } catch (error) {
    failures.push(error.message);
  }
  return [...new Set(failures)].sort();
}
