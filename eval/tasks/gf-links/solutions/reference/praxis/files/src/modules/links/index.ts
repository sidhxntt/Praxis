import type { Router } from "express";
import type { AppConfig } from "../../config/index.js";
import { createLinksRepository } from "./repository.js";
import { createLinksRoutes } from "./routes.js";
import { createLinksService } from "./service.js";

/** The links module's public entry: the only file the router imports. */

const repository = createLinksRepository();
const service = createLinksService({ links: repository });

export interface LinksModuleDependencies {
  config: Pick<AppConfig, "auth">;
}

export function createLinksRouter(deps: LinksModuleDependencies): Router {
  return createLinksRoutes(service, deps.config.auth);
}

export type { PublicLink } from "./schemas.js";
