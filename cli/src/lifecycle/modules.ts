import {
  cloudProviders,
  CloudProvider,
  isProCapability,
  ProCapability,
  proCapabilities,
  resolveProCapabilities,
} from "../config/pro";
import { AUTH_CAPABILITIES, INFRASTRUCTURE_CAPABILITIES } from "../config/capabilities";
import { legacyToV4 } from "../config/normalize";
import { resolveModules } from "../config/resolver";
import {
  AuthProvider,
  CacheProvider,
  Database,
  DEPLOYMENT_TARGETS,
  DeploymentTarget,
  LegacyPraxisConfig,
  PraxisConfig,
  ProPraxisConfig,
  validateConfig,
} from "../config/schema";
import type { PraxisConfigV4 } from "../config/v4";
import { isUiStyleId, supportsUiTemplate, UI_STYLE_IDS, UiStyleId, unsupportedUiTemplateMessage } from "../ui/catalog";

// MongoDB and Memcached are no longer offered (F2, F3): database.mongo and
// cache.memcached are only read, as aliases, from 1.x projects.
const DATABASES: Database[] = ["postgres"];
const AUTHS: AuthProvider[] = ["self-hosted", "clerk", "supabase"];
const CACHES: CacheProvider[] = ["redis"];
const DEPLOYMENTS: readonly DeploymentTarget[] = DEPLOYMENT_TARGETS;

/**
 * Module IDs as Praxis 2.0 names them (config/resolver.ts), mapped to the
 * module ID praxiflow add works with on this kind of project while the 1.x
 * templates serve 2.0. Old IDs stay valid, so add, doctor and diff keep
 * working on 1.x projects.
 */
function moduleAlias(config: PraxisConfig, requested: string): string | undefined {
  const pro = config.projectType === "pro-backend";
  if (isExpressBackend(config)) {
    const express = expressModuleId(requested);
    if (express) return express;
  }
  if (requested === "auth.jwt") return pro ? "pro.capability.jwt-auth" : "auth.self-hosted";
  if (requested === "auth.social") return pro ? "pro.capability.social-auth" : undefined;
  if (requested === "auth.fine-grained") return pro ? "pro.capability.fine-grained-auth" : undefined;
  if (requested === "infra.kubernetes") return pro ? "pro.kubernetes" : undefined;
  const terraform = /^infra\.terraform\.([a-z]+)$/.exec(requested);
  if (terraform && terraform[1] !== "shared") return pro ? `pro.terraform.${terraform[1]}` : undefined;
  const capability = /^capability\.([a-z-]+)$/.exec(requested);
  if (capability) {
    if (pro) return `pro.capability.${capability[1]}`;
    return capability[1] === "redis-cache" ? "cache.redis" : undefined;
  }
  return undefined;
}

/**
 * An Express backend (2.0 layout): its capabilities, authentication options
 * and infrastructure are added with their 2.0 IDs (capability.<id>,
 * auth.social, auth.fine-grained, infra.kubernetes, infra.terraform.<cloud>).
 */
function isExpressBackend(config: PraxisConfig): config is LegacyPraxisConfig {
  return config.projectType !== "pro-backend" && config.backend?.framework === "express";
}

/** Express capabilities whose own ID add takes; the rest go through auth.* and infra.*. */
const EXPRESS_CAPABILITY_MODULES = proCapabilities.filter(
  (capability) =>
    capability !== "redis-cache"
    && !(AUTH_CAPABILITIES as readonly string[]).includes(capability)
    && !(INFRASTRUCTURE_CAPABILITIES as readonly string[]).includes(capability),
);

/**
 * The module add works with on Express for a 2.0 ID, a 1.x Pro ID
 * (pro.capability.<id>, pro.kubernetes, pro.terraform.<cloud>) or a bare
 * capability ID; undefined when it is none of those.
 */
