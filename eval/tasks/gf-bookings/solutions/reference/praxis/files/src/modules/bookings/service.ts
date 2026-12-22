import { BookingAlreadyCancelledError, BookingNotFoundError } from "./errors.js";
import type { BookingRecord, BookingsRepository } from "./repository.js";
import type { CreateBookingInput, PublicBooking } from "./schemas.js";

/** Business rules of bookings. Knows nothing about HTTP. */

export interface BookingsServiceDependencies {
  bookings: BookingsRepository;
}

export const publicBooking = (booking: BookingRecord): PublicBooking => ({
  id: booking.id,
  resource: booking.resource,
  startsAt: booking.startsAt,
  status: booking.status,
  reminderSentAt: booking.reminderSentAt,
  createdAt: booking.createdAt,
});

export function createBookingsService({ bookings }: BookingsServiceDependencies) {
  const own = (userId: string, id: string): BookingRecord => {
    const booking = bookings.findById(id);
    if (!booking || booking.userId !== userId) throw new BookingNotFoundError();
    return booking;
  };

  return {
    create(userId: string, input: CreateBookingInput): PublicBooking {
      return publicBooking(bookings.create({
        resource: input.resource,
        startsAt: new Date(Date.parse(input.startsAt)).toISOString(),
        status: "confirmed",
        reminderSentAt: null,
        userId,
      }));
    },

    list(userId: string): PublicBooking[] {
      return bookings.list((booking) => booking.userId === userId).map(publicBooking);
    },

    get(userId: string, id: string): PublicBooking {
      return publicBooking(own(userId, id));
    },

    cancel(userId: string, id: string): PublicBooking {
      const booking = own(userId, id);
      if (booking.status === "cancelled") throw new BookingAlreadyCancelledError();
      const updated = bookings.update(booking.id, { status: "cancelled" });
      if (!updated) throw new BookingNotFoundError();
      return publicBooking(updated);
    },

    /**
     * Records a reminder for every confirmed booking that starts within
     * `windowSeconds` and has none yet. Called by src/jobs/booking-reminders.ts.
     */
    sendDueReminders(windowSeconds: number, now = Date.now()): number {
      const until = now + windowSeconds * 1000;
      let sent = 0;
      for (const booking of bookings.list((row) => row.status === "confirmed" && row.reminderSentAt === null)) {
        if (Date.parse(booking.startsAt) <= until) {
          bookings.update(booking.id, { reminderSentAt: new Date(now).toISOString() });
          sent += 1;
        }
      }
      return sent;
    },
  };
}

export type BookingsService = ReturnType<typeof createBookingsService>;
