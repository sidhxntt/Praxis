import { z } from "zod";

/** Request and response shapes of the inventory module. */

export const createItemSchema = z.strictObject({
  sku: z.string({ error: "Enter a sku." }).trim().min(1, "Enter a sku.").max(40, "Use at most 40 characters."),
  name: z.string({ error: "Enter a name." }).trim().min(1, "Enter a name.").max(120, "Use at most 120 characters."),
  stock: z
    .number({ error: "Enter a whole number." })
    .int("Enter a whole number.")
    .min(0, "Stock cannot be negative.")
    .max(1_000_000, "Use at most 1000000."),
});

export const createReservationSchema = z.strictObject({
  quantity: z
    .number({ error: "Enter a whole number." })
    .int("Enter a whole number.")
    .min(1, "Reserve at least 1.")
    .max(1000, "Reserve at most 1000."),
});

export type CreateItemInput = z.output<typeof createItemSchema>;
export type CreateReservationInput = z.output<typeof createReservationSchema>;

export interface PublicItem {
  id: string;
  sku: string;
  name: string;
  stock: number;
  createdAt: string;
}

export interface PublicReservation {
  id: string;
  itemId: string;
  quantity: number;
  status: "reserved";
  createdAt: string;
}
