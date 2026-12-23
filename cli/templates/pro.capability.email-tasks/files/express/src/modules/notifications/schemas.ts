import { z } from "zod";

const address = z.email({ error: "must be an email address" });

/** An email a module queues: one address or a list, a subject and a text body (HTML optional). */
export const emailMessageSchema = z.object({
  to: z
    .union([address, z.array(address).min(1, "needs at least one address").max(50, "may list at most 50 addresses")])
    .transform((value) => (Array.isArray(value) ? value : [value])),
  subject: z.string().trim().min(1, "is required").max(998, "must be at most 998 characters"),
  text: z.string().min(1, "is required").max(100_000, "must be at most 100000 characters"),
  html: z.string().max(500_000, "must be at most 500000 characters").optional(),
  replyTo: address.optional(),
});

export type EmailMessage = z.input<typeof emailMessageSchema>;
export type QueuedEmail = z.output<typeof emailMessageSchema>;