function expressModuleId(requested: string): string | undefined {
  const bare = requested.replace(/^(?:pro\.)?capability\./, "");
  if (requested === "pro.kubernetes" || bare === "kubernetes" || requested === "infra.kubernetes") return "infra.kubernetes";
  const terraform = /^(?:pro|infra)\.terraform(?:\.([a-z]+))?$/.exec(requested) ?? (bare === "terraform" ? [requested] : null);
  if (terraform) return terraform[1] ? `infra.terraform.${terraform[1]}` : "infra.terraform";
  if (bare === "redis-cache") return "cache.redis";
  if (bare === "jwt-auth" || requested === "auth.jwt") return "auth.self-hosted";
  if (bare === "social-auth") return "auth.social";
  if (bare === "fine-grained-auth") return "auth.fine-grained";
  if (isProCapability(bare)) return `capability.${bare}`;
  return undefined;
}

/**
 * The 1.x stack templates 2.0 retired (phase 3), with what replaced them. Their
 * IDs stay readable: a 1.x praxis.config.json lists them in modules, and
 * doctor still applies their module-changelog entries (changelogModules), but
 * no template folder serves them and praxiflow add refuses them by name.
 */
export const RETIRED_STACK_MODULES: Readonly<Record<string, string>> = {
  "pro.core": "server.django and server.gin",
  "pro.django": "server.django",
  "pro.gin": "server.gin",
};

/** IDs 2.0 no longer composes, with the reason. */
const REMOVED_MODULES: Readonly<Record<string, string>> = {
  "database.mongo": "MongoDB is no longer offered in Praxis 2.0 (PostgreSQL is the only server database; Convex is the document-style option)",
  "cache.memcached": "Memcached is no longer offered in Praxis 2.0 (use capability.redis-cache)",
};

/** Module ids `praxiflow add` accepts for a project of this kind. */
export function addableModules(config: PraxisConfig): string[] {
  if (config.projectType === "pro-backend") {
    return [
      ...proCapabilities
        .filter((capability) => capability !== "kubernetes" && capability !== "terraform")
        .map((capability) => `pro.capability.${capability}`),
      "pro.kubernetes",
      ...cloudProviders.map((cloud) => `pro.terraform.${cloud}`),
    ];
  }
  const modules: string[] = [];
  if (config.backend) {
    modules.push(
      ...DATABASES.map((value) => `database.${value}`),
      ...AUTHS.map((value) => `auth.${value}`),
      ...CACHES.map((value) => `cache.${value}`),
    );
  }
  if (isExpressBackend(config)) {
    modules.push(
      "auth.social",
      "auth.fine-grained",
      ...EXPRESS_CAPABILITY_MODULES.map((capability) => `capability.${capability}`),
      "infra.kubernetes",
      ...cloudProviders.map((cloud) => `infra.terraform.${cloud}`),
    );
  }
  // Railway and Render host server backends; a serverless platform deploys its own.
  const deployments = config.serverless
    ? DEPLOYMENTS.filter((value) => value !== "railway" && value !== "render" && !(value === "docker" && !config.frontend))
    : DEPLOYMENTS;
  modules.push(...deployments.map((value) => `deployment.${value}`));
  if (config.frontend) {
    const framework = config.frontend.framework;
    modules.push(...UI_STYLE_IDS.filter((style) => supportsUiTemplate(style, framework)).map((style) => `ui.${style}`));
  }
  return modules;
}

export class AddUsageError extends Error {
  readonly exitCode = 2;
}

export interface AddableModule {
  /** The id to pass to praxiflow add. */
  id: string;
  /** The module implies Terraform and the project has no cloud yet: pass --cloud. */
  needsCloud?: boolean;
}

/**
 * The modules `praxiflow add` would accept for this exact configuration: not
 * already present, not in a slot another module holds, and passing the same
 * validation and compatibility rules as create.
 */
export function modulesAddableTo(config: PraxisConfig): AddableModule[] {
  const result: AddableModule[] = [];
  const seen = new Set<string>();
  const push = (module: AddableModule) => {
    if (seen.has(module.id)) return;
    seen.add(module.id);
    result.push(module);
  };
  for (const id of addableModules(config)) {
    try {
      const change = addModuleToConfig(config, id);
      if (!change.alreadyPresent) push({ id: change.module });
    } catch (error) {
      if ((config.projectType !== "pro-backend" && !isExpressBackend(config)) || !(error instanceof AddUsageError) || !/needs a cloud/.test(error.message)) continue;
      try {
        const change = addModuleToConfig(config, id, { cloud: cloudProviders[0] });
        if (!change.alreadyPresent) push({ id: change.module, needsCloud: true });
      } catch {
        // Not addable with a cloud either.
      }
    }
  }
  return result;
}

