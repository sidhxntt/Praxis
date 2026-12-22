import { bookingsService } from "../modules/bookings/index.js";
import type { Logger } from "../platform/logger.js";

/**
 * Records reminders for bookings that start soon. Jobs live in src/jobs and
 * may use a module's public entry; the composition root starts this one and
 * stops it in its shutdown steps.
 */

export const TICK_MS = 500;

export interface BookingRemindersOptions {
  logger: Logger;
  windowSeconds: number;
  tickMs?: number;
}

export function startBookingReminders({ logger, windowSeconds, tickMs = TICK_MS }: BookingRemindersOptions): { stop(): void } {
  const timer = setInterval(() => {
    const sent = bookingsService.sendDueReminders(windowSeconds);
    if (sent > 0) logger.info({ job: "booking-reminders", sent }, "recorded booking reminders");
  }, tickMs);
  // The timer must never keep the process alive.
  timer.unref();
  return { stop: () => clearInterval(timer) };
}
