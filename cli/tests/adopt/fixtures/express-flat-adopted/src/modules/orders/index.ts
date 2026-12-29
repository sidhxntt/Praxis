import type { Router } from "express";
import { requireUser, type AuthModuleDependencies } from "../auth/index.js";
import { createOrdersRepository, type OrdersDatabase } from "./repository.js";
import { createOrdersRoutes } from "./routes.js";
import { createOrdersService } from "./service.js";

/** The orders module's public entry: the only file other modules, the router and the jobs import. */

export type OrdersModuleDependencies = AuthModuleDependencies & { db: OrdersDatabase };

export function createOrdersRouter(deps: OrdersModuleDependencies): Router {
  return createOrdersRoutes(createOrdersService({ orders: createOrdersRepository(deps.db) }), requireUser(deps));
}
// @praxis:exports
