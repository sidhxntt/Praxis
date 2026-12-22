import type { Router } from "express";
import type { AppConfig } from "../../config/index.js";
import { createAuthorizer, type Authorizer } from "../../http/middleware/authorize.js";
import { createRolesRepository, type RolesDatabase } from "./repository.js";
import { createRolesRoutes } from "./routes.js";
import { createRolesService } from "./service.js";

/**
 * The roles module's public entry: the only file other modules and the router
 * import. It owns the user_roles table and builds the authorizer other
 * modules guard their routes with:
 *
 *   import { createAuthorization } from "../roles/index.js";
 *   const authorization = createAuthorization(deps);
 *   router.delete("/orders/:id", ...authorization.can("delete", "Order"), handler);
 */

export interface RolesModuleDependencies {
  config: Pick<AppConfig, "auth">;
  db: RolesDatabase;
}

/** Route guards that apply src/http/policy.ts with the caller's current roles. */
export function createAuthorization(deps: RolesModuleDependencies): Authorizer {
  const service = createRolesService({ roles: createRolesRepository(deps.db) });
  return createAuthorizer({ auth: deps.config.auth, rolesOf: service.rolesOf });
}

export function createRolesRouter(deps: RolesModuleDependencies): Router {
  const service = createRolesService({ roles: createRolesRepository(deps.db) });
  return createRolesRoutes(service, createAuthorization(deps));
}

export { ROLES, type Role } from "../../http/policy.js";
export type { UserRoles } from "./schemas.js";
