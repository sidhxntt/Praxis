// The route table: sign-in and bookings, with the reminder job started by the
// startup hook and stopped on shutdown.

import { authRoutes } from "./auth.js";
import { bookingRoutes, startReminders } from "./features/bookings.js";

export const routes = [...authRoutes, ...bookingRoutes];

export const start = async (app) => {
  const reminders = startReminders();
  app.ready.onShutdown = reminders.stop;
};
