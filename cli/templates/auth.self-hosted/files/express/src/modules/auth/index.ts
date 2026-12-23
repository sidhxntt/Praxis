import type { Router } from "express";
import type { AppConfig } from "../../config/index.js";
import { createRevocationsRepository, createUsersRepository, type UsersDatabase } from "./repository.js";
import { createAuthRoutes } from "./routes.js";
import { createAuthService } from "./service.js";

/**
 * The auth module's public entry: the only file other modules and the router
 * import. src/http/router.ts mounts the router under /api/v1.
 */

export interface AuthModuleDependencies {
  config: Pick<AppConfig, "auth">;
  db: UsersDatabase;
}

export function createAuthRouter(deps: AuthModuleDependencies): Router {
  const service = createAuthService({
    users: createUsersRepository(deps.db),
    revocations: createRevocationsRepository(deps.db),
    config: deps.config.auth,
  });
  return createAuthRoutes(service, deps.config.auth);
}

export type { Principal } from "../../http/middleware/auth.js";
export type { AuthSession, PublicUser, TokenPair } from "./schemas.js";
