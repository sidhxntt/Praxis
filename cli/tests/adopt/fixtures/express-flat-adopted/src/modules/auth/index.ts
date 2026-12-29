import type { Router } from "express";
import type { AppConfig } from "../../config/index.js";
import { createAuthRepository, type AuthDatabase } from "./repository.js";
import { createAuthRoutes, createRequireUser } from "./routes.js";
import { createAuthService } from "./service.js";

/** The auth module's public entry: the only file other modules, the router and the jobs import. */

export interface AuthModuleDependencies {
  config: Pick<AppConfig, "auth">;
  db: AuthDatabase;
}

const serviceOf = (deps: AuthModuleDependencies) =>
  createAuthService({ users: createAuthRepository(deps.db), secret: deps.config.auth.jwtSecret });

export function createAuthRouter(deps: AuthModuleDependencies): Router {
  return createAuthRoutes(serviceOf(deps));
}

/** Middleware for routes that need a signed-in user; it sets response.locals.userId. */
export function requireUser(deps: AuthModuleDependencies) {
  return createRequireUser(serviceOf(deps));
}
// @praxis:exports
