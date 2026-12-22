// The route table: sign-in, items and reservations.

import { authRoutes } from "./auth.js";
import { inventoryRoutes } from "./features/inventory.js";

export const routes = [...authRoutes, ...inventoryRoutes];

export const start = async () => {};
