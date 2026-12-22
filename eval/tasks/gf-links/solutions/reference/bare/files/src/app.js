// The route table: sign-in and short links.

import { authRoutes } from "./auth.js";
import { linkRoutes } from "./features/links.js";

export const routes = [...authRoutes, ...linkRoutes];

export const start = async () => {};
