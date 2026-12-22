import { z } from "zod";

/** Request and response shapes of the bookings module. */

export const STATUSES = ["confirmed", "cancelled"] as const;

export const createBookingSchema = z.strictObject({
  resource: z.string({ error: "Enter a resource." }).trim().min(1, "Enter a resource.").max(80, "Use at most 80 characters."),
  startsAt: z
    .string({ error: "Enter a time." })
    .refine((value) => Number.isFinite(Date.parse(value)), "Use an ISO 8601 time.")
    .refine((value) => Date.parse(value) > Date.now(), "Use a time in the future."),
});

export type CreateBookingInput = z.output<typeof createBookingSchema>;

/** A booking as the API returns it. */
export interface PublicBooking {
  id: string;
  resource: string;
  startsAt: string;
  status: (typeof STATUSES)[number];
  /** When the reminder job recorded a reminder, or null. */
  reminderSentAt: string | null;
  createdAt: string;
}
