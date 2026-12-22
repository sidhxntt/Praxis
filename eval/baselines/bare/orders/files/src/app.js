// The route table. src/server.js builds the application from `routes` and
// awaits `start` before listening; both exports must exist.

import { authRoutes } from "./auth.js";
import { orderRoutes } from "./features/orders.js";

export const routes = [...authRoutes, ...orderRoutes];

export const start = async () => {};
