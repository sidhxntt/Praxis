/**
 * Deprecated: the capability catalog moved to config/capabilities.ts in
 * Praxis 2.0. These names stay for one release so code written against 1.x
 * keeps compiling; new code imports from "./capabilities".
 *
 * ProStack and ProConfig still describe the 1.x "pro-backend" record, which
 * Praxis reads (and normalises to schema version 4) and which the transition
 * engine view uses for Django and Gin.
 */
import {
  CAPABILITIES,
  CAPABILITY_IMPLICATIONS,
  Capability,
  CLOUD_PROVIDERS,
  CloudProvider,
  isCapability,
  RECOMMENDED_CAPABILITIES,
  resolveCapabilities,
} from "./capabilities";

export type { CloudProvider } from "./capabilities";

/** 1.x Pro stack names; schema version 4 calls them "django" and "gin". */
export const proStacks = ["python-django", "go-gin"] as const;
export type ProStack = (typeof proStacks)[number];

/** @deprecated Use CLOUD_PROVIDERS from ./capabilities. */
export const cloudProviders = CLOUD_PROVIDERS;
/** @deprecated Use CAPABILITIES from ./capabilities. */
export const proCapabilities = CAPABILITIES;
/** @deprecated Use Capability from ./capabilities. */
export type ProCapability = Capability;

export interface ProConfig {
  stack: ProStack;
  requestedCapabilities: ProCapability[];
  resolvedCapabilities: ProCapability[];
  cloud?: CloudProvider;
}

/** @deprecated Use RECOMMENDED_CAPABILITIES from ./capabilities. */
export const recommendedProCapabilities: ProCapability[] = [...RECOMMENDED_CAPABILITIES];

/** @deprecated Use CAPABILITY_IMPLICATIONS from ./capabilities. */
export const PRO_CAPABILITY_IMPLICATIONS = CAPABILITY_IMPLICATIONS;

/** @deprecated Use isCapability from ./capabilities. */
export function isProCapability(value: unknown): value is ProCapability {
  return isCapability(value);
}

/** @deprecated Use resolveCapabilities from ./capabilities. */
export function resolveProCapabilities(capabilities: ProCapability[]): ProCapability[] {
  return resolveCapabilities(capabilities);
}
