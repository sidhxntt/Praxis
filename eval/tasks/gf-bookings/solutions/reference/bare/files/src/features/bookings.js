// Bookings: create, list, read, cancel, and the reminder job.

import { collection } from "../store.js";
import { conflict, notFound, unprocessable } from "../http.js";
import { requireUser } from "../auth.js";

export const bookings = collection();

export const REMINDER_TICK_MS = 500;
export const reminderWindowSeconds = () => Number(process.env.REMINDER_WINDOW_SECONDS ?? 3600);

export const publicBooking = (booking) => ({
  id: booking.id,
  resource: booking.resource,
  startsAt: booking.startsAt,
  status: booking.status,
  reminderSentAt: booking.reminderSentAt ?? null,
  createdAt: booking.createdAt,
});

const own = (user, id) => {
  const booking = bookings.get(id);
  if (!booking || booking.userId !== user.id) throw notFound("booking not found");
  return booking;
};

function validate(body) {
  const resource = body?.resource;
  if (typeof resource !== "string" || resource.trim() === "" || resource.trim().length > 80) {
    throw unprocessable("validation failed", { resource: ["Use 1 to 80 characters."] });
  }
  const startsAt = body?.startsAt;
  const time = typeof startsAt === "string" ? Date.parse(startsAt) : Number.NaN;
  if (!Number.isFinite(time)) throw unprocessable("validation failed", { startsAt: ["Use an ISO 8601 time."] });
  if (time <= Date.now()) throw unprocessable("validation failed", { startsAt: ["Use a time in the future."] });
  return { resource: resource.trim(), startsAt: new Date(time).toISOString() };
}

export const bookingRoutes = [
  {
    method: "POST",
    path: "/api/v1/bookings",
    handler: (ctx) => {
      const user = requireUser(ctx);
      const values = validate(ctx.body);
      const booking = bookings.insert({ ...values, userId: user.id, status: "confirmed", reminderSentAt: null });
      return { status: 201, body: publicBooking(booking) };
    },
  },
  {
    method: "GET",
    path: "/api/v1/bookings",
    handler: (ctx) => {
      const user = requireUser(ctx);
      return { status: 200, body: { items: bookings.all((booking) => booking.userId === user.id).map(publicBooking) } };
    },
  },
  {
    method: "POST",
    path: "/api/v1/bookings/:id/cancel",
    handler: (ctx) => {
      const user = requireUser(ctx);
      const booking = own(user, ctx.params.id);
      if (booking.status === "cancelled") throw conflict("this booking is already cancelled");
      return { status: 200, body: publicBooking(bookings.update(booking.id, { status: "cancelled" })) };
    },
  },
  {
    method: "GET",
    path: "/api/v1/bookings/:id",
    handler: (ctx) => ({ status: 200, body: publicBooking(own(requireUser(ctx), ctx.params.id)) }),
  },
];

/** Records a reminder for every confirmed booking that starts within the window. */
export function sendDueReminders(now = Date.now()) {
  const until = now + reminderWindowSeconds() * 1000;
  let sent = 0;
  for (const booking of bookings.all((row) => row.status === "confirmed" && row.reminderSentAt === null)) {
    if (Date.parse(booking.startsAt) <= until) {
      bookings.update(booking.id, { reminderSentAt: new Date(now).toISOString() });
      sent += 1;
    }
  }
  return sent;
}

export function startReminders() {
  const timer = setInterval(() => {
    const sent = sendDueReminders();
    if (sent > 0) process.stdout.write(`${JSON.stringify({ time: new Date().toISOString(), level: "info", job: "booking-reminders", sent })}\n`);
  }, REMINDER_TICK_MS);
  timer.unref();
  return { stop: () => clearInterval(timer) };
}
