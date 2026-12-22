import { z } from "zod";

/** The payload of example.process. */
export const processPayloadSchema = z.object({
  resourceId: z.string().trim().min(1, "is required").max(200, "must be at most 200 characters"),
});

export type ProcessPayload = z.infer<typeof processPayloadSchema>;
