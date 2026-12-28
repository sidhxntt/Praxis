import { AUTH_CAPABILITIES, Capability, INFRASTRUCTURE_CAPABILITIES } from "./capabilities";
import { PraxisConfig } from "./legacy";
import { normalizeConfig } from "./normalize";
import { backendKind, defaultTemplatesRoot, templateFolders } from "./transition";
import { DEPLOYMENT_TARGETS_V4, PraxisConfigV4 } from "./v4";

/**
 * The single resolver (spec section 4.3): configuration -> ordered module IDs,
 * one ordering rule for every project:
 *
 *   workspace -> stack -> database -> auth -> capabilities (catalog order)
 *     -> infrastructure -> foundation -> frontend -> design kit -> deployment
 *
 * IDs follow the 2.0 taxonomy: workspace.fullstack, server.express|django|gin,
 * serverless.convex|supabase, database.postgres, auth.jwt|clerk|supabase|
 * social|fine-grained, capability.<id>, infra.compose|kubernetes|
 * terraform.shared|terraform.<cloud>, foundation.core, frontend.<framework>,
 * styling.tailwind-shadcn, ui.<style>, foundation.design, deployment.<target>.
 * foundation.core comes after everything it describes, because it reads the
 * resolved set. foundation.design (the design and agent kit: skills in
 * .claude/skills, guides in docs/agents, DESIGN.md's design decisions) comes with
 * every frontend, after the frontend modules whose DESIGN.md it extends;
 * backend-only projects have none.
 *
 * Accepts a version 4 record or an engine view; both are validated first.
 */
export function resolveModuleIds(config: PraxisConfigV4 | PraxisConfig): string[] {
  const record = asConfigV4(config);
  const modules: string[] = [];
  if (record.shape === "fullstack") modules.push("workspace.fullstack");

  const backend = record.backend;
  if (backend?.architecture === "server") {
    modules.push(`server.${backend.stack}`, `database.${backend.database}`);
  } else if (backend) {
    modules.push(`serverless.${backend.platform}`);
  }
  if (backend) {
    const resolved = backend.capabilities.resolved;
    if (resolved.includes("jwt-auth")) modules.push("auth.jwt");
    if (backend.auth.provider === "clerk") modules.push("auth.clerk");
    if (backend.auth.provider === "supabase") modules.push("auth.supabase");
    if (resolved.includes("social-auth")) modules.push("auth.social");
    if (resolved.includes("fine-grained-auth")) modules.push("auth.fine-grained");
    const chosenElsewhere: readonly Capability[] = [...AUTH_CAPABILITIES, ...INFRASTRUCTURE_CAPABILITIES];
    for (const capability of resolved) {
      if (!chosenElsewhere.includes(capability)) modules.push(`capability.${capability}`);
    }
  }
  if (backend?.architecture === "server") {
    modules.push("infra.compose");
    if (backend.capabilities.resolved.includes("kubernetes")) modules.push("infra.kubernetes");
    if (backend.capabilities.resolved.includes("terraform")) {
      modules.push("infra.terraform.shared", `infra.terraform.${backend.infrastructure.terraform}`);
    }
  }
  modules.push("foundation.core");

  const frontend = record.frontend;
  if (frontend) {
    modules.push(`frontend.${frontend.framework}`, `styling.${frontend.styling}`);
    if (frontend.ui.mode === "template") modules.push(`ui.${frontend.ui.style}`);
    modules.push("foundation.design");
  }
  const targets = new Set<string>([
    ...(frontend?.deployment ?? []),
    ...(backend?.architecture === "server" ? backend.deployment : []),
  ]);
  for (const target of DEPLOYMENT_TARGETS_V4) {
    if (targets.has(target)) modules.push(`deployment.${target}`);
  }
  return modules;
}

export interface ResolveOptions {
  /** The templates folder; a folder named after a new module ID there takes over from the transition table. */
  templatesRoot?: string;
}

/**
 * The template folders the composer applies for this configuration, in
 * order: resolveModuleIds mapped through the transition table
 * (config/transition.ts). Throws NotAvailableYetError, before anything is
 * written, when the configuration needs a module this build cannot compose.
 *
 * While the 1.x templates serve 2.0, these are the IDs the composer, the
 * agent files, `doctor`, `diff` and `add` work with; praxis.config.json
 * records resolveModuleIds.
 */
export function resolveModules(config: PraxisConfigV4 | PraxisConfig, options: ResolveOptions = {}): string[] {
  const record = asConfigV4(config);
  return templateFolders(
    resolveModuleIds(record),
    backendKind(record),
    options.templatesRoot ?? defaultTemplatesRoot(),
  );
}

/** A configuration of any supported version as a validated version 4 record. */
export function asConfigV4(config: PraxisConfigV4 | PraxisConfig | Record<string, unknown>): PraxisConfigV4 {
  return normalizeConfig(config).config;
}
