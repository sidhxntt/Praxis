// Wires the bookings module and its reminder job into a fresh Praxis project:
// the router anchor, the config anchors for the reminder window, and the
// composition root's platform and shutdown anchors. Sign-up, sign-in and
// /api/v1/me come from the project's own auth module.

export default async function apply({ helpers }) {
  helpers.mountPraxisModule("bookings", "createBookingsRouter");

  helpers.insertBefore(
    "src/config/index.ts",
    "// @praxis:config",
    `REMINDER_WINDOW_SECONDS: withDefault(integer(1, 30 * 24 * 3_600), 3_600),`,
  );
  helpers.insertBefore(
    "src/config/index.ts",
    "// @praxis:config-shape",
    `/** Bookings (src/modules/bookings) and the reminder job. */
bookings: { reminderWindowSeconds: number };`,
  );
  helpers.insertBefore(
    "src/config/index.ts",
    "// @praxis:config-values",
    `bookings: { reminderWindowSeconds: env.REMINDER_WINDOW_SECONDS },`,
  );

  helpers.replace(
    "src/server.ts",
    "// @praxis:imports",
    `import { startBookingReminders } from "./jobs/booking-reminders.js";
// @praxis:imports`,
  );
  helpers.insertBefore(
    "src/server.ts",
    "// @praxis:platform",
    `const bookingReminders = startBookingReminders({ logger, windowSeconds: config.bookings.reminderWindowSeconds });
`,
  );
  helpers.insertBefore(
    "src/server.ts",
    "// @praxis:shutdown",
    `{ name: "booking-reminders", run: async () => { bookingReminders.stop(); } },`,
  );

  if (helpers.exists("praxis.architecture.json")) {
    const record = JSON.parse(helpers.read("praxis.architecture.json"));
    if (Array.isArray(record.features) && !record.features.includes("bookings")) {
      record.features = [...record.features, "bookings"].sort();
      helpers.write("praxis.architecture.json", `${JSON.stringify(record, null, 2)}\n`);
    }
  }
}