/**
 * The 2.0 name of a module ID, for what the CLI shows people (status, the
 * add listing): auth.self-hosted is auth.jwt, cache.redis is
 * capability.redis-cache, pro.capability.<id> is capability.<id>, and
 * pro.kubernetes and pro.terraform.<cloud> are infra.*. praxiflow add takes
 * every one of them. Other IDs are unchanged.
 */
export function displayModuleId(id: string): string {
  if (id === "auth.self-hosted" || id === "pro.capability.jwt-auth") return "auth.jwt";
  if (id === "pro.capability.social-auth") return "auth.social";
  if (id === "pro.capability.fine-grained-auth") return "auth.fine-grained";
  if (id === "cache.redis") return "capability.redis-cache";
  if (id === "pro.kubernetes") return "infra.kubernetes";
  if (id.startsWith("pro.terraform.")) return `infra.terraform.${id.slice("pro.terraform.".length)}`;
  if (id.startsWith("pro.capability.")) return `capability.${id.slice("pro.capability.".length)}`;
  return id;
}

export interface ConfigChange {
  /** The module id as Praxis names it, e.g. cache.redis or pro.capability.sentry. */
  module: string;
  /** The configuration with the module added; equal to the input when already present. */
  config: PraxisConfig;
  /** Set when the project already has the module. */
  alreadyPresent?: string;
}

/**
 * Turns `praxiflow add <module>` into the configuration the project would have
 * had if the module had been chosen at create time. The result passes the same
 * validation and compatibility rules as create. `add` only adds: switching a
 * slot that already holds another module (memcached to redis) or changing the
 * project type is refused, because it means removing code.
 */
export function addModuleToConfig(
  config: PraxisConfig,
  requested: string,
  options: { cloud?: string } = {},
): ConfigChange {
  const module = normalizeModuleId(config, requested.trim());
  const next = config.projectType === "pro-backend"
    ? addToPro(config, module, options.cloud)
    : isExpressBackend(config) && isExpressCapabilityModule(module)
      ? addToExpress(config, module, options.cloud)
      : addToFlow(config, module);
  if (next.alreadyPresent) return next;
  // The validated configuration is canonical (capabilities and targets in
  // catalog order), so the project matches one created with the module.
  const validated = validateConfig(next.config);
  resolveModules(validated);
  return { ...next, config: validated };
}

function normalizeModuleId(config: PraxisConfig, requested: string): string {
  if (!requested) throw new AddUsageError("praxiflow add needs a module, for example: praxiflow add cache.redis");
  const known = addableModules(config);
  if (known.includes(requested)) return requested;
  // A backend-only serverless project has nothing to put in an image; create refuses --deploy docker there too.
  if ((requested === "deployment.docker" || requested === "docker") && config.projectType !== "pro-backend" && config.serverless && !config.frontend) {
    if (config.deployment?.includes("docker")) return "deployment.docker";
    throw new AddUsageError(
      "deployment.docker needs a frontend or a server backend: this project is a serverless backend only, which its platform hosts.",
    );
  }
  if (isExpressBackend(config) && requested === "infra.terraform") {
    // The cloud comes from --cloud; addToExpress asks for it when it is missing.
    return requested;
  }
  if (REMOVED_MODULES[requested]) {
    throw new AddUsageError(`${requested} cannot be added: ${REMOVED_MODULES[requested]}.`);
  }
  const alias = moduleAlias(config, requested);
  if (alias) return alias;
  if (/^(server|serverless|workspace|foundation)\.|^infra\.(compose|terraform\.shared)$/.test(requested)) {
    throw new AddUsageError(
      `${requested} is part of the project's architecture and cannot be added to an existing project. ` +
        "Generate a new project with the architecture you want instead.",
    );
  }
  if (/^(capability|auth|infra)\./.test(requested)) {
    throw new AddUsageError(
      `${requested} is not available for this ${config.projectType} project in this build. Modules you can add: ${[...new Set(known.map(displayModuleId))].join(", ")}`,
    );
  }
  if (config.projectType === "pro-backend") {
    if (requested === "kubernetes" || requested === "pro.capability.kubernetes") return "pro.kubernetes";
    if (requested === "terraform" || requested === "pro.capability.terraform") return "pro.terraform";
    if (/^pro\.terraform\.[a-z]+$/.test(requested)) return requested;
    if (isProCapability(requested)) return `pro.capability.${requested}`;
    if (requested.startsWith("capability.")) return `pro.${requested}`;
  }
  const bySuffix = known.filter((id) => id.slice(id.indexOf(".") + 1) === requested);
  if (bySuffix.length === 1) return bySuffix[0];
  if (RETIRED_STACK_MODULES[requested]) {
    throw new AddUsageError(
      `${requested} is a Praxis 1.x stack template, replaced by ${RETIRED_STACK_MODULES[requested]} in 2.0; it is part of the project type and cannot be added to an existing project. ` +
        "Generate a new project with the stack you want instead.",
    );
  }
  if (/^(frontend|backend|styling|base|pro\.compose)\b/.test(requested)) {
    throw new AddUsageError(
      `${requested} is part of the project type and cannot be added to an existing project. ` +
        "Generate a new project with the stack you want instead.",
    );
  }
  throw new AddUsageError(
    `Unknown module "${requested}" for this ${config.projectType} project. Modules you can add: ${[...new Set(known.map(displayModuleId))].join(", ")}`,
  );
}

