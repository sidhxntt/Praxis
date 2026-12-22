import type { Router } from "express";
import type { AppConfig } from "../../config/index.js";
import type { SocialProviderName } from "../../config/social.js";
import { createOAuthProviders, type OAuthProvider } from "../../platform/oauth.js";
import { createSocialRoutes } from "./routes.js";
import { createSocialService } from "./service.js";

/**
 * The social module's public entry: the only file other modules and the router
 * import. src/http/router.ts mounts the router under /api/v1.
 *
 * The callback answers with the provider's identity of the user
 * ({ provider, subject, email }); a module that keeps accounts links them by
 * provider and subject, never by email alone.
 */

export interface SocialModuleDependencies {
  config: Pick<AppConfig, "social">;
  /** The providers to use; built from config.social when left out (tests pass stand-ins). */
  providers?: ReadonlyMap<SocialProviderName, OAuthProvider>;
}

export function createSocialRouter(deps: SocialModuleDependencies): Router {
  const { social } = deps.config;
  const providers = deps.providers ?? createOAuthProviders(social.providers, { userAgent: "{{projectName}}-api" });
  const service = createSocialService({ providers, sessionSecret: social.sessionSecret });
  return createSocialRoutes(service, { secureCookies: social.secureCookies });
}

export { STATE_COOKIE } from "./routes.js";
export type { SocialIdentity } from "./schemas.js";
