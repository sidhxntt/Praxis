import type { Router } from "express";
import type { AppConfig } from "../../config/index.js";
import { createBookingsRepository } from "./repository.js";
import { createBookingsRoutes } from "./routes.js";
import { createBookingsService } from "./service.js";

/**
 * The bookings module's public entry: the only file the router and the jobs
 * import. The repository and the service are created once for the process, so
 * the reminder job in src/jobs sees the same rows as the routes.
 */

const repository = createBookingsRepository();
const service = createBookingsService({ bookings: repository });

export interface BookingsModuleDependencies {
  config: Pick<AppConfig, "auth">;
}

export function createBookingsRouter(deps: BookingsModuleDependencies): Router {
  return createBookingsRoutes(service, deps.config.auth);
}

/** The module's service, for jobs (src/jobs/**) that work on bookings. */
export const bookingsService = service;

export type { PublicBooking } from "./schemas.js";