/** Modules addToExpress handles: capabilities, auth options and infrastructure on Express. */
function isExpressCapabilityModule(module: string): boolean {
  return module === "cache.redis" || module === "auth.self-hosted" || module === "auth.social" || module === "auth.fine-grained"
    || module.startsWith("capability.") || module.startsWith("infra.");
}

/**
 * Adds a capability, an authentication option or infrastructure to an Express
 * backend on its version 4 record: the requested list (resolved again, so the
 * implications follow as at create time), backend.auth, or
 * backend.infrastructure. A capability another one already brings in is
 * reported as present.
 */
function addToExpress(config: LegacyPraxisConfig, module: string, cloud: string | undefined): ConfigChange {
  const v4 = structuredClone(legacyToV4(config).config) as PraxisConfigV4;
  const backend = v4.backend;
  if (!backend || backend.architecture !== "server") throw new AddUsageError(`${module} needs a server backend.`);
  const resolved = new Set<string>(backend.capabilities.resolved);
  const present = (capability: string, display: string): ConfigChange | undefined => {
    if (!resolved.has(capability)) return undefined;
    const direct = backend.capabilities.requested.includes(capability as never)
      || (capability === "jwt-auth" && backend.auth.provider === "jwt")
      || (capability === "social-auth" && backend.auth.social)
      || (capability === "fine-grained-auth" && backend.auth.fineGrained)
      || (capability === "kubernetes" && backend.infrastructure.kubernetes)
      || (capability === "terraform" && backend.infrastructure.terraform !== null);
    return {
      module: display,
      config,
      alreadyPresent: direct
        ? `${display} is already part of this project.`
        : `${display} is already part of this project: another capability implies it.`,
    };
  };
  let display = module;
  if (module === "auth.self-hosted") {
    const already = present("jwt-auth", module);
    if (already) return already;
    if (backend.auth.provider !== "none") {
      throw new AddUsageError(
        `This project already uses auth.${backend.auth.provider === "jwt" ? "self-hosted" : backend.auth.provider}. praxiflow add only adds modules; replacing it with ${module} means removing code, which it does not do.`,
      );
    }
    backend.auth.provider = "jwt";
  } else if (module === "auth.social") {
    const already = present("social-auth", module);
    if (already) return already;
    if (backend.auth.provider === "clerk" || backend.auth.provider === "supabase") {
      throw new AddUsageError(`auth.social is part of ${backend.auth.provider === "clerk" ? "Clerk" : "Supabase Auth"}, which this project uses: turn the providers on in its dashboard.`);
    }
    backend.auth.social = true;
  } else if (module === "auth.fine-grained") {
    const already = present("fine-grained-auth", module);
    if (already) return already;
    if (backend.auth.provider !== "jwt") {
      throw new AddUsageError("auth.fine-grained checks roles of the API's own accounts, so it needs JWT auth: add auth.jwt first.");
    }
    backend.auth.fineGrained = true;
  } else if (module === "infra.kubernetes") {
    const already = present("kubernetes", module);
    if (already) return already;
    backend.infrastructure.kubernetes = true;
  } else if (module.startsWith("infra.terraform")) {
    const fromId = module.split(".")[2];
    if (fromId && cloud && fromId !== cloud) throw new AddUsageError(`${module} and --cloud ${cloud} disagree. Pass one of them.`);
    const selected = fromId ?? cloud;
    if (!selected) {
      throw new AddUsageError(`Terraform needs a cloud. Run praxiflow add infra.terraform.<cloud>, with one of: ${cloudProviders.join(", ")}.`);
    }
    if (!(cloudProviders as readonly string[]).includes(selected)) {
      throw new AddUsageError(`Unsupported cloud "${selected}". Use one of: ${cloudProviders.join(", ")}.`);
    }
    display = `infra.terraform.${selected}`;
    if (backend.infrastructure.terraform === selected) return { module: display, config, alreadyPresent: `${display} is already part of this project.` };
    if (backend.infrastructure.terraform !== null) {
      throw new AddUsageError(`This project's Terraform targets ${backend.infrastructure.terraform}; it cannot also target ${selected}.`);
    }
    backend.infrastructure.terraform = selected as CloudProvider;
  } else {
    const capability = (module === "cache.redis" ? "redis-cache" : module.slice("capability.".length)) as ProCapability;
    if (!isProCapability(capability)) throw new AddUsageError(`Unknown capability "${capability}".`);
    const already = present(capability, module);
    if (already) return already;
    backend.capabilities.requested = [...backend.capabilities.requested, capability];
  }
  // Recomputed from the answers; the record must not carry a stale list.
  delete (backend.capabilities as { resolved?: unknown }).resolved;
  const implied = resolveProCapabilities([
    ...backend.capabilities.requested,
    ...(backend.auth.provider === "jwt" ? ["jwt-auth" as const] : []),
    ...(backend.auth.social ? ["social-auth" as const] : []),
    ...(backend.auth.fineGrained ? ["fine-grained-auth" as const] : []),
    ...(backend.infrastructure.kubernetes ? ["kubernetes" as const] : []),
  ]);
  if (implied.includes("terraform") && backend.infrastructure.terraform === null) {
    if (!cloud) {
      throw new AddUsageError(`${display} implies Terraform, which needs a cloud. Pass --cloud with one of: ${cloudProviders.join(", ")}.`);
    }
    if (!(cloudProviders as readonly string[]).includes(cloud)) {
      throw new AddUsageError(`Unsupported cloud "${cloud}". Use one of: ${cloudProviders.join(", ")}.`);
    }
    backend.infrastructure.terraform = cloud as CloudProvider;
  } else if (cloud && !implied.includes("terraform") && !module.startsWith("infra.terraform")) {
    throw new AddUsageError("--cloud is only used when Terraform is part of the project.");
  }
  try {
    return { module: display, config: validateConfig(v4) };
  } catch (error) {
    throw new AddUsageError(`${display} cannot be added to this project: ${error instanceof Error ? error.message : String(error)}`);
  }
}

