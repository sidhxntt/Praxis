import type { Router } from "express";
import type { AppConfig } from "../../config/index.js";
import { createOrdersRepository } from "./repository.js";
import { createOrdersRoutes } from "./routes.js";
import { createOrdersService } from "./service.js";

/**
 * The orders module's public entry: the only file the router imports.
 * src/http/router.ts mounts it with `router.use(createOrdersRouter(deps))`.
 *
 * The repository and the service are created once for the process, because the
 * evaluation's baseline keeps its rows in memory and a background job in
 * src/jobs/ has to see the same rows as the routes.
 */

const repository = createOrdersRepository();
const service = createOrdersService({ orders: repository });

export interface OrdersModuleDependencies {
  config: Pick<AppConfig, "auth">;
}

export function createOrdersRouter(deps: OrdersModuleDependencies): Router {
  return createOrdersRoutes(service, deps.config.auth);
}

/** The module's service, for jobs (src/jobs/**) that work on orders. */
export const ordersService = service;

export type { PublicOrder } from "./schemas.js";
