import type { Router } from "express";
import { createUsersRepository, type UsersDatabase } from "./repository.js";
import { createUsersRoutes } from "./routes.js";
import { createUsersService } from "./service.js";

/** The users module's public entry: the only file other modules, the router and the jobs import. */

export interface UsersModuleDependencies {
  db: UsersDatabase;
}

export function createUsersRouter(deps: UsersModuleDependencies): Router {
  return createUsersRoutes(createUsersService({ users: createUsersRepository(deps.db) }));
}
// @praxis:exports