function addToFlow(config: LegacyPraxisConfig, module: string): ConfigChange {
  const [kind, value] = [module.slice(0, module.indexOf(".")), module.slice(module.indexOf(".") + 1)];
  const next: LegacyPraxisConfig = structuredClone(config);
  delete next.installDependencies;
  delete next.initializeGit;

  if (kind === "database" || kind === "auth" || kind === "cache") {
    if (!next.backend) {
      throw new AddUsageError(
        `${module} needs a backend, and this is a ${config.projectType} project. praxiflow add cannot change the project type.`,
      );
    }
    const current = next.backend[kind];
    if (current === value) return { module, config, alreadyPresent: `${module} is already part of this project.` };
    if (current !== "none") {
      throw new AddUsageError(
        `This project already uses ${kind}.${current}. praxiflow add only adds modules; replacing ${kind}.${current} with ${module} means removing code, which it does not do.`,
      );
    }
    (next.backend as unknown as Record<string, string>)[kind] = value;
    return { module, config: next };
  }
  if (kind === "deployment") {
    const target = value as DeploymentTarget;
    if (next.deployment.includes(target)) {
      return { module, config, alreadyPresent: `${module} is already part of this project.` };
    }
    next.deployment = [...next.deployment, target];
    return { module, config: next };
  }
  if (kind === "ui") {
    if (!next.frontend) {
      throw new AddUsageError(`${module} needs a frontend, and this is a backend project.`);
    }
    if (!isUiStyleId(value)) throw new AddUsageError(`Unknown UI template "${value}".`);
    if (!supportsUiTemplate(value, next.frontend.framework)) {
      throw new AddUsageError(`${unsupportedUiTemplateMessage(value, next.frontend.framework)}.`);
    }
    const ui = next.frontend.ui ?? { mode: "starter" };
    if (ui.mode === "template") {
      if (ui.style === value) return { module, config, alreadyPresent: `${module} is already part of this project.` };
      throw new AddUsageError(
        `This project already uses the ui.${ui.style} template. praxiflow add does not replace one template with another.`,
      );
    }
    next.frontend.ui = { mode: "template", style: value as UiStyleId };
    return { module, config: next };
  }
  throw new AddUsageError(`Unknown module "${module}".`);
}

