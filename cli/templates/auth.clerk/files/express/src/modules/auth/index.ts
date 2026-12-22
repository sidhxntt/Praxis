import type { Router } from "express";
import type { AppConfig } from "../../config/index.js";
import { createAuthRoutes } from "./routes.js";

/**
 * The auth module's public entry: the only file other modules and the router
 * import. src/http/router.ts mounts the router under /api/v1.
 */

export interface AuthModuleDependencies {
  config: Pick<AppConfig, "auth">;
}

export function createAuthRouter(deps: AuthModuleDependencies): Router {
  return createAuthRoutes(deps.config.auth);
}

export type { Principal } from "../../http/middleware/auth.js";
