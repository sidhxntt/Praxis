import { Router } from "express";
import type { AppConfig } from "../config/index.js";
import type { Database } from "../platform/database.js";
import type { Locks } from "../platform/locks.js";
import type { Logger } from "../platform/logger.js";
// @praxis:imports

/** What module routers receive. Modules take what they need from it; nothing else is global. */
export interface ApiDependencies {
  config: AppConfig;
  db: Database;
  locks: Locks;
  logger: Logger;
}

/**
 * The API under /api/v1. Each feature module exports a router factory from its
 * public entry (src/modules/<feature>/index.ts) and is mounted here, without a
 * path of its own, at the anchor, by `praxiflow add resource` or by hand:
 *
 *   import { createOrdersRouter } from "../modules/orders/index.js";
 *   router.use(createOrdersRouter(deps));
 *
 * This is the one file in src/http that may import modules, and only their
 * index.ts (.dependency-cruiser.cjs). Add each route to openapi/openapi.yaml in
 * the same change: test/contract/openapi.test.ts fails when they disagree.
 */
export function createApiRouter(deps: ApiDependencies): Router {
  const router = Router({ strict: true, caseSensitive: true });
  void deps; // Unused until the first module is mounted below.
  // @praxis:routes
  return router;
}