function addToPro(config: ProPraxisConfig, module: string, cloud: string | undefined): ConfigChange {
  const next: ProPraxisConfig = structuredClone(config);
  delete next.installDependencies;
  delete next.initializeGit;
  let capability: ProCapability;
  let selectedCloud: string | undefined = cloud;
  if (module === "pro.kubernetes") {
    capability = "kubernetes";
  } else if (module.startsWith("pro.terraform")) {
    capability = "terraform";
    const fromId = module.split(".")[2];
    if (fromId && cloud && fromId !== cloud) {
      throw new AddUsageError(`${module} and --cloud ${cloud} disagree. Pass one of them.`);
    }
    selectedCloud = fromId ?? cloud;
    if (!selectedCloud) {
      throw new AddUsageError(
        `Terraform needs a cloud. Run praxiflow add pro.terraform.<cloud>, with one of: ${cloudProviders.join(", ")}.`,
      );
    }
    if (!(cloudProviders as readonly string[]).includes(selectedCloud)) {
      throw new AddUsageError(`Unsupported cloud "${selectedCloud}". Use one of: ${cloudProviders.join(", ")}.`);
    }
  } else {
    capability = module.slice("pro.capability.".length) as ProCapability;
    if (!isProCapability(capability)) throw new AddUsageError(`Unknown Pro capability "${capability}".`);
  }
  const display = capability === "kubernetes"
    ? "pro.kubernetes"
    : capability === "terraform" ? `pro.terraform.${selectedCloud}` : `pro.capability.${capability}`;

  if (config.pro.requestedCapabilities.includes(capability)) {
    return { module: display, config, alreadyPresent: `${display} is already part of this project.` };
  }
  if (config.pro.resolvedCapabilities.includes(capability)) {
    return {
      module: display,
      config,
      alreadyPresent: `${display} is already part of this project: another capability implies it.`,
    };
  }
  next.pro.requestedCapabilities = [...config.pro.requestedCapabilities, capability];
  next.pro.resolvedCapabilities = resolveProCapabilities(next.pro.requestedCapabilities);
  if (next.pro.resolvedCapabilities.includes("terraform")) {
    if (next.pro.cloud && selectedCloud && next.pro.cloud !== selectedCloud) {
      throw new AddUsageError(`This project's Terraform targets ${next.pro.cloud}; it cannot also target ${selectedCloud}.`);
    }
    if (!next.pro.cloud) {
      if (!selectedCloud) {
        throw new AddUsageError(
          `${display} implies Terraform, which needs a cloud. Pass --cloud with one of: ${cloudProviders.join(", ")}.`,
        );
      }
      next.pro.cloud = selectedCloud as CloudProvider;
    }
  } else if (selectedCloud) {
    throw new AddUsageError("--cloud is only used when Terraform is part of the project.");
  }
  return { module: display, config: next };
}
