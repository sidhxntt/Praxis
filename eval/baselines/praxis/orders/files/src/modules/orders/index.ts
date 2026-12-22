import type { Router } from "express";
import type { AppConfig } from "../../config/index.js";
import { createOrdersRepository } from "./repository.js";
import { createOrdersRoutes } from "./routes.js";
import { createOrdersService } from "./service.js";

/**
 * The orders module's public entry: the only file the router imports.
 * src/http/router.ts mounts it under /api/v1/orders.
 */

export interface OrdersModuleDependencies {
  config: Pick<AppConfig, "auth">;
}

export function createOrdersRouter(deps: OrdersModuleDependencies): Router {
  const service = createOrdersService({ orders: createOrdersRepository() });
  return createOrdersRoutes(service, deps.config.auth);
}

export type { PublicOrder } from "./schemas.js";
