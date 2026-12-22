import type { Router } from "express";
import type { AppConfig } from "../../config/index.js";
import { createInventoryRepository } from "./repository.js";
import { createInventoryRoutes } from "./routes.js";
import { createInventoryService } from "./service.js";

/** The inventory module's public entry: the only file the router imports. */

const repository = createInventoryRepository();
const service = createInventoryService({ inventory: repository });

export interface InventoryModuleDependencies {
  config: Pick<AppConfig, "auth">;
}

export function createInventoryRouter(deps: InventoryModuleDependencies): Router {
  return createInventoryRoutes(service, deps.config.auth);
}

export type { PublicItem, PublicReservation } from "./schemas.js";
